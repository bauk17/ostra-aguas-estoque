use rusqlite::{params, Connection, Result};

use crate::models::produto::Produto;

pub struct ProdutoRepository;

impl ProdutoRepository {
    pub fn listar(conn: &Connection) -> Result<Vec<Produto>> {
        let mut stmt = conn.prepare(
            "
            SELECT id, nome, created_at
            FROM produtos
            ORDER BY julianday(created_at) DESC, rowid DESC
            ",
        )?;

        let produtos = stmt.query_map([], Produto::from_row)?;

        produtos.collect()
    }

    pub fn criar(conn: &Connection, produto: &Produto) -> Result<()> {
        conn.execute(
            "
            INSERT INTO produtos (id, nome, created_at)
            VALUES (?, ?, ?)
            ",
            params![produto.id, produto.nome, produto.created_at],
        )?;

        Ok(())
    }

    pub fn renomear(conn: &Connection, id: &str, nome: &str) -> Result<usize> {
        conn.execute(
            "
            UPDATE produtos
            SET nome = ?
            WHERE id = ?
            ",
            params![nome, id],
        )
    }

    pub fn excluir(conn: &Connection, id: &str) -> Result<()> {
        conn.execute(
            "
            DELETE FROM produtos
            WHERE id = ?
            ",
            params![id],
        )?;

        Ok(())
    }
}
