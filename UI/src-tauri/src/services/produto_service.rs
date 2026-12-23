use rusqlite::Connection;

use crate::{
    models::produto::Produto,
    repositories::produto_repository::ProdutoRepository,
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

        ProdutoRepository::criar(conn, &produto_validado).map_err(|e| e.to_string())
    }

    pub fn atualizar(conn: &Connection, produto: &Produto) -> Result<(), String> {
        let nome = validar_nome(conn, &produto.id, &produto.nome)?;
        let linhas_alteradas = ProdutoRepository::renomear(conn, &produto.id, &nome)
            .map_err(|e| e.to_string())?;

        if linhas_alteradas == 0 {
            return Err("Produto não encontrado.".to_string());
        }

        Ok(())
    }

    pub fn excluir(conn: &Connection, id: &str) -> Result<(), String> {
        ProdutoRepository::excluir(conn, id).map_err(|e| e.to_string())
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
    use crate::{database::migrations::run_migrations, models::produto::Produto};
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
