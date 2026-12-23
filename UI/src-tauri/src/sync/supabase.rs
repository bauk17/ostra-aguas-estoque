use std::time::Duration;

use reqwest::{
    header::{HeaderMap, HeaderValue},
    Client,
};
use serde_json::Value;

const PAGE_SIZE: &str = "1000";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

pub struct SupabaseClient {
    client: Client,
    base_url: String,
    api_key: String,
}

impl SupabaseClient {
    pub fn new() -> Result<Self, String> {
        dotenvy::dotenv().ok();

        let base_url = std::env::var("SUPABASE_URL")
            .map_err(|_| "SUPABASE_URL não configurada.".to_string())?;

        let api_key = std::env::var("SUPABASE_KEY")
            .map_err(|_| "SUPABASE_KEY não configurada.".to_string())?;

        let mut headers = HeaderMap::new();
        headers.insert("x-app-origin", HeaderValue::from_static("desktop"));

        let client = Client::builder()
            .default_headers(headers)
            .timeout(REQUEST_TIMEOUT)
            .build()
            .map_err(|e| format!("[SUPABASE] Erro ao criar cliente HTTP: {}", e))?;

        Ok(Self {
            client,
            base_url,
            api_key,
        })
    }

    pub async fn listar_todos(
        &self,
        tabela: &str,
        colunas: &str,
    ) -> Result<Vec<Value>, String> {
        let url = format!(
            "{}/rest/v1/{}",
            self.base_url.trim_end_matches('/'),
            tabela
        );
        let mut registros: Vec<Value> = Vec::new();

        loop {
            let mut request = self
                .client
                .get(&url)
                .header("apikey", &self.api_key)
                .query(&[
                    ("select", colunas),
                    ("order", "id.asc"),
                    ("limit", PAGE_SIZE),
                ]);

            if let Some(ultimo) = registros.last() {
                let ultimo_id = ultimo["id"]
                    .as_str()
                    .ok_or_else(|| format!("[SUPABASE] Registro sem id em {}.", tabela))?;

                request = request.query(&[("id", format!("gt.{}", ultimo_id))]);
            }

            let response = request
                .send()
                .await
                .map_err(|e| format!("[SUPABASE] Erro HTTP: {}", e))?;
            let status = response.status();

            if !status.is_success() {
                let body = response.text().await.unwrap_or_default();

                return Err(format!("[SUPABASE] API retornou {}: {}", status, body));
            }

            let pagina: Vec<Value> = response
                .json()
                .await
                .map_err(|e| format!("[SUPABASE] Resposta inválida em {}: {}", tabela, e))?;

            if pagina.is_empty() {
                return Ok(registros);
            }

            registros.extend(pagina);
        }
    }

    pub async fn inserir(
        &self,
        tabela: &str,
        payload: &Value,
        ocorrido_em: &str,
    ) -> Result<(), String> {
        let url = format!(
            "{}/rest/v1/{}",
            self.base_url.trim_end_matches('/'),
            tabela
        );

        let response = self
            .client
            .post(&url)
            .header("apikey", &self.api_key)
            .header("Content-Type", "application/json")
            .header("x-operation-at", ocorrido_em)
            .json(payload)
            .send()
            .await
            .map_err(|e| {
                format!("[SUPABASE] Erro HTTP: {}", e)
            })?;

        let status = response.status();

        if !status.is_success() {
            let body = response
                .text()
                .await
                .unwrap_or_else(|_| {
                    "Não foi possível ler a resposta.".to_string()
                });

            return Err(format!(
                "[SUPABASE] API retornou {}: {}",
                status,
                body
            ));
        }

        Ok(())
    }

    pub async fn atualizar(
        &self,
        tabela: &str,
        id: &str,
        payload: &Value,
        ocorrido_em: &str,
    ) -> Result<(), String> {
        let url = format!(
            "{}/rest/v1/{}?id=eq.{}",
            self.base_url.trim_end_matches('/'),
            tabela,
            id
        );

        let response = self
            .client
            .patch(&url)
            .header("apikey", &self.api_key)
            .header("Content-Type", "application/json")
            .header("x-operation-at", ocorrido_em)
            .json(payload)
            .send()
            .await
            .map_err(|e| {
                format!("[SUPABASE] Erro HTTP: {}", e)
            })?;

        let status = response.status();

        if !status.is_success() {
            let body = response
                .text()
                .await
                .unwrap_or_else(|_| {
                    "Não foi possível ler a resposta.".to_string()
                });

            return Err(format!(
                "[SUPABASE] API retornou {}: {}",
                status,
                body
            ));
        }

        Ok(())
    }


    pub async fn excluir(
        &self,
        tabela: &str,
        id: &str,
        ocorrido_em: &str,
    ) -> Result<(), String> {
        let url = format!(
            "{}/rest/v1/{}?id=eq.{}",
            self.base_url.trim_end_matches('/'),
            tabela,
            id
        );

        let response = self
            .client
            .delete(&url)
            .header("apikey", &self.api_key)
            .header("Content-Type", "application/json")
            .header("x-operation-at", ocorrido_em)
            .header("Prefer", "return=representation")
            .send()
            .await
            .map_err(|e| {
                format!("[SUPABASE] Erro HTTP: {}", e)
            })?;

        let status = response.status();

        if !status.is_success() {
            let body = response
                .text()
                .await
                .unwrap_or_else(|_| {
                    "Não foi possível ler a resposta.".to_string()
                });

            return Err(format!(
                "[SUPABASE] API retornou {}: {}",
                status,
                body
            ));
        }

        let body = response
            .text()
            .await
            .map_err(|e| {
                format!(
                    "[SUPABASE] Não foi possível ler a resposta do DELETE: {}",
                    e
                )
            })?;

        let registros: Vec<Value> = serde_json::from_str(&body)
            .map_err(|e| {
                format!(
                    "[SUPABASE] Resposta inválida no DELETE: {}",
                    e
                )
            })?;

        if registros.is_empty() {
            return Err(format!(
                "[SUPABASE] DELETE de {} com id {} não excluiu nenhuma linha.",
                tabela,
                id
            ));
        }

        Ok(())
    }
}