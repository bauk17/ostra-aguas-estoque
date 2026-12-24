use rusqlite::Connection;
use serde_json::Value;

use crate::sync::{initial_pull, sync_queue};

pub const TABLE_NAME: &str = "produtos";

pub fn apply_event(conn: &Connection, event: &str, record: &Value) -> Result<(), String> {
  if event != "DELETE" {
    return initial_pull::restore_row(conn, TABLE_NAME, record.clone());
  }

  let id = record["id"]
    .as_str()
    .ok_or_else(|| "[SYNC] Produto excluído não possui ID.".to_string())?;

  initial_pull::delete_row(conn, TABLE_NAME, id)
}

pub fn resolve_name_conflict(
  conn: &Connection,
  queue_id: i64,
  product_id: &str,
  remote_row: Option<Value>,
) -> Result<(), String> {
  if let Some(remote_row) = remote_row {
    sync_queue::marcar_como_enviada(conn, queue_id)?;

    return initial_pull::restore_row(conn, TABLE_NAME, remote_row);
  }

  conn
    .execute(
      "DELETE FROM sync_queue WHERE entity = ? AND entity_id = ? AND status != 'SENT'",
      [TABLE_NAME, product_id],
    )
    .map_err(|e| e.to_string())?;

  initial_pull::delete_row(conn, TABLE_NAME, product_id)
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::database::migrations::run_migrations;
  use serde_json::json;

  fn create_connection() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    run_migrations(&conn).unwrap();
    conn.execute("DELETE FROM produtos", []).unwrap();
    conn
  }

  fn product(id: &str, name: &str) -> Value {
    json!({ "id": id, "nome": name, "created_at": "2026-01-01", "updated_at": "2026-01-01" })
  }

  fn list_products(conn: &Connection) -> Vec<(String, String)> {
    let mut statement = conn
      .prepare("SELECT id, nome FROM produtos ORDER BY id")
      .unwrap();
    let rows = statement
      .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
      .unwrap();

    rows.map(Result::unwrap).collect()
  }

  fn expected(products: &[(&str, &str)]) -> Vec<(String, String)> {
    products
      .iter()
      .map(|(id, name)| (id.to_string(), name.to_string()))
      .collect()
  }

  #[test]
  fn applies_remote_changes_without_touching_pending_ones() {
    let conn = create_connection();
    apply_event(&conn, "INSERT", &product("a", "Água")).unwrap();
    apply_event(&conn, "INSERT", &product("b", "Galão")).unwrap();
    apply_event(&conn, "UPDATE", &product("a", "Galão")).unwrap();
    apply_event(&conn, "DELETE", &json!({ "id": "b" })).unwrap();
    assert_eq!(list_products(&conn), expected(&[("a", "Galão")]));

    sync_queue::adicionar(&conn, TABLE_NAME, "a", "UPDATE", None).unwrap();
    apply_event(&conn, "UPDATE", &product("a", "Outro")).unwrap();
    assert_eq!(list_products(&conn), expected(&[("a", "Galão")]));
  }

  #[test]
  fn drops_a_local_product_that_exists_remotely_with_another_id() {
    let conn = create_connection();
    apply_event(&conn, "INSERT", &product("local", "Galão")).unwrap();
    sync_queue::adicionar(&conn, TABLE_NAME, "local", "INSERT", None).unwrap();
    let queue_id = conn.last_insert_rowid();
    sync_queue::adicionar(&conn, TABLE_NAME, "local", "UPDATE", None).unwrap();
    apply_event(&conn, "INSERT", &product("remoto", "galão")).unwrap();

    resolve_name_conflict(&conn, queue_id, "local", None).unwrap();

    assert_eq!(list_products(&conn), expected(&[("remoto", "galão")]));
    assert!(sync_queue::buscar_proxima_pendente(&conn).unwrap().is_none());
  }

  #[test]
  fn restores_the_previous_name_when_the_new_one_is_taken() {
    let conn = create_connection();
    apply_event(&conn, "INSERT", &product("a", "Repetido")).unwrap();
    sync_queue::adicionar(&conn, TABLE_NAME, "a", "UPDATE", None).unwrap();
    let queue_id = conn.last_insert_rowid();

    resolve_name_conflict(&conn, queue_id, "a", Some(product("a", "Antigo"))).unwrap();

    assert_eq!(list_products(&conn), expected(&[("a", "Antigo")]));
    assert!(sync_queue::buscar_proxima_pendente(&conn).unwrap().is_none());
  }
}
