mod backup;
mod commands;
mod database;
mod models;
mod repositories;
mod services;
mod sync;

use backup::*;
use commands::carga::*;
use commands::cliente::*;
use commands::movimentacao::*;
use commands::pedido::*;
use commands::produto::*;
use commands::sessao::*;
use commands::vendas_mes::{obter_metricas_dashboard, obter_vendas_mes};
use tauri::Manager;
use database::connection::DbState;
use commands::sync::*;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db = DbState::new(app.handle())?;
            app.manage(db);
            app.manage(sync::session::SessionManager::load(app.handle())?);

            if !sync::supabase::SYNC_ENABLED {
                println!("[SYNC] Sincronização desligada nesta versão.");
                return Ok(());
            }

            sync::realtime::start_listener(app.handle().clone());

            let app_handle = app.handle().clone();

            tauri::async_runtime::spawn(async move {
                sync::worker::iniciar_worker(app_handle).await;
            });

            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            greet,
            // Clientes
            listar_clientes,
            buscar_cliente,
            criar_cliente,
            atualizar_cliente,
            excluir_cliente,

            // Cargas
            listar_cargas,
            buscar_carga,
            criar_carga,
            excluir_carga,

            // Movimentações
            listar_movimentacoes,
            criar_movimentacao,
            excluir_movimentacao,

            // Pedidos
            listar_pedidos,
            buscar_pedido,
            criar_pedido,
            atualizar_pedido,
            atualizar_status_pedido,
            excluir_pedido,

            // Produtos
            listar_produtos,
            criar_produto,
            atualizar_produto,
            excluir_produto,

            // Dashboard
            obter_metricas_dashboard,
            obter_vendas_mes,

            // Backups 

            criar_backup,
            listar_backups,
            excluir_backup,
            exportar_backup,
            importar_backup,
            restaurar_backup,


            // Sessão
            obter_sessao,
            entrar,
            sair,

            // SYNC
            listar_sync_queue,
            reabrir_sync_queue,
            listar_falhas_sync,
            descartar_sync_queue,
          
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}