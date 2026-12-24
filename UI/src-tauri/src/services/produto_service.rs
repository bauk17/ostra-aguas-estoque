use rusqlite::Connection;
use serde_json::json;

use crate::{
    models::produto::Produto,
    repositories::produto_repository::ProdutoRepository,
    sync::sync_queue,
};

pub struct ProdutoService;

impl ProdutoService {
    pub fn listar(conn: &Connection) -> Result<Vec<Produto>, String> {
        ProdutoRepository::listar(conn).map_err(|e| e.to_string())
    }

    pub fn criar(conn: &Connection, produto: &Produto) -> Result<(), String> {
        let nome = validar_nome(conn, &produto.id, &produto.nome)?;
        let produto_validado = Produto {
            nome,
            ..produto.clone()
        };

        let payload = serde_json::to_value(&produto_validado).map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

        ProdutoRepository::criar(&tx, &produto_validado).map_err(|e| e.to_string())?;
        sync_queue::adicionar(&tx, "produtos", &produto.id, "INSERT", Some(&payload))?;

        tx.commit().map_err(|e| e.to_string())
    }

    pub fn atualizar(conn: &Connection, produto: &Produto) -> Result<(), String> {
        let nome = validar_nome(conn, &produto.id, &produto.nome)?;
        let payload = json!({ "id": produto.id, "nome": nome });
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let linhas_alteradas = ProdutoRepository::renomear(&tx, &produto.id, &nome)
            .map_err(|e| e.to_string())?;

        if linhas_alteradas == 0 {
            return Err("Produto não encontrado.".to_string());
        }

        sync_queue::adicionar(&tx, "produtos", &produto.id, "UPDATE", Some(&payload))?;

        tx.commit().map_err(|e| e.to_string())
    }

    pub fn excluir(conn: &Connection, id: &str) -> Result<(), String> {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

        ProdutoRepository::excluir(&tx, id).map_err(|e| e.to_string())?;
        sync_queue::adicionar(&tx, "produtos", id, "DELETE", None)?;

        tx.commit().map_err(|e| e.to_string())
    }
}

fn validar_nome(conn: &Connection, id: &str, nome: &str) -> Result<String, String> {
    let nome_limpo = nome.trim();

    if nome_limpo.is_empty() {
        return Err("O nome do produto é obrigatório.".to_string());
    }

    let nome_comparavel = nome_limpo.to_lowercase();
    let produtos = ProdutoRepository::listar(conn).map_err(|e| e.to_string())?;
    let nome_em_uso = produtos
        .iter()
        .any(|produto| produto.id != id && produto.nome.to_lowercase() == nome_comparavel);

    if nome_em_uso {
        return Err("Já existe um produto com esse nome.".to_string());
    }

    Ok(nome_limpo.to_string())
}

#[cfg(test)]
mod tests {
    use super::ProdutoService;
    use crate::{
        database::migrations::run_migrations, models::produto::Produto, sync::sync_queue,
    };
    use rusqlite::Connection;

