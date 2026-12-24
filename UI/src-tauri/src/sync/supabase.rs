use std::time::Duration;

use reqwest::{
    header::{HeaderMap, HeaderValue, AUTHORIZATION},
    Client,
};
use serde_json::Value;

const PAGE_SIZE: &str = "1000";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

pub const SYNC_ENABLED: bool = matches!(env!("SYNC_ENABLED").as_bytes(), b"true");
pub const SUPABASE_URL: &str = env!("SUPABASE_URL");
pub const SUPABASE_KEY: &str = env!("SUPABASE_KEY");
const ERRO_DE_CONEXAO: &str = "[SUPABASE] Erro HTTP:";
const FOREIGN_KEY_VIOLATION: &str = "23503";
const UNIQUE_VIOLATION: &str = "23505";
const REGISTRO_NAO_ENCONTRADO: &str =
    "O registro não foi encontrado no Supabase. Ele pode ter sido excluído em outro aparelho.";

pub enum ResultadoExclusao {
    Excluido,
    RecusadoPorPedidos(Value),
}

pub fn is_connection_error(error: &str) -> bool {
    error.starts_with(ERRO_DE_CONEXAO)
}

pub fn is_unique_violation(error: &str) -> bool {
    error
        .split_once(": ")
        .is_some_and(|(_, body)| has_error_code(body, UNIQUE_VIOLATION))
}

fn has_error_code(body: &str, code: &str) -> bool {
    serde_json::from_str::<Value>(body).is_ok_and(|erro| erro["code"] == code)
}

fn possui_registros_vinculados(body: &str) -> bool {
    has_error_code(body, FOREIGN_KEY_VIOLATION)
}

pub struct SupabaseClient {
    client: Client,
    base_url: String,
    api_key: String,
}

impl SupabaseClient {
    pub fn new(access_token: &str) -> Result<Self, String> {
        let mut authorization = HeaderValue::from_str(&format!("Bearer {access_token}"))
            .map_err(|_| "[SUPABASE] Token de sessão inválido.".to_string())?;
        authorization.set_sensitive(true);

        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, authorization);
        headers.insert("x-app-origin", HeaderValue::from_static("desktop"));

        let client = Client::builder()
            .default_headers(headers)
            .timeout(REQUEST_TIMEOUT)
            .build()
            .map_err(|e| format!("[SUPABASE] Erro ao criar cliente HTTP: {}", e))?;

        Ok(Self {
            client,
            base_url: SUPABASE_URL.to_string(),
            api_key: SUPABASE_KEY.to_string(),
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
                .map_err(|e| format!("{} {}", ERRO_DE_CONEXAO, e))?;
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

    pub async fn possui_registros(&self, tabela: &str) -> Result<bool, String> {
        let url = format!(
            "{}/rest/v1/{}",
            self.base_url.trim_end_matches('/'),
            tabela
        );

        let response = self
            .client
            .get(&url)
            .header("apikey", &self.api_key)
            .query(&[("select", "id"), ("limit", "1")])
            .send()
            .await
            .and_then(|response| response.error_for_status())
            .map_err(|e| format!("{} {}", ERRO_DE_CONEXAO, e))?;

        let registros: Vec<Value> = response
            .json()
            .await
            .map_err(|e| format!("[SUPABASE] Resposta inválida em {}: {}", tabela, e))?;

        Ok(!registros.is_empty())
    }

    pub async fn buscar_por_id(
        &self,
        tabela: &str,
        id: &str,
    ) -> Result<Option<Value>, String> {
        let url = format!(
            "{}/rest/v1/{}",
            self.base_url.trim_end_matches('/'),
            tabela
        );
        let filtro = format!("eq.{}", id);

        let response = self
            .client
            .get(&url)
            .header("apikey", &self.api_key)
            .query(&[("select", "*"), ("id", filtro.as_str())])
            .send()
            .await
            .map_err(|e| format!("{} {}", ERRO_DE_CONEXAO, e))?;
        let status = response.status();

        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();

            return Err(format!("[SUPABASE] API retornou {}: {}", status, body));
        }

        let registros: Vec<Value> = response
            .json()
            .await
            .map_err(|e| format!("[SUPABASE] Resposta inválida em {}: {}", tabela, e))?;

        Ok(registros.into_iter().next())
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
                format!("{} {}", ERRO_DE_CONEXAO, e)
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
            "{}/rest/v1/{}?id=eq.{}&select=id",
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
            .header("Prefer", "return=representation")
            .json(payload)
            .send()
            .await
            .map_err(|e| {
                format!("{} {}", ERRO_DE_CONEXAO, e)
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

        let registros: Vec<Value> = response
            .json()
            .await
            .map_err(|e| format!("[SUPABASE] Resposta inválida no UPDATE: {}", e))?;

        if registros.is_empty() {
            return Err(REGISTRO_NAO_ENCONTRADO.to_string());
        }

        Ok(())
    }


    pub async fn excluir(
        &self,
        tabela: &str,
        id: &str,
        ocorrido_em: &str,
    ) -> Result<ResultadoExclusao, String> {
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
                format!("{} {}", ERRO_DE_CONEXAO, e)
            })?;

        let status = response.status();

        if !status.is_success() {
            let body = response
                .text()
                .await
                .unwrap_or_else(|_| {
                    "Não foi possível ler a resposta.".to_string()
                });

            if possui_registros_vinculados(&body) {
                if let Some(registro) = self.buscar_por_id(tabela, id).await? {
                    return Ok(ResultadoExclusao::RecusadoPorPedidos(registro));
                }
            }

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

        if registros.is_empty() && self.buscar_por_id(tabela, id).await?.is_some() {
            return Err(format!(
                "[SUPABASE] DELETE de {} com id {} não excluiu nenhuma linha.",
                tabela,
                id
            ));
        }

        Ok(ResultadoExclusao::Excluido)
    }
}

#[cfg(test)]
mod tests {
    use super::{is_unique_violation, possui_registros_vinculados};

    #[test]
    fn deve_reconhecer_apenas_violacao_de_chave_estrangeira() {
        assert!(possui_registros_vinculados(
            r#"{"code":"23503","message":"violates foreign key constraint"}"#
        ));
        assert!(!possui_registros_vinculados(r#"{"code":"23505"}"#));
        assert!(!possui_registros_vinculados("erro 23503"));
    }

    #[test]
    fn deve_reconhecer_nome_repetido() {
        assert!(is_unique_violation(
            r#"[SUPABASE] API retornou 409 Conflict: {"code":"23505","message":"duplicate key: x"}"#
        ));
        assert!(!is_unique_violation(
            r#"[SUPABASE] API retornou 409 Conflict: {"code":"23503"}"#
        ));
        assert!(!is_unique_violation("[SUPABASE] Erro HTTP: 23505"));
    }
}
