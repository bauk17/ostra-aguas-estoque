use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::{
  database::connection::DbState,
  repositories::pedido_repository::PedidoRepository,
  sync::{initial_pull, session, supabase::SupabaseClient},
};

const FAILURES_CHANGED_EVENT: &str = "sync-falhas";
const CONNECTION_ERROR: &str =
  "Não foi possível consultar o Supabase. Verifique a internet e tente de novo. Nada foi descartado.";

#[derive(Serialize)]
pub struct FailedOperation {
  id: i64,
  entity: String,
  entity_id: String,
  operation: String,
  payload: Option<String>,
  created_at: String,
  last_error: Option<String>,
}

#[derive(Serialize)]
pub struct SyncFailures {
  falhas: Vec<FailedOperation>,
  aguardando: i64,
}

pub fn list_failures(conn: &Connection) -> Result<SyncFailures, String> {
  let falhas = query_failures(conn).map_err(|e| e.to_string())?;
  let aguardando = conn
    .query_row(
      "SELECT COUNT(*) FROM sync_queue WHERE status = 'PENDING'",
      [],
      |row| row.get(0),
    )
    .map_err(|e| e.to_string())?;

  Ok(SyncFailures { falhas, aguardando })
}

pub fn notify_failures_changed(app: &AppHandle) {
  if let Err(error) = app.emit(FAILURES_CHANGED_EVENT, ()) {
    eprintln!("[SYNC] Não foi possível avisar a UI: {}", error);
  }
}

pub async fn discard(app: &AppHandle, id: i64) -> Result<(), String> {
  let db = app.state::<DbState>();
  let operation = {
    let conn = db.conn.lock().unwrap();
    find_failure(&conn, id)?
  };
  let remote_row = fetch_remote_row(app, &operation).await?;

  {
    let mut conn = db.conn.lock().unwrap();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    find_failure(&tx, id)?;
    apply_discard(&tx, &operation, remote_row)?;
    tx.commit().map_err(|e| e.to_string())?;
  }

  initial_pull::notify_table_changed(app, &operation.entity);
  notify_failures_changed(app);

  if operation.entity == "pedidos" {
    if let Err(error) = initial_pull::run(app).await {
      eprintln!("[SYNC] Saldos não atualizados após o descarte: {}", error);
    }
  }

  Ok(())
}

async fn fetch_remote_row(
  app: &AppHandle,
  operation: &FailedOperation,
) -> Result<Option<Value>, String> {
  let access_token = session::current_access_token(app)
    .await
    .map_err(to_connection_error)?
    .ok_or_else(|| "Entre na sua conta para descartar a operação.".to_string())?;
  let supabase = SupabaseClient::new(&access_token)?;
  let remote_row = supabase
    .buscar_por_id(&operation.entity, &operation.entity_id)
    .await
    .map_err(to_connection_error)?;

  if remote_row.is_some() || operation.operation == "INSERT" {
    return Ok(remote_row);
  }

  let is_table_visible = supabase
    .possui_registros(&operation.entity)
    .await
    .map_err(to_connection_error)?;

  if !is_table_visible {
    return Err(
      "O Supabase não mostrou nenhum registro desta lista, o que pode ser falta de permissão. Nada foi descartado."
        .to_string(),
    );
  }

  Ok(None)
}

fn to_connection_error(error: String) -> String {
  eprintln!("[SYNC] Descarte não concluído: {}", error);

  CONNECTION_ERROR.to_string()
}

fn failure_from_row(row: &rusqlite::Row) -> rusqlite::Result<FailedOperation> {
  Ok(FailedOperation {
    id: row.get("id")?,
    entity: row.get("entity")?,
    entity_id: row.get("entity_id")?,
    operation: row.get("operation")?,
    payload: row.get("payload")?,
    created_at: row.get("created_at")?,
    last_error: row.get("last_error")?,
  })
}

fn query_failures(conn: &Connection) -> rusqlite::Result<Vec<FailedOperation>> {
  let mut statement = conn.prepare(
    "
    SELECT id, entity, entity_id, operation, payload, created_at, last_error
    FROM sync_queue
    WHERE status = 'FAILED'
    ORDER BY id
    ",
  )?;
  let failures = statement.query_map([], failure_from_row)?;

  failures.collect()
}

fn find_failure(conn: &Connection, id: i64) -> Result<FailedOperation, String> {
  conn
    .query_row(
      "
      SELECT id, entity, entity_id, operation, payload, created_at, last_error
      FROM sync_queue
      WHERE id = ? AND status = 'FAILED'
      ",
      [id],
      failure_from_row,
    )
    .optional()
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Esta operação não está mais com falha.".to_string())
}

fn apply_discard(
  conn: &Connection,
  operation: &FailedOperation,
  remote_row: Option<Value>,
) -> Result<(), String> {
  let Some(remote_row) = remote_row else {
    return remove_missing_record(conn, operation);
  };

  conn
    .execute("DELETE FROM sync_queue WHERE id = ?", [operation.id])
    .map_err(|e| e.to_string())?;

  initial_pull::restore_row(conn, &operation.entity, remote_row)
}

