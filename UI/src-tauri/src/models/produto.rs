use rusqlite::Row;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Produto {
    pub id: String,
    pub nome: String,
    pub created_at: String,
}

impl Produto {
    pub fn from_row(row: &Row) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            nome: row.get("nome")?,
            created_at: row.get("created_at")?,
        })
    }
}
