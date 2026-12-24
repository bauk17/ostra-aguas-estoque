use serde_json::{json, Value};
use tauri::{Emitter, Manager, State};

use crate::database::connection::DbState;
use crate::sync::discard;
use crate::sync::initial_pull;
use crate::sync::produto_sync;
use crate::sync::session;
use crate::sync::supabase::{
    is_connection_error, is_unique_violation, ResultadoExclusao, SupabaseClient,
};
use crate::sync::sync_queue::{self, SyncQueueItem};

pub struct OperacaoRecusada {
    pub tabela: String,
    pub mensagem: Option<String>,
}

pub async fn processar_proxima_operacao(
    db: State<'_, DbState>,
    access_token: &str,
) -> Result<Option<OperacaoRecusada>, String> {
    let item = {
        let conn = db.conn.lock().unwrap();

        sync_queue::buscar_proxima_pendente(&conn)?
    };

    let item = match item {
        Some(item) => item,
        None => {
            let conn = db.conn.lock().unwrap();

            let status = sync_queue::obter_status_fila(&conn)?;

            println!("[SYNC] {}", status);

            return Ok(None);
        }
    };

    println!(
        "[SYNC] Processando operação {}: {} {} {}",
        item.id,
        item.entity,
        item.operation,
        item.entity_id
    );


    let payload = match item.payload.as_deref() {
        Some(payload_string) => {
            Some(
                serde_json::from_str::<serde_json::Value>(
                    payload_string,
                )
                .map_err(|e| {
                    format!(
                        "[SYNC] Payload inválido na operação {}: {}",
                        item.id,
                        e
                    )
                })?,
            )
        }

        None => None,
    };

    let supabase = SupabaseClient::new(access_token)?;

    let resultado = async {
        let payload = match item.payload.as_deref() {
            Some(payload_string) => {
                Some(
                    serde_json::from_str::<serde_json::Value>(
                        payload_string,
                    )
                    .map_err(|e| {
                        format!(
                            "[SYNC] Payload inválido na operação {}: {}",
                            item.id,
                            e
                        )
                    })?,
                )
            }

            None => None,
        };

        let supabase = SupabaseClient::new(access_token)?;

        match item.operation.as_str() {
            "INSERT" => {
                let payload = payload.ok_or_else(|| {
                    format!(
                        "[SYNC] INSERT {} não possui payload.",
                        item.id
                    )
                })?;

                supabase
                    .inserir(&item.entity, &payload, &item.created_at)
                    .await
                    .map(|_| None)
            }

            "UPDATE" => {
                let payload = payload.ok_or_else(|| {
                    format!(
                        "[SYNC] UPDATE {} não possui payload.",
                        item.id
                    )
                })?;

                supabase
                    .atualizar(
                        &item.entity,
                        &item.entity_id,
                        &payload,
                        &item.created_at,
                    )
                    .await
                    .map(|_| None)
            }

            "DELETE" => {
                let resultado = supabase
                    .excluir(
                        &item.entity,
                        &item.entity_id,
                        &item.created_at,
                    )
                    .await?;

                match resultado {
                    ResultadoExclusao::Excluido => Ok(None),
                    ResultadoExclusao::RecusadoPorPedidos(registro) => {
                        Ok(Some(registro))
                    }
                }
            }

            operation => {
                Err(format!(
                    "[SYNC] Operação ainda não implementada: {}",
                    operation
                ))
            }
        }
    }
    .await;

    let registro_recusado = match resultado {
        Ok(registro) => registro,
        Err(error) => {
            if is_connection_error(&error) {
                return Err(error);
            }

            if item.entity == produto_sync::TABLE_NAME && is_unique_violation(&error) {
                return resolver_nome_repetido(&db, &supabase, &item).await.map(Some);
            }

            let conn = db.conn.lock().unwrap();

            sync_queue::registrar_falha(
                &conn,
                item.id,
                item.attempts,
                &error,
            )?;

            println!(
                "[SYNC] Operação {} falhou: {}",
                item.id,
                error
            );

            return Err(error);
        }
    };

    {
        let mut conn = db.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        sync_queue::marcar_como_enviada(&tx, item.id)?;

        if let Some(registro) = &registro_recusado {
            initial_pull::restore_row(&tx, &item.entity, registro.clone())?;
        }

        tx.commit().map_err(|e| e.to_string())?;
    }

    println!(
        "[SYNC] Operação {} concluída e marcada como SENT.",
        item.id
    );

    Ok(registro_recusado.map(|registro| OperacaoRecusada {
        mensagem: Some(mensagem_de_exclusao_recusada(&item.entity, &registro)),
        tabela: item.entity,
    }))
}

async fn resolver_nome_repetido(
    db: &State<'_, DbState>,
    supabase: &SupabaseClient,
    item: &SyncQueueItem,
) -> Result<OperacaoRecusada, String> {
    let registro = supabase.buscar_por_id(&item.entity, &item.entity_id).await?;
    let nome_mantido = registro
        .as_ref()
        .and_then(|registro| registro["nome"].as_str())
        .map(String::from);

    {
        let mut conn = db.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        produto_sync::resolve_name_conflict(&tx, item.id, &item.entity_id, registro)?;
        tx.commit().map_err(|e| e.to_string())?;
    }

    println!("[SYNC] Operação {} ignorada: já existe um produto com esse nome.", item.id);

    let mensagem = nome_mantido
        .filter(|_| item.operation == "UPDATE")
        .map(|nome| {
            format!("Outro produto já usa esse nome. O nome \"{nome}\" foi mantido.")
        });

    Ok(OperacaoRecusada {
        tabela: item.entity.clone(),
        mensagem,
    })
}

fn mensagem_de_exclusao_recusada(tabela: &str, registro: &Value) -> String {
    if tabela == "clientes" {
        return format!(
            "{} possui pedidos cadastrados e não pode ser excluído. O cliente foi restaurado.",
            registro["nome"].as_str().unwrap_or("O cliente")
        );
    }

    "A carga possui pedidos vinculados e não pode ser excluída. Ela foi restaurada.".to_string()
}

fn avisar_operacao_recusada(
    app: &tauri::AppHandle,
    recusada: &OperacaoRecusada,
) {
    initial_pull::notify_table_changed(app, &recusada.tabela);

    let Some(mensagem) = &recusada.mensagem else {
        return;
    };

    if let Err(error) = app.emit("operacao-recusada", json!({ "mensagem": mensagem })) {
        eprintln!("[SYNC] Não foi possível avisar a UI: {}", error);
    }
}

async fn processar_fila_com_sessao(app: &tauri::AppHandle) -> Result<(), String> {
    let Some(access_token) = session::current_access_token(app).await? else {
        return Ok(());
    };

    let db = app.state::<DbState>();
    let resultado = processar_proxima_operacao(db, &access_token).await;

    if resultado.is_err() {
        discard::notify_failures_changed(app);
    }

    let recusada = resultado?;

    if let Some(recusada) = recusada {
        avisar_operacao_recusada(app, &recusada);
    }

    Ok(())
}

pub async fn iniciar_worker(
    app: tauri::AppHandle,
) {
    {
        let db = app.state::<DbState>();
        let conn = db.conn.lock().unwrap();

        if let Err(error) = sync_queue::reabrir_exclusoes_com_falha(&conn) {
            eprintln!("[SYNC] Erro ao reabrir exclusões: {}", error);
        }
    }

    loop {
        if let Err(error) = processar_fila_com_sessao(&app).await {
            eprintln!("[SYNC] Erro ao processar fila: {}", error);
        }

        tokio::time::sleep(
            std::time::Duration::from_secs(5)
        ).await;
    }
}