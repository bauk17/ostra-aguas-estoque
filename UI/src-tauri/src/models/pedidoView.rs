use serde::{Deserialize, Serialize};
use rusqlite::Row;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PedidoView {

    pub id: String,

    pub cliente_id: String,

    pub cliente: String,

    pub endereco: Option<String>,

    pub numero: Option<String>,

    pub bairro: Option<String>,

    pub produto: String,

    pub preco_unitario: f64,

    pub valor_total: f64,

    pub quantidade: i64,

    pub status: String,

    pub carga_id: Option<String>,

    pub carga_produto: Option<String>,

    pub carga_created_at: Option<String>,

    pub created_at: String,
}

impl PedidoView {

    pub fn from_row(row: &Row) -> rusqlite::Result<Self> {

        Ok(Self {

            id: row.get("id")?,

            cliente_id: row.get("cliente_id")?,

            cliente: row.get("cliente")?,

            endereco: row.get("endereco")?,

            numero: row.get("numero")?,

            bairro: row.get("bairro")?,

            produto: row.get("produto")?,

            preco_unitario: row.get("preco_unitario")?,

            valor_total: row.get("valor_total")?,

            quantidade: row.get("quantidade")?,

            status: row.get("status")?,

            carga_id: row.get("carga_id")?,

            carga_produto: row.get("carga_produto")?,

            created_at: row.get("created_at")?,
            
            carga_created_at: row.get("carga_created_at")?,
        })
    }
}