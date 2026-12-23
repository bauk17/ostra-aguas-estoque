use tauri::State;

use crate::{
    database::connection::DbState,
    models::produto::Produto,
    services::produto_service::ProdutoService,
};

#[tauri::command]
pub fn listar_produtos(db: State<DbState>) -> Result<Vec<Produto>, String> {
    let conn = db.conn.lock().unwrap();

    ProdutoService::listar(&conn)
}

#[tauri::command]
pub fn criar_produto(db: State<DbState>, produto: Produto) -> Result<(), String> {
    let conn = db.conn.lock().unwrap();

    ProdutoService::criar(&conn, &produto)
}

#[tauri::command]
pub fn atualizar_produto(db: State<DbState>, produto: Produto) -> Result<(), String> {
    let conn = db.conn.lock().unwrap();

    ProdutoService::atualizar(&conn, &produto)
}

#[tauri::command]
pub fn excluir_produto(db: State<DbState>, id: String) -> Result<(), String> {
    let conn = db.conn.lock().unwrap();

    ProdutoService::excluir(&conn, &id)
}
