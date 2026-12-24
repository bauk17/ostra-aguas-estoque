use tauri::{AppHandle, State};

use crate::{
    database::connection::DbState,
    sync::{discard, sync_queue},
};


#[tauri::command]
pub fn listar_sync_queue(
    db: State<DbState>,
) -> Result<Vec<sync_queue::SyncQueueItem>, String> {

    let conn = db.conn.lock().unwrap();

    sync_queue::listar(&conn)
}

#[tauri::command]
pub fn reabrir_sync_queue(
    app: AppHandle,
    db: State<DbState>,
    id: i64,
) -> Result<(), String> {
    {
        let conn = db.conn.lock().unwrap();

        sync_queue::reabrir(&conn, id)?;
    }

    discard::notify_failures_changed(&app);

    Ok(())
}

#[tauri::command]
pub fn listar_falhas_sync(
    db: State<DbState>,
) -> Result<discard::SyncFailures, String> {
    let conn = db.conn.lock().unwrap();

    discard::list_failures(&conn)
}

#[tauri::command]
pub async fn descartar_sync_queue(
    app: AppHandle,
    id: i64,
) -> Result<(), String> {
    discard::discard(&app, id).await
}
