use std::{fs, time::Duration};

use rusqlite::{params, Connection};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::{
  backup::salvar_copia_do_banco,
  database::connection::DbState,
  sync::{session, supabase::SupabaseClient},
};

const MAX_ATTEMPTS: usize = 10;
const SAFETY_BACKUP_NAME: &str = "backup_antes_da_carga_inicial.db";

struct SyncedTable {
  name: &'static str,
  ui_event: &'static str,
  columns: &'static [&'static str],
}

struct TableSnapshot {
  table: &'static SyncedTable,
  rows: Vec<Value>,
}

#[derive(PartialEq)]
struct QueueState {
  last_id: i64,
  pending_count: i64,
}

static SYNCED_TABLES: [SyncedTable; 5] = [
  SyncedTable {
    name: "clientes",
    ui_event: "cliente-sync",
    columns: &[
      "id",
      "nome",
      "telefone",
      "endereco",
      "numero",
      "bairro",
      "observacoes",
      "created_at",
    ],
  },
  SyncedTable {
    name: "cargas",
    ui_event: "carga-sync",
    columns: &[
      "id",
      "produto",
      "quantidade",
      "quantidade_final",
      "custo_unitario",
      "preco_venda",
      "lucro_esperado",
      "quebras",
      "valor_quebras",
      "created_at",
    ],
  },
  SyncedTable {
    name: "pedidos",
    ui_event: "pedido-sync",
    columns: &[
      "id",
      "cliente_id",
      "produto",
      "quantidade",
      "preco_unitario",
      "valor_total",
      "status",
      "carga_id",
      "created_at",
    ],
  },
  SyncedTable {
    name: "movimentacoes",
    ui_event: "movimentacao-sync",
    columns: &[
      "id",
      "produto",
      "quantidade",
      "tipo",
      "origem",
      "referencia_id",
      "created_at",
    ],
  },
  SyncedTable {
    name: "produtos",
    ui_event: "produto-sync",
    columns: &["id", "nome", "created_at"],
  },
];

pub async fn run(app: &AppHandle) -> Result<(), String> {
  let db = app.state::<DbState>();
  let access_token = session::current_access_token(app)
    .await?
    .ok_or_else(|| "[SYNC] Sessão encerrada antes da carga inicial.".to_string())?;
  let supabase = SupabaseClient::new(&access_token)?;

  for _ in 0..MAX_ATTEMPTS {
    let state_before = {
      let conn = db.conn.lock().unwrap();
      read_queue_state(&conn)?
    };

    let snapshots = fetch_snapshots(&supabase).await?;

    let applied = {
      let mut conn = db.conn.lock().unwrap();

      if read_queue_state(&conn)? == state_before {
        if has_rows_to_delete(&conn, &snapshots)? {
          ensure_safety_backup(app, &conn)?;
        }

        apply_snapshots(&mut conn, &snapshots)?;
        true
      } else {
        false
      }
    };

    if applied {
      notify_ui(app, &snapshots);
      println!("[SYNC] Carga inicial concluída.");
      return Ok(());
    }

    tokio::time::sleep(Duration::from_secs(1)).await;
  }

  Err("[SYNC] A fila mudou durante todas as tentativas da carga inicial.".to_string())
}

async fn fetch_snapshots(supabase: &SupabaseClient) -> Result<Vec<TableSnapshot>, String> {
  let mut snapshots = Vec::new();

  for table in &SYNCED_TABLES {
    let columns = table.columns.join(",");
    let rows = supabase.listar_todos(table.name, &columns).await?;

    if rows.is_empty() {
      println!(
        "[SYNC] Nenhum registro remoto em {}. Mantendo os locais.",
        table.name
      );
      continue;
    }

    snapshots.push(TableSnapshot { table, rows });
  }

  Ok(snapshots)
}

fn read_queue_state(conn: &Connection) -> Result<QueueState, String> {
  conn
    .query_row(
      "
      SELECT
        COALESCE(MAX(id), 0),
        COALESCE(SUM(status != 'SENT'), 0)
      FROM sync_queue
      ",
      [],
      |row| {
        Ok(QueueState {
          last_id: row.get(0)?,
          pending_count: row.get(1)?,
        })
      },
    )
    .map_err(|e| e.to_string())
}

fn missing_rows_condition() -> &'static str {
  "
  id NOT IN (SELECT value FROM json_each(?1))
  AND id NOT IN (
    SELECT entity_id FROM sync_queue WHERE entity = ?2 AND status != 'SENT'
  )
  "
}

fn remote_ids(snapshot: &TableSnapshot) -> String {
  let ids: Vec<&Value> = snapshot.rows.iter().map(|row| &row["id"]).collect();

  json!(ids).to_string()
}

fn find_table(table_name: &str) -> Result<&'static SyncedTable, String> {
  SYNCED_TABLES
    .iter()
    .find(|table| table.name == table_name)
    .ok_or_else(|| format!("[SYNC] Tabela não sincronizada: {}", table_name))
}

pub fn delete_row(conn: &Connection, table_name: &str, id: &str) -> Result<(), String> {
  let table = find_table(table_name)?;
  let sql = format!("DELETE FROM {} WHERE id = ?", table.name);

  conn.execute(&sql, [id]).map_err(|e| e.to_string())?;

  Ok(())
}

pub fn restore_row(conn: &Connection, table_name: &str, row: Value) -> Result<(), String> {
  let table = find_table(table_name)?;

  upsert_rows(
    conn,
    &TableSnapshot {
      table,
      rows: vec![row],
    },
  )
}

fn has_rows_to_delete(conn: &Connection, snapshots: &[TableSnapshot]) -> Result<bool, String> {
  for snapshot in snapshots {
    let table_name = snapshot.table.name;
    let sql = format!(
      "SELECT EXISTS (SELECT 1 FROM {} WHERE {})",
      table_name,
      missing_rows_condition()
    );
    let has_missing_rows: bool = conn
      .query_row(&sql, params![remote_ids(snapshot), table_name], |row| {
        row.get(0)
      })
      .map_err(|e| e.to_string())?;

    if has_missing_rows {
      return Ok(true);
    }
  }

  Ok(false)
}

fn ensure_safety_backup(app: &AppHandle, conn: &Connection) -> Result<(), String> {
  let app_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
  let backups_dir = app_dir.join("backups");
  let destination = backups_dir.join(SAFETY_BACKUP_NAME);

  if destination.exists() {
    return Ok(());
  }

  fs::create_dir_all(&backups_dir).map_err(|e| e.to_string())?;

  let temporary = backups_dir.join(format!("{}.tmp", SAFETY_BACKUP_NAME));

  if temporary.exists() {
    fs::remove_file(&temporary).map_err(|e| e.to_string())?;
  }

  salvar_copia_do_banco(conn, &temporary)?;

  fs::rename(&temporary, &destination).map_err(|e| e.to_string())
}

fn apply_snapshots(conn: &mut Connection, snapshots: &[TableSnapshot]) -> Result<(), String> {
  let tx = conn.transaction().map_err(|e| e.to_string())?;

  for snapshot in snapshots {
    upsert_rows(&tx, snapshot)?;
    delete_missing_rows(&tx, snapshot)?;
  }

  tx.commit().map_err(|e| e.to_string())
}

fn upsert_rows(conn: &Connection, snapshot: &TableSnapshot) -> Result<(), String> {
  let table = snapshot.table;
  let extracted_columns: Vec<String> = table
    .columns
    .iter()
    .map(|column| format!("json_extract(value, '$.{column}')"))
    .collect();
  let updated_columns: Vec<String> = table
    .columns
    .iter()
    .filter(|column| **column != "id")
    .map(|column| format!("{column} = excluded.{column}"))
    .collect();
  let sql = format!(
    "
    INSERT INTO {} ({})
    SELECT {}
    FROM json_each(?1)
    WHERE json_extract(value, '$.id') NOT IN (
      SELECT entity_id FROM sync_queue WHERE entity = ?2 AND status != 'SENT'
    )
    ON CONFLICT(id) DO UPDATE SET {}
    ",
    table.name,
    table.columns.join(", "),
    extracted_columns.join(", "),
    updated_columns.join(", ")
  );

  conn
    .execute(&sql, params![json!(snapshot.rows).to_string(), table.name])
    .map_err(|e| e.to_string())?;

  Ok(())
}

