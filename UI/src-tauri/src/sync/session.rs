use std::time::Duration;

use chrono::Utc;
use keyring::Entry;
use reqwest::{Client, RequestBuilder, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;

use crate::sync::supabase::{SUPABASE_KEY, SUPABASE_URL, SYNC_ENABLED};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
const REFRESH_MARGIN_SECONDS: i64 = 60;
const VAULT_ENTRY_NAME: &str = "supabase-session";
const SESSION_ENDED_EVENT: &str = "sessao-encerrada";

#[derive(Clone, Serialize, Deserialize)]
struct StoredSession {
  email: String,
  refresh_token: String,
}

struct AccessToken {
  value: String,
  expires_at: i64,
}

#[derive(Default)]
struct SessionState {
  stored: Option<StoredSession>,
  access_token: Option<AccessToken>,
}

#[derive(Deserialize)]
struct TokenResponse {
  access_token: String,
  refresh_token: String,
  expires_in: i64,
}

#[derive(Default, Deserialize)]
struct AuthError {
  #[serde(default)]
  error_code: String,
}

#[derive(Debug, PartialEq)]
enum TokenStatus {
  Valid(String),
  SignedOut,
  Ended,
}

pub struct SessionManager {
  client: Client,
  base_url: String,
  api_key: String,
  vault: Option<Entry>,
  state: Mutex<SessionState>,
}

impl SessionManager {
  pub fn load(app: &AppHandle) -> Result<Self, String> {
    let vault = if SYNC_ENABLED {
      let service = &app.config().identifier;
      let entry = Entry::new(service, VAULT_ENTRY_NAME).map_err(|e| e.to_string())?;

      Some(entry)
    } else {
      None
    };

    Self::new(SUPABASE_URL, SUPABASE_KEY, vault)
  }

  fn new(base_url: &str, api_key: &str, vault: Option<Entry>) -> Result<Self, String> {
    let client = Client::builder()
      .timeout(REQUEST_TIMEOUT)
      .build()
      .map_err(|e| e.to_string())?;
    let stored = vault.as_ref().and_then(read_stored_session);

    Ok(Self {
      client,
      base_url: base_url.trim_end_matches('/').to_string(),
      api_key: api_key.to_string(),
      vault,
      state: Mutex::new(SessionState {
        stored,
        access_token: None,
      }),
    })
  }

  pub async fn email(&self) -> Option<String> {
    let state = self.state.lock().await;

    state.stored.as_ref().map(|stored| stored.email.clone())
  }

  pub async fn sign_in(&self, email: &str, password: &str) -> Result<(), String> {
    let mut state = self.state.lock().await;
    let response = self
      .auth_request("token?grant_type=password")
      .json(&json!({ "email": email, "password": password }))
      .send()
      .await
      .map_err(|_| "Não foi possível conectar. Verifique a internet e tente de novo.".to_string())?;
    let status = response.status();

    if !status.is_success() {
      let error: AuthError = response.json().await.unwrap_or_default();

      return Err(describe_sign_in_error(status, &error.error_code));
    }

    let token: TokenResponse = response
      .json()
      .await
      .map_err(|_| "O servidor devolveu uma resposta inválida.".to_string())?;
    let stored = StoredSession {
      email: email.to_string(),
      refresh_token: token.refresh_token.clone(),
    };

    self.save_to_vault(&stored)?;
    state.stored = Some(stored);
    state.access_token = Some(to_access_token(token));

    Ok(())
  }

  pub async fn sign_out(&self) -> Result<(), String> {
    let mut state = self.state.lock().await;

    if let Some(token) = &state.access_token {
      let result = self
        .auth_request("logout?scope=local")
        .bearer_auth(&token.value)
        .send()
        .await;

      if let Err(error) = result {
        eprintln!("[SESSION] Could not notify the server: {}", error.without_url());
      }
    }

    self.clear_vault()?;
    *state = SessionState::default();

    Ok(())
  }

  async fn token_status(&self) -> Result<TokenStatus, String> {
    let mut state = self.state.lock().await;

    let Some(stored) = state.stored.clone() else {
      return Ok(TokenStatus::SignedOut);
    };

    if let Some(token) = &state.access_token {
      if token.expires_at - REFRESH_MARGIN_SECONDS > Utc::now().timestamp() {
        return Ok(TokenStatus::Valid(token.value.clone()));
      }
    }

    let response = self
      .auth_request("token?grant_type=refresh_token")
      .json(&json!({ "refresh_token": stored.refresh_token }))
      .send()
      .await
      .map_err(|e| format!("[SESSION] Could not refresh: {}", e.without_url()))?;
    let status = response.status();

    if status == StatusCode::BAD_REQUEST || status == StatusCode::UNAUTHORIZED {
      self.clear_vault()?;
      *state = SessionState::default();

      return Ok(TokenStatus::Ended);
    }

    if !status.is_success() {
      return Err(format!("[SESSION] Refresh returned {}", status));
    }

    let token: TokenResponse = response
      .json()
      .await
      .map_err(|_| "[SESSION] Invalid refresh response".to_string())?;
    let renewed = StoredSession {
      email: stored.email,
      refresh_token: token.refresh_token.clone(),
    };
    let access_token = token.access_token.clone();

    if let Err(error) = self.save_to_vault(&renewed) {
      eprintln!("[SESSION] {}", error);
    }

    state.stored = Some(renewed);
    state.access_token = Some(to_access_token(token));

    Ok(TokenStatus::Valid(access_token))
  }

  fn auth_request(&self, path: &str) -> RequestBuilder {
    let url = format!("{}/auth/v1/{}", self.base_url, path);

    self.client.post(url).header("apikey", &self.api_key)
  }

  fn save_to_vault(&self, session: &StoredSession) -> Result<(), String> {
    let Some(vault) = &self.vault else {
      return Ok(());
    };
    let content = serde_json::to_string(session).map_err(|e| e.to_string())?;

    vault
      .set_password(&content)
      .map_err(|e| format!("Não foi possível guardar a sessão neste computador: {}", e))
  }

  fn clear_vault(&self) -> Result<(), String> {
    let Some(vault) = &self.vault else {
      return Ok(());
    };

    match vault.delete_credential() {
      Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
      Err(error) => Err(format!("Não foi possível apagar a sessão deste computador: {}", error)),
    }
  }
}

pub async fn current_access_token(app: &AppHandle) -> Result<Option<String>, String> {
  let session = app.state::<SessionManager>();

  match session.token_status().await? {
    TokenStatus::Valid(token) => Ok(Some(token)),
    TokenStatus::SignedOut => Ok(None),
    TokenStatus::Ended => {
      app
        .emit(SESSION_ENDED_EVENT, ())
        .map_err(|e| e.to_string())?;

      Ok(None)
    }
  }
}

fn read_stored_session(vault: &Entry) -> Option<StoredSession> {
  match vault.get_password() {
    Ok(content) => serde_json::from_str(&content).ok(),
    Err(keyring::Error::NoEntry) => None,
    Err(error) => {
      eprintln!("[SESSION] Could not read the stored session: {}", error);
      None
    }
  }
}

fn to_access_token(token: TokenResponse) -> AccessToken {
  AccessToken {
    value: token.access_token,
    expires_at: Utc::now().timestamp() + token.expires_in,
  }
}

fn describe_sign_in_error(status: StatusCode, error_code: &str) -> String {
  if status == StatusCode::TOO_MANY_REQUESTS {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.".to_string();
  }

  match error_code {
    "invalid_credentials" => "E-mail ou senha incorretos.".to_string(),
    "email_not_confirmed" => "Este e-mail ainda não foi confirmado no Supabase.".to_string(),
    "user_banned" => "Esta conta está bloqueada.".to_string(),
    _ => format!("Não foi possível entrar. O servidor respondeu {}.", status),
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::{
    io::{Read, Write},
    net::TcpListener,
    thread::{self, JoinHandle},
  };

  fn serve(responses: Vec<(u16, &'static str)>) -> (String, JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());

    let handle = thread::spawn(move || {
      responses
        .into_iter()
        .map(|(status, body)| {
          let (mut stream, _) = listener.accept().unwrap();
          let mut buffer = [0; 4096];
          let size = stream.read(&mut buffer).unwrap();

          write!(
            stream,
            "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
          )
          .unwrap();

          String::from_utf8_lossy(&buffer[..size]).to_string()
        })
        .collect()
    });

    (url, handle)
  }

  fn manager(url: &str) -> SessionManager {
    SessionManager::new(url, "key", None).unwrap()
  }

  #[tokio::test]
  async fn keeps_a_valid_token_without_new_requests() {
    let (url, server) = serve(vec![(
      200,
      r#"{"access_token":"a1","refresh_token":"r1","expires_in":3600}"#,
    )]);
    let session = manager(&url);

    assert_eq!(session.token_status().await, Ok(TokenStatus::SignedOut));
    session.sign_in("a@b.c", "secret").await.unwrap();
    assert_eq!(session.email().await.as_deref(), Some("a@b.c"));

    for _ in 0..2 {
      assert_eq!(session.token_status().await, Ok(TokenStatus::Valid("a1".into())));
    }

    assert_eq!(server.join().unwrap().len(), 1);
  }

  #[tokio::test]
  async fn refreshes_once_for_concurrent_callers() {
    let (url, server) = serve(vec![
      (200, r#"{"access_token":"a1","refresh_token":"r1","expires_in":10}"#),
      (200, r#"{"access_token":"a2","refresh_token":"r2","expires_in":3600}"#),
    ]);
    let session = manager(&url);
    session.sign_in("a@b.c", "secret").await.unwrap();

    let (first, second) = tokio::join!(session.token_status(), session.token_status());

    assert_eq!(first, Ok(TokenStatus::Valid("a2".into())));
    assert_eq!(second, first);
    assert!(server.join().unwrap()[1].contains("grant_type=refresh_token"));
  }

  #[tokio::test]
  async fn ends_the_session_only_when_the_server_rejects_it() {
    let (url, server) = serve(vec![
      (200, r#"{"access_token":"a1","refresh_token":"r1","expires_in":10}"#),
      (500, "{}"),
      (400, r#"{"error_code":"refresh_token_not_found"}"#),
    ]);
    let session = manager(&url);
    session.sign_in("a@b.c", "secret").await.unwrap();

    assert!(session.token_status().await.is_err());
    assert!(session.email().await.is_some());
    assert_eq!(session.token_status().await, Ok(TokenStatus::Ended));
    assert!(session.email().await.is_none());
    server.join().unwrap();
  }

  #[tokio::test]
  async fn keeps_the_session_when_offline_and_signs_out_locally() {
    let (url, server) = serve(vec![(
      200,
      r#"{"access_token":"a1","refresh_token":"r1","expires_in":10}"#,
    )]);
    let session = manager(&url);
    session.sign_in("a@b.c", "secret").await.unwrap();
    server.join().unwrap();

    assert!(session.token_status().await.is_err());
    assert!(session.email().await.is_some());
    session.sign_out().await.unwrap();
    assert_eq!(session.token_status().await, Ok(TokenStatus::SignedOut));
  }

  #[tokio::test]
  async fn explains_wrong_credentials() {
    let (url, server) = serve(vec![(400, r#"{"error_code":"invalid_credentials"}"#)]);
    let session = manager(&url);

    assert_eq!(
      session.sign_in("a@b.c", "x").await,
      Err("E-mail ou senha incorretos.".to_string())
    );
    assert!(session.email().await.is_none());
    server.join().unwrap();
  }
}
