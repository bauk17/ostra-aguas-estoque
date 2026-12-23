use rusqlite::Result;

use crate::{
    database::connection::DbState,
    models::pedido::Pedido,
    models::pedidoView::PedidoView,
    repositories::pedido_repository::PedidoRepository,
    repositories::carga_repository::CargaRepository,

};


pub struct PedidoService;

fn status_igual(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

fn descontar_estoque_da_carga(
    tx: &rusqlite::Transaction<'_>,
    carga_id: &str,
    quantidade: i64,
) -> Result<()> {
    let quantidade_final: i64 = tx.query_row(
        "
        SELECT COALESCE(quantidade_final, quantidade)
        FROM cargas
        WHERE id = ?
        ",
        [carga_id],
        |row| row.get(0),
    )
    .map_err(|_| {
        rusqlite::Error::InvalidParameterName(
            format!("Carga não encontrada para o pedido: {}", carga_id),
        )
    })?;

    if quantidade_final < quantidade {
        return Err(
            rusqlite::Error::InvalidParameterName(
                format!(
                    "Quantidade insuficiente na carga. Disponível: {}, necessário: {}",
                    quantidade_final,
                    quantidade
                )
            )
        );
    }

    tx.execute(
        "
        UPDATE cargas
        SET quantidade_final = COALESCE(quantidade_final, quantidade) - ?
        WHERE id = ?
        ",
        rusqlite::params![quantidade, carga_id],
    )?;

    Ok(())
}

fn erro_de_negocio(mensagem: impl Into<String>) -> rusqlite::Error {
    rusqlite::Error::InvalidParameterName(mensagem.into())
}

fn enfileirar_carga(
    tx: &rusqlite::Transaction<'_>,
    carga_id: &str,
) -> Result<()> {
    let Some(carga) = CargaRepository::buscar_por_id_na_conexao(tx, carga_id)? else {
        return Ok(());
    };

    let payload = serde_json::to_value(&carga)
        .map_err(|e| erro_de_negocio(format!("Erro ao serializar carga: {}", e)))?;

    crate::sync::sync_queue::adicionar(
        tx,
        "cargas",
        carga_id,
        "UPDATE",
        Some(&payload),
    )
    .map_err(|e| erro_de_negocio(format!("Erro ao adicionar carga à fila: {}", e)))
}

fn movimentar_carga(
    tx: &rusqlite::Transaction<'_>,
    carga_id: &str,
    quantidade_a_descontar: i64,
) -> Result<()> {
    if quantidade_a_descontar == 0 {
        return Ok(());
    }

    if quantidade_a_descontar > 0 {
        descontar_estoque_da_carga(tx, carga_id, quantidade_a_descontar)?;
    } else {
        tx.execute(
            "
            UPDATE cargas
            SET quantidade_final = COALESCE(quantidade_final, quantidade) - ?
            WHERE id = ?
            ",
            rusqlite::params![quantidade_a_descontar, carga_id],
        )?;
    }

    enfileirar_carga(tx, carga_id)
}

fn quantidade_entregue(pedido: &Pedido) -> i64 {
    if status_igual(&pedido.status, "entregue") {
        return pedido.quantidade;
    }

    0
}

fn ajustar_estoque_da_edicao(
    tx: &rusqlite::Transaction<'_>,
    anterior: &Pedido,
    atualizado: &Pedido,
) -> Result<()> {
    let entregue_antes = quantidade_entregue(anterior);
    let entregue_agora = quantidade_entregue(atualizado);

    if entregue_agora > 0 && atualizado.carga_id.is_none() {
        return Err(erro_de_negocio("O pedido não possui uma carga associada."));
    }

    if anterior.carga_id == atualizado.carga_id {
        let Some(carga_id) = &atualizado.carga_id else {
            return Ok(());
        };

        return movimentar_carga(tx, carga_id, entregue_agora - entregue_antes);
    }

    if let Some(carga_id) = &atualizado.carga_id {
        movimentar_carga(tx, carga_id, entregue_agora)?;
    }

    if let Some(carga_id) = &anterior.carga_id {
        movimentar_carga(tx, carga_id, -entregue_antes)?;
    }

    Ok(())
}

impl PedidoService {

    pub fn listar(
        db: &DbState,
    ) -> Result<Vec<PedidoView>> {

        PedidoRepository::listar(db)
    }

    pub fn buscar(
        db: &DbState,
        id: &str,
    ) -> Result<Option<Pedido>> {

        PedidoRepository::buscar_por_id(db, id)
    }

    pub fn criar(
        db: &DbState,
        pedido: &Pedido,
    ) -> Result<()> {

        let mut conn = db.conn.lock().unwrap();

        let tx = conn.transaction()?;

        if let Some(carga_id) = &pedido.carga_id {
            if status_igual(&pedido.status, "entregue") {
                descontar_estoque_da_carga(&tx, carga_id, pedido.quantidade)?;
            }
        }

        tx.execute(
            "
            INSERT INTO pedidos
            (
                id,
                cliente_id,
                produto,
                quantidade,
                preco_unitario,
                valor_total,
                status,
                carga_id,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ",
            rusqlite::params![
                pedido.id,
                pedido.cliente_id,
                pedido.produto,
                pedido.quantidade,
                pedido.preco_unitario,
                pedido.valor_total,
                pedido.status,
                pedido.carga_id,
                pedido.created_at
            ],
        )?;


        let payload = serde_json::to_value(pedido)
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!(
                    "Erro ao serializar pedido para sincronização: {}",
                    e
                )
            )
        })?;

        crate::sync::sync_queue::adicionar(
            &tx,
            "pedidos",
            &pedido.id,
            "INSERT",
            Some(&payload),
        )
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!("Erro ao adicionar pedido à fila: {}", e)
            )
        })?;

        tx.commit()?;

        Ok(())
    }

    pub fn atualizar(
        db: &DbState,
        pedido: &Pedido,
    ) -> Result<()> {
        let mut conn = db.conn.lock().unwrap();

        let tx = conn.transaction()?;

        let pedido_anterior =
            PedidoRepository::buscar_por_id_na_conexao(&tx, &pedido.id)?
                .ok_or_else(|| erro_de_negocio("O pedido não foi encontrado."))?;

        ajustar_estoque_da_edicao(&tx, &pedido_anterior, pedido)?;

        // Atualiza o pedido no SQLite
        PedidoRepository::atualizar_na_transaction(
            &tx,
            pedido,
        )?;

        // Prepara o payload para sincronização
        let payload = serde_json::to_value(pedido)
            .map_err(|e| {
                rusqlite::Error::InvalidParameterName(
                    format!(
                        "Erro ao serializar pedido para sincronização: {}",
                        e
                    )
                )
            })?;

        // Adiciona a atualização à fila
        crate::sync::sync_queue::adicionar(
            &tx,
            "pedidos",
            &pedido.id,
            "UPDATE",
            Some(&payload),
        )
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!(
                    "Erro ao adicionar pedido à fila: {}",
                    e
                )
            )
        })?;

        tx.commit()?;

        Ok(())
    }

    pub fn excluir(
        db: &DbState,
        id: &str,
    ) -> Result<()> {
        let mut conn = db.conn.lock().unwrap();

        let tx = conn.transaction()?;

        // Exclui o pedido do SQLite
        tx.execute(
            "DELETE FROM pedidos WHERE id = ?",
            [id],
        )?;

        // Adiciona a operação de DELETE na fila
        crate::sync::sync_queue::adicionar(
            &tx,
            "pedidos",
            id,
            "DELETE",
            None,
        )
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!("Erro ao adicionar exclusão do pedido à fila: {}", e)
            )
        })?;

        tx.commit()?;

        Ok(())
    }

    pub fn atualizar_status(
    db: &DbState,
    id: &str,
    novo_status: &str,
    ) -> Result<()> {

        let mut conn = db.conn.lock().unwrap();

        let tx = conn.transaction()?;

        // =====================================================
        // BUSCA O PEDIDO ATUAL
        // =====================================================

        let (status_atual, carga_id, quantidade): (
            String,
            Option<String>,
            i64,
        ) = tx.query_row(
            "
            SELECT
                status,
                carga_id,
                quantidade
            FROM pedidos
            WHERE id = ?
            ",
            [id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                ))
            },
        )?;

        // =====================================================
        // SE O STATUS NÃO MUDOU, NÃO FAZ NADA
        // =====================================================

        if status_igual(&status_atual, novo_status) {
            tx.commit()?;
            return Ok(());
        }

        // =====================================================
        // PEDIDO SENDO MARCADO COMO ENTREGUE
        // =====================================================

        if status_igual(novo_status, "entregue") && !status_igual(&status_atual, "entregue") {

            let carga_id = carga_id.as_ref().ok_or_else(|| {
                rusqlite::Error::InvalidParameterName(
                    "Pedido não possui uma carga associada.".into()
                )
            })?;

            descontar_estoque_da_carga(&tx, carga_id, quantidade)?;



            let carga_atualizada =
                CargaRepository::buscar_por_id_na_conexao(&tx, carga_id)?
                    .ok_or_else(|| {
                        rusqlite::Error::InvalidParameterName(
                            format!("Carga não encontrada: {}", carga_id),
                        )
                    })?;

            let payload = serde_json::to_value(&carga_atualizada)
                .map_err(|e| {
                    rusqlite::Error::InvalidParameterName(
                        format!(
                            "Erro ao serializar carga para sincronização: {}",
                            e
                        )
                    )
                })?;

            crate::sync::sync_queue::adicionar(
                &tx,
                "cargas",
                &carga_atualizada.id,
                "UPDATE",
                Some(&payload),
            )
            .map_err(|e| {
                rusqlite::Error::InvalidParameterName(
                    format!("Erro ao adicionar carga à fila: {}", e)
                )
            })?;
        }

        // =====================================================
        // ATUALIZA O STATUS DO PEDIDO
        // =====================================================

        let pedido = PedidoRepository::buscar_por_id_na_conexao(&tx, id)?
            .ok_or_else(|| {
                rusqlite::Error::InvalidParameterName(
                    format!("Pedido não encontrado: {}", id),
                )
            })?;

        let pedido_atualizado = Pedido {
            status: novo_status.to_string(),
            ..pedido
        };

        PedidoRepository::atualizar_na_transaction(
            &tx,
            &pedido_atualizado,
        )?;


        let payload = serde_json::to_value(&pedido_atualizado)
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!("Erro ao serializar pedido para sincronização: {}", e)
            )
        })?;

        crate::sync::sync_queue::adicionar(
            &tx,
            "pedidos",
            &pedido_atualizado.id,
            "UPDATE",
            Some(&payload),
        )
        .map_err(|e| {
            rusqlite::Error::InvalidParameterName(
                format!("Erro ao adicionar pedido à fila: {}", e)
            )
        })?;

        tx.commit()?;

        Ok(())
    }

    pub fn concluir_pedido(
    db: &DbState,
    pedido_id: &str,
    ) -> Result<()> {

        let mut conn = db.conn.lock().unwrap();

        let tx = conn.transaction()?;

        tx.commit()?;

        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::{descontar_estoque_da_carga, PedidoService, status_igual};
    use crate::{
        database::{connection::DbState, migrations::run_migrations},
        models::pedido::Pedido,
    };
    use rusqlite::Connection;
    use std::sync::Mutex;

    #[test]
    fn deve_descontar_quantidade_final_da_carga_apenas_quando_entregue() {
        let mut conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();

        conn.execute(
            "
            INSERT INTO cargas (id, produto, quantidade, custo_unitario, preco_venda, lucro_esperado, quantidade_final, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ",
            rusqlite::params![
                "carga-1",
                "Galão 20L",
                50,
                10.0,
                18.5,
                400.0,
                50,
                "2024-01-01T00:00:00Z"
            ],
        )
        .unwrap();

        let tx = conn.transaction().unwrap();
        descontar_estoque_da_carga(&tx, "carga-1", 12).unwrap();
        tx.commit().unwrap();

        let restante: i64 = conn
            .query_row(
                "SELECT quantidade_final FROM cargas WHERE id = ?",
                ["carga-1"],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(restante, 38);
        assert!(status_igual("Entregue", "entregue"));
    }

    #[test]
    fn nao_deve_descontar_carga_quando_pedido_esta_pendente() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();

        conn.execute(
            "
            INSERT INTO cargas (id, produto, quantidade, custo_unitario, preco_venda, lucro_esperado, quantidade_final, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ",
            rusqlite::params![
                "carga-1",
                "Galão 20L",
                50,
                10.0,
                18.5,
                400.0,
                50,
                "2024-01-01T00:00:00Z"
            ],
        )
        .unwrap();

        let db = DbState {
            conn: Mutex::new(conn),
        };

        let pedido = Pedido {
            id: "pedido-1".to_string(),
            cliente_id: "cliente-1".to_string(),
            produto: "Galão 20L".to_string(),
            quantidade: 6,
            preco_unitario: 18.5,
            valor_total: 111.0,
            status: "Pendente".to_string(),
            carga_id: Some("carga-1".to_string()),
            created_at: "2024-01-02T00:00:00Z".to_string(),
        };

        PedidoService::criar(&db, &pedido).unwrap();

        let restante: i64 = db.conn.lock().unwrap()
            .query_row(
                "SELECT quantidade_final FROM cargas WHERE id = ?",
                ["carga-1"],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(restante, 50);
    }

    #[test]
    fn deve_descontar_uma_unica_vez_ao_mudar_para_entregue() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();

        conn.execute(
            "
            INSERT INTO cargas (id, produto, quantidade, custo_unitario, preco_venda, lucro_esperado, quantidade_final, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ",
            rusqlite::params![
                "carga-1",
                "Galão 20L",
                50,
                10.0,
                18.5,
                400.0,
                50,
                "2024-01-01T00:00:00Z"
            ],
        )
        .unwrap();

        conn.execute(
            "
            INSERT INTO pedidos (id, cliente_id, produto, quantidade, preco_unitario, valor_total, status, carga_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ",
            rusqlite::params![
                "pedido-1",
                "cliente-1",
                "Galão 20L",
                10,
                18.5,
                185.0,
                "Pendente",
                "carga-1",
                "2024-01-02T00:00:00Z"
            ],
        )
        .unwrap();

        let db = DbState {
            conn: Mutex::new(conn),
        };

        PedidoService::atualizar_status(&db, "pedido-1", "Entregue").unwrap();
        PedidoService::atualizar_status(&db, "pedido-1", "Entregue").unwrap();

        let restante: i64 = db.conn.lock().unwrap()
            .query_row(
                "SELECT quantidade_final FROM cargas WHERE id = ?",
                ["carga-1"],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(restante, 40);
    }

    fn criar_banco_com_cargas() -> DbState {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();

        for (id, quantidade_final) in [("a", 10), ("b", 3)] {
            conn.execute(
                "
                INSERT INTO cargas (id, produto, quantidade, custo_unitario, quantidade_final, created_at)
                VALUES (?, 'Galão 20L', 50, 10.0, ?, '2024-01-01T00:00:00Z')
                ",
                rusqlite::params![id, quantidade_final],
            )
            .unwrap();
        }

        DbState {
            conn: Mutex::new(conn),
        }
    }

    fn criar_pedido(quantidade: i64, status: &str, carga_id: &str) -> Pedido {
        Pedido {
            id: "pedido-1".to_string(),
            cliente_id: "cliente-1".to_string(),
            produto: "Galão 20L".to_string(),
            quantidade,
            preco_unitario: 18.5,
            valor_total: 18.5 * quantidade as f64,
            status: status.to_string(),
            carga_id: Some(carga_id.to_string()),
            created_at: "2024-01-02T00:00:00Z".to_string(),
        }
    }

    fn listar_saldos(db: &DbState) -> Vec<i64> {
        let conn = db.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT quantidade_final FROM cargas ORDER BY id")
            .unwrap();

        stmt.query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    }

    fn contar_fila(db: &DbState) -> i64 {
        db.conn
            .lock()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM sync_queue", [], |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn deve_ajustar_saldo_ao_editar_pedido() {
        let db = criar_banco_com_cargas();
        PedidoService::criar(&db, &criar_pedido(4, "Pendente", "a")).unwrap();

        let edicoes = [
            (6, "Pendente", "a", [10, 3]),
            (6, "Entregue", "a", [4, 3]),
            (10, "Entregue", "a", [0, 3]),
            (2, "Entregue", "a", [8, 3]),
            (3, "Entregue", "b", [10, 0]),
            (3, "Pendente", "b", [10, 3]),
        ];

        for (quantidade, status, carga_id, saldos) in edicoes {
            PedidoService::atualizar(&db, &criar_pedido(quantidade, status, carga_id)).unwrap();
            assert_eq!(listar_saldos(&db), saldos);
        }
    }

    #[test]
    fn deve_bloquear_edicao_sem_saldo_sem_alterar_nada() {
        let db = criar_banco_com_cargas();
        PedidoService::criar(&db, &criar_pedido(8, "Entregue", "a")).unwrap();
        let itens_na_fila = contar_fila(&db);

        for pedido in [
            criar_pedido(11, "Entregue", "a"),
            criar_pedido(4, "Entregue", "b"),
        ] {
            let erro = PedidoService::atualizar(&db, &pedido).unwrap_err();
            assert!(erro.to_string().contains("Quantidade insuficiente"));
        }

        let pedido = PedidoService::buscar(&db, "pedido-1").unwrap().unwrap();
        assert_eq!(pedido.quantidade, 8);
        assert_eq!(listar_saldos(&db), [2, 3]);
        assert_eq!(contar_fila(&db), itens_na_fila);
    }

    #[test]
    fn deve_permitir_reduzir_pedido_em_carga_negativa() {
        let db = criar_banco_com_cargas();
        PedidoService::criar(&db, &criar_pedido(8, "Entregue", "a")).unwrap();
        db.conn
            .lock()
            .unwrap()
            .execute("UPDATE cargas SET quantidade_final = -5 WHERE id = 'a'", [])
            .unwrap();

        PedidoService::atualizar(&db, &criar_pedido(6, "Entregue", "a")).unwrap();

        assert_eq!(listar_saldos(&db), [-3, 3]);
    }
}
