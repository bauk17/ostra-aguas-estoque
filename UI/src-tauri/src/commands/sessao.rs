use serde::Serialize;
use tauri::State;

use crate::sync::{session::SessionManager, supabase::SYNC_ENABLED};

#[derive(Serialize)]
pub struct Sessao {
  login_obrigatorio: bool,
  email: Option<String>,
}

#[tauri::command]
pub async fn obter_sessao(session: State<'_, SessionManager>) -> Result<Sessao, String> {
  Ok(Sessao {
    login_obrigatorio: SYNC_ENABLED,
    email: session.email().await,
  })
}

#[tauri::command]
pub async fn entrar(
  session: State<'_, SessionManager>,
  email: String,
  senha: String,
) -> Result<(), String> {
  session.sign_in(email.trim(), &senha).await
}

#[tauri::command]
pub async fn sair(session: State<'_, SessionManager>) -> Result<(), String> {
  session.sign_out().await
}