fn delete_missing_rows(conn: &Connection, snapshot: &TableSnapshot) -> Result<(), String> {
  let table_name = snapshot.table.name;
  let sql = format!("DELETE FROM {} WHERE {}", table_name, missing_rows_condition());

  conn
    .execute(&sql, params![remote_ids(snapshot), table_name])
    .map_err(|e| e.to_string())?;

  Ok(())
}

fn notify_ui(app: &AppHandle, snapshots: &[TableSnapshot]) {
  for snapshot in snapshots {
    notify_table_changed(app, snapshot.table.name);
  }
}

pub fn notify_table_changed(app: &AppHandle, table_name: &str) {
  let Some(table) = SYNCED_TABLES.iter().find(|table| table.name == table_name) else {
    return;
  };
  let payload = json!({ "table": table.name, "event": "PULL", "record": null });

  if let Err(error) = app.emit(table.ui_event, payload) {
    eprintln!(
      "[SYNC] {} sincronizado, mas não foi possível notificar a UI: {}",
      table.name, error
    );
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::{
    database::migrations::run_migrations, repositories::pedido_repository::PedidoRepository,
    sync::sync_queue,
  };

  fn create_connection() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    run_migrations(&conn).unwrap();
    conn
  }

  fn cliente(id: &str, nome: &str) -> Value {
    json!({
      "id": id,
      "nome": nome,
      "telefone": null,
      "endereco": "Rua A",
      "numero": "10",
      "bairro": "Centro",
      "observacoes": "obs",
      "created_at": "2026-01-01T00:00:00+00:00"
    })
  }

  fn snapshot(table_index: usize, rows: Vec<Value>) -> TableSnapshot {
    TableSnapshot {
      table: &SYNCED_TABLES[table_index],
      rows,
    }
  }

  fn list_clientes(conn: &Connection) -> Vec<(String, String)> {
    let mut statement = conn
      .prepare("SELECT id, nome FROM clientes ORDER BY id")
      .unwrap();
    let rows = statement
      .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
      .unwrap();

    rows.map(Result::unwrap).collect()
  }

  #[test]
  fn deve_atualizar_inserir_e_remover_sem_tocar_na_fila_pendente() {
    let mut conn = create_connection();
    let local_rows = ["antigo", "enviado", "excluido", "novo_local"]
      .map(|id| cliente(id, "local"))
      .to_vec();
    apply_snapshots(&mut conn, &[snapshot(0, local_rows)]).unwrap();

    sync_queue::adicionar(&conn, "clientes", "enviado", "UPDATE", None).unwrap();
    sync_queue::marcar_como_enviada(&conn, conn.last_insert_rowid()).unwrap();
    sync_queue::adicionar(&conn, "clientes", "novo_local", "INSERT", None).unwrap();
    sync_queue::adicionar(&conn, "clientes", "apagado_local", "DELETE", None).unwrap();

    let remote_rows = ["antigo", "enviado", "novo_remoto", "apagado_local"]
      .map(|id| cliente(id, "remoto"))
      .to_vec();
    let snapshots = [snapshot(0, remote_rows)];

    assert!(has_rows_to_delete(&conn, &snapshots).unwrap());
    apply_snapshots(&mut conn, &snapshots).unwrap();
    assert!(!has_rows_to_delete(&conn, &snapshots).unwrap());

    let expected = [
      ("antigo", "remoto"),
      ("enviado", "remoto"),
      ("novo_local", "local"),
      ("novo_remoto", "remoto"),
    ]
    .map(|(id, nome)| (id.to_string(), nome.to_string()));
    assert_eq!(list_clientes(&conn), expected);
  }

  #[test]
  fn deve_gravar_todas_as_tabelas() {
    let mut conn = create_connection();
    let created_at = "2026-01-01T00:00:00+00:00";
    let snapshots = [
      snapshot(0, vec![cliente("c", "Cliente")]),
      snapshot(
        1,
        vec![json!({
          "id": "g", "produto": "Galão", "quantidade": 50, "quantidade_final": -2,
          "custo_unitario": 10.5, "preco_venda": 18.5, "lucro_esperado": 400,
          "quebras": 0, "valor_quebras": 0, "created_at": created_at
        })],
      ),
      snapshot(
        2,
        vec![json!({
          "id": "p", "cliente_id": "c", "produto": "Galão", "quantidade": 5,
          "preco_unitario": 18.5, "valor_total": 92.5, "status": "Entregue",
          "carga_id": "g", "created_at": created_at
        })],
      ),
      snapshot(
        3,
        vec![json!({
          "id": "m", "produto": "Galão", "quantidade": 50, "tipo": "entrada",
          "origem": "carga", "referencia_id": "g", "created_at": created_at
        })],
      ),
    ];

    apply_snapshots(&mut conn, &snapshots).unwrap();

    let result: (i64, f64, String) = conn
      .query_row(
        "
        SELECT c.quantidade_final, p.valor_total, m.tipo
        FROM pedidos p
        JOIN cargas c ON c.id = p.carga_id
        JOIN movimentacoes m ON m.referencia_id = c.id
        ",
        [],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
      )
      .unwrap();

    assert_eq!(result, (-2, 92.5, "entrada".to_string()));
    assert!(PedidoRepository::existe_para_cliente(&conn, "c").unwrap());
    assert!(!PedidoRepository::existe_para_cliente(&conn, "outro").unwrap());
    assert!(PedidoRepository::existe_para_carga(&conn, "g").unwrap());
    assert!(!PedidoRepository::existe_para_carga(&conn, "outra").unwrap());
  }

  #[test]
  fn deve_restaurar_registro_apos_exclusao_recusada() {
    let conn = create_connection();
    sync_queue::adicionar(&conn, "clientes", "a", "DELETE", None).unwrap();
    let queue_id = conn.last_insert_rowid();

    sync_queue::marcar_como_enviada(&conn, queue_id).unwrap();
    restore_row(&conn, "clientes", cliente("a", "Ana")).unwrap();

    assert_eq!(
      list_clientes(&conn),
      [("a".to_string(), "Ana".to_string())]
    );
  }

  #[test]
  fn deve_reabrir_somente_exclusoes_que_falharam() {
    let conn = create_connection();
    sync_queue::adicionar(&conn, "clientes", "a", "UPDATE", None).unwrap();
    sync_queue::adicionar(&conn, "clientes", "b", "DELETE", None).unwrap();
    conn
      .execute("UPDATE sync_queue SET status = 'FAILED', attempts = 10", [])
      .unwrap();

    sync_queue::reabrir_exclusoes_com_falha(&conn).unwrap();

    let items = sync_queue::listar(&conn).unwrap();
    assert_eq!(items[0].status, "FAILED");
    assert_eq!(items[1].status, "PENDING");
    assert_eq!(items[1].attempts, 0);
  }

  #[test]
  fn deve_detectar_mudancas_na_fila() {
    let conn = create_connection();
    let initial_state = read_queue_state(&conn).unwrap();

    sync_queue::adicionar(&conn, "clientes", "a", "INSERT", None).unwrap();
    let queued_state = read_queue_state(&conn).unwrap();
    assert!(initial_state != queued_state);

    sync_queue::marcar_como_enviada(&conn, conn.last_insert_rowid()).unwrap();
    assert!(queued_state != read_queue_state(&conn).unwrap());
  }

  #[test]
  fn deve_guardar_numero_e_bairro_sem_enviar_os_desconhecidos() {
    let mut conn = create_connection();
    let columns = "SELECT id, nome, telefone, endereco, numero, bairro, observacoes, created_at FROM clientes";

    apply_snapshots(&mut conn, &[snapshot(0, vec![cliente("c1", "Ana")])]).unwrap();

    let mut registro = conn
      .query_row(columns, [], crate::models::cliente::Cliente::from_row)
      .unwrap();

    assert_eq!(registro.numero.as_deref(), Some("10"));
    assert_eq!(registro.bairro.as_deref(), Some("Centro"));

    registro.numero = None;
    registro.bairro = Some(String::new());

    let payload = serde_json::to_value(&registro).unwrap();

    assert!(payload.get("numero").is_none());
    assert_eq!(payload["bairro"], "");
  }
}