fn remove_missing_record(conn: &Connection, operation: &FailedOperation) -> Result<(), String> {
  let entity = operation.entity.as_str();
  let entity_id = operation.entity_id.as_str();

  ensure_has_no_orders(conn, entity, entity_id)?;

  conn
    .execute(
      "DELETE FROM sync_queue WHERE entity = ? AND entity_id = ? AND status != 'SENT'",
      params![entity, entity_id],
    )
    .map_err(|e| e.to_string())?;

  if entity == "cargas" && operation.operation == "INSERT" {
    remove_load_movements(conn, entity_id).map_err(|e| e.to_string())?;
  }

  initial_pull::delete_row(conn, entity, entity_id)
}

fn ensure_has_no_orders(conn: &Connection, entity: &str, entity_id: &str) -> Result<(), String> {
  let has_orders = match entity {
    "clientes" => PedidoRepository::existe_para_cliente(conn, entity_id),
    "cargas" => PedidoRepository::existe_para_carga(conn, entity_id),
    _ => Ok(false),
  }
  .map_err(|e| e.to_string())?;

  if has_orders {
    return Err(
      "Este registro não está no Supabase e tem pedidos neste computador. Exclua os pedidos dele antes de descartar."
        .to_string(),
    );
  }

  Ok(())
}

fn remove_load_movements(conn: &Connection, load_id: &str) -> rusqlite::Result<()> {
  conn.execute(
    "
    DELETE FROM sync_queue
    WHERE entity = 'movimentacoes'
      AND status != 'SENT'
      AND json_extract(payload, '$.referencia_id') = ?
    ",
    [load_id],
  )?;
  conn.execute("DELETE FROM movimentacoes WHERE referencia_id = ?", [load_id])?;

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::{database::migrations::run_migrations, sync::sync_queue};
  use serde_json::json;

  fn create_connection() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    run_migrations(&conn).unwrap();
    conn
      .execute_batch(
        "
        INSERT INTO clientes (id, nome, endereco, created_at) VALUES ('c', 'Local', 'Nova', '2026-01-01');
        INSERT INTO cargas (id, produto, quantidade, custo_unitario, created_at) VALUES ('g', 'Galão', 10, 1, '2026-01-01');
        INSERT INTO movimentacoes (id, produto, quantidade, tipo, origem, referencia_id, created_at)
        VALUES ('m', 'Galão', 10, 'entrada', 'carga', 'g', '2026-01-01');
        ",
      )
      .unwrap();
    conn
  }

  fn enqueue_failure(conn: &Connection, entity: &str, id: &str, operation: &str) -> FailedOperation {
    sync_queue::adicionar(conn, entity, id, operation, None).unwrap();
    let queue_id = conn.last_insert_rowid();
    conn
      .execute("UPDATE sync_queue SET status = 'FAILED' WHERE id = ?", [queue_id])
      .unwrap();
    find_failure(conn, queue_id).unwrap()
  }

  fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |row| row.get(0)).unwrap()
  }

  fn remote_client() -> Value {
    json!({ "id": "c", "nome": "Remoto", "endereco": "Antiga", "created_at": "2026-01-01" })
  }

  #[test]
  fn restores_the_remote_version_and_unblocks_the_queue() {
    let conn = create_connection();
    let failure = enqueue_failure(&conn, "clientes", "c", "UPDATE");
    sync_queue::adicionar(&conn, "cargas", "g", "UPDATE", None).unwrap();
    assert_eq!(list_failures(&conn).unwrap().aguardando, 1);

    apply_discard(&conn, &failure, Some(remote_client())).unwrap();

    assert_eq!(count(&conn, "SELECT nome = 'Remoto' AND endereco = 'Antiga' FROM clientes"), 1);
    assert!(list_failures(&conn).unwrap().falhas.is_empty());
    assert_eq!(sync_queue::buscar_proxima_pendente(&conn).unwrap().unwrap().entity, "cargas");
    assert!(find_failure(&conn, failure.id).is_err());
  }

  #[test]
  fn keeps_a_later_edit_of_the_same_record() {
    let conn = create_connection();
    let failure = enqueue_failure(&conn, "clientes", "c", "UPDATE");
    sync_queue::adicionar(&conn, "clientes", "c", "UPDATE", None).unwrap();

    apply_discard(&conn, &failure, Some(remote_client())).unwrap();

    assert_eq!(count(&conn, "SELECT nome = 'Local' FROM clientes"), 1);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM sync_queue"), 1);
  }

  #[test]
  fn removes_a_missing_load_with_its_movements() {
    let conn = create_connection();
    let failure = enqueue_failure(&conn, "cargas", "g", "INSERT");
    let movement = json!({ "id": "m", "referencia_id": "g" });
    sync_queue::adicionar(&conn, "movimentacoes", "m", "INSERT", Some(&movement)).unwrap();
    sync_queue::adicionar(&conn, "cargas", "g", "UPDATE", None).unwrap();

    apply_discard(&conn, &failure, None).unwrap();

    assert_eq!(count(&conn, "SELECT COUNT(*) FROM cargas"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM movimentacoes"), 0);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM sync_queue"), 0);
  }

  #[test]
  fn refuses_to_remove_a_client_with_orders() {
    let conn = create_connection();
    conn
      .execute(
        "INSERT INTO pedidos (id, cliente_id, produto, quantidade, preco_unitario, valor_total, created_at)
         VALUES ('p', 'c', 'Galão', 1, 1, 1, '2026-01-01')",
        [],
      )
      .unwrap();
    let failure = enqueue_failure(&conn, "clientes", "c", "UPDATE");

    assert!(apply_discard(&conn, &failure, None).is_err());
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM clientes"), 1);
    assert_eq!(list_failures(&conn).unwrap().falhas.len(), 1);
  }
}