    fn abrir_banco() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        conn
    }

    fn novo_produto(id: &str, nome: &str) -> Produto {
        Produto {
            id: id.to_string(),
            nome: nome.to_string(),
            created_at: "2024-01-01T00:00:00Z".to_string(),
        }
    }

    fn nomes(conn: &Connection) -> Vec<String> {
        ProdutoService::listar(conn)
            .unwrap()
            .into_iter()
            .map(|produto| produto.nome)
            .collect()
    }

    #[test]
    fn deve_listar_do_mais_novo_para_o_mais_antigo() {
        let conn = abrir_banco();
        conn.execute("DELETE FROM produtos", []).unwrap();

        for (id, nome, created_at) in [
            ("a", "Antigo", "2026-01-01T10:00:00.000Z"),
            ("b", "Novo", "2026-01-01T09:00:00-03:00"),
            ("c", "Meio", "2026-01-01T11:00:00+00:00"),
        ] {
            let produto = Produto {
                created_at: created_at.to_string(),
                ..novo_produto(id, nome)
            };
            ProdutoService::criar(&conn, &produto).unwrap();
        }

        assert_eq!(nomes(&conn), vec!["Novo", "Meio", "Antigo"]);
    }

    #[test]
    fn deve_recusar_nome_vazio_ou_repetido() {
        let conn = abrir_banco();
        ProdutoService::criar(&conn, &novo_produto("a", "  Água 10L ")).unwrap();

        assert!(nomes(&conn).contains(&"Água 10L".to_string()));
        assert!(ProdutoService::criar(&conn, &novo_produto("b", "   ")).is_err());
        assert!(ProdutoService::criar(&conn, &novo_produto("b", "ÁGUA 10l")).is_err());
        assert!(ProdutoService::atualizar(&conn, &novo_produto("a", "água 10L")).is_ok());
        assert!(ProdutoService::atualizar(&conn, &novo_produto("a", "Galão 20L Premium")).is_err());
        assert!(ProdutoService::atualizar(&conn, &novo_produto("x", "Outro")).is_err());
    }

    #[test]
    fn deve_iniciar_com_os_produtos_ja_usados_uma_unica_vez() {
        let conn = abrir_banco();
        conn.execute_batch(
            "
            DROP TABLE produtos;
            INSERT INTO cargas (id, produto, quantidade, custo_unitario, created_at)
            VALUES ('g', 'Galão 20L Premium', 50, 5, '2024-01-01T00:00:00Z');
            INSERT INTO pedidos (id, cliente_id, produto, quantidade, preco_unitario, valor_total, created_at)
            VALUES ('p', 'c', 'Galão Antigo', 1, 8, 8, '2024-01-01T00:00:00Z');
            ",
        )
        .unwrap();

        run_migrations(&conn).unwrap();
        let mut nomes_iniciais = nomes(&conn);
        nomes_iniciais.sort();
        assert_eq!(
            nomes_iniciais,
            vec![
                "Galão 20L - Água Mineral Vale do Sol",
                "Galão 20L Premium",
                "Galão Antigo",
            ]
        );

        conn.execute("DELETE FROM produtos", []).unwrap();
        run_migrations(&conn).unwrap();
        assert!(nomes(&conn).is_empty());
    }

    #[test]
    fn deve_enfileirar_as_alteracoes_de_produtos() {
        let conn = abrir_banco();
        ProdutoService::criar(&conn, &novo_produto("a", " Água 10L ")).unwrap();
        ProdutoService::atualizar(&conn, &novo_produto("a", "Água 12L")).unwrap();
        ProdutoService::excluir(&conn, "a").unwrap();
        assert!(ProdutoService::criar(&conn, &novo_produto("b", " ")).is_err());

        let fila = sync_queue::listar(&conn).unwrap();
        let operacoes: Vec<&str> = fila.iter().map(|item| item.operation.as_str()).collect();

        assert_eq!(operacoes, ["INSERT", "UPDATE", "DELETE"]);
        assert!(fila.iter().all(|item| item.entity == "produtos" && item.entity_id == "a"));
        assert!(fila[0].payload.as_ref().unwrap().contains("\"Água 10L\""));
        assert!(fila[1].payload.as_ref().unwrap().contains("\"Água 12L\""));
    }

    #[test]
    fn deve_enviar_uma_unica_vez_os_produtos_da_versao_anterior() {
        let conn = abrir_banco();
        assert!(sync_queue::listar(&conn).unwrap().is_empty());

        conn.execute_batch(
            "
            DROP TABLE produtos;
            CREATE TABLE produtos (
                id TEXT PRIMARY KEY, nome TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
            );
            INSERT INTO produtos VALUES
                ('a', 'Galão \"20L\"', '2026-01-01T00:00:00Z'),
                ('b', 'Água', '2026-01-02T00:00:00Z');
            PRAGMA user_version = 0;
            ",
        )
        .unwrap();

        run_migrations(&conn).unwrap();
        run_migrations(&conn).unwrap();

        let fila = sync_queue::listar(&conn).unwrap();
        let payload: serde_json::Value =
            serde_json::from_str(fila[0].payload.as_ref().unwrap()).unwrap();

        assert_eq!(fila.len(), 2);
        assert_eq!(payload["id"], "a");
        assert_eq!(payload["nome"], "Galão \"20L\"");
        assert_eq!(payload["created_at"], "2026-01-01T00:00:00Z");
        assert_eq!(nomes(&conn), vec!["Água", "Galão \"20L\""]);
    }

    #[test]
    fn excluir_ou_renomear_produto_nao_altera_o_historico() {
        let conn = abrir_banco();
        ProdutoService::criar(&conn, &novo_produto("a", "Água 10L")).unwrap();
        conn.execute(
            "
            INSERT INTO cargas (id, produto, quantidade, custo_unitario, created_at)
            VALUES ('g', 'Água 10L', 50, 5, '2024-01-01T00:00:00Z')
            ",
            [],
        )
        .unwrap();

        ProdutoService::atualizar(&conn, &novo_produto("a", "Água 12L")).unwrap();
        ProdutoService::excluir(&conn, "a").unwrap();

        let produto_da_carga: String = conn
            .query_row("SELECT produto FROM cargas WHERE id = 'g'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(produto_da_carga, "Água 10L");
    }
}
