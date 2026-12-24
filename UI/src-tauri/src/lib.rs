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

#[cfg(debug_assertions)]
fn use_test_environment(config: &mut tauri::Config) {
    config.identifier = "com.caua.estoque.teste".to_string();

    for window in &mut config.app.windows {
        window.title.push_str(" (TESTE)");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg_attr(not(debug_assertions), allow(unused_mut))]
    let mut context = tauri::generate_context!();

    #[cfg(debug_assertions)]
    use_test_environment(context.config_mut());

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
            listar_clientes,
            buscar_cliente,
            criar_cliente,
            atualizar_cliente,
            excluir_cliente,

            listar_cargas,
            buscar_carga,
            criar_carga,
            excluir_carga,

            listar_movimentacoes,
            criar_movimentacao,
            excluir_movimentacao,

            listar_pedidos,
            buscar_pedido,
            criar_pedido,
            atualizar_pedido,
            atualizar_status_pedido,
            excluir_pedido,

            listar_produtos,
            criar_produto,
            atualizar_produto,
            excluir_produto,

            obter_metricas_dashboard,
            obter_vendas_mes,

            criar_backup,
            listar_backups,
            excluir_backup,
            exportar_backup,
            importar_backup,
            restaurar_backup,


            obter_sessao,
            entrar,
            sair,

            listar_sync_queue,
            reabrir_sync_queue,
            listar_falhas_sync,
            descartar_sync_queue,
          
        ])
        .run(context)
        .expect("error while running tauri application");
}