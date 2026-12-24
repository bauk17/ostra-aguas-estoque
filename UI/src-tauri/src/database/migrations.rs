use rusqlite::Connection;

const SYNCED_PRODUTOS_VERSION: i64 = 1;

fn add_column_if_not_exists(
    conn: &Connection,
    table: &str,
    column: &str,
    definition: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| e.to_string())?;

    for row in rows {
        if row.map_err(|e| e.to_string())? == column {
            return Ok(());
        }
    }

    conn.execute(
        &format!("ALTER TABLE {table} ADD COLUMN {column} {definition}"),
        [],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn create_produtos_table(conn: &Connection) -> rusqlite::Result<()> {
    if produtos_table_exists(conn)? {
        return Ok(());
    }

    let tx = conn.unchecked_transaction()?;

    tx.execute_batch(
        "
        CREATE TABLE produtos (
            id TEXT PRIMARY KEY,
            nome TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        INSERT INTO produtos (id, nome, created_at)
        SELECT lower(hex(randomblob(16))), nome, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        FROM (
            SELECT 'Galão 20L Premium' AS nome
            UNION SELECT 'Galão 20L - Água Mineral Vale do Sol'
            UNION SELECT trim(produto) FROM cargas
            UNION SELECT trim(produto) FROM pedidos
        )
        WHERE nome <> '';
        ",
    )?;

    tx.commit()
}

fn produtos_table_exists(conn: &Connection) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'produtos')",
        [],
        |row| row.get(0),
    )
}

fn prepare_produtos_for_sync(conn: &Connection) -> rusqlite::Result<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

    if version >= SYNCED_PRODUTOS_VERSION {
        return Ok(());
    }

    let tx = conn.unchecked_transaction()?;

    if produtos_table_exists(&tx)? {
        tx.execute_batch(
            "
            CREATE TABLE produtos_sincronizados (
                id TEXT PRIMARY KEY,
                nome TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            INSERT INTO produtos_sincronizados (id, nome, created_at)
            SELECT id, nome, created_at
            FROM produtos
            ORDER BY rowid;

            DROP TABLE produtos;
            ALTER TABLE produtos_sincronizados RENAME TO produtos;

            INSERT INTO sync_queue (entity, entity_id, operation, payload, created_at)
            SELECT
                'produtos',
                id,
                'INSERT',
                json_object('id', id, 'nome', nome, 'created_at', created_at),
                strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            FROM produtos
            ORDER BY rowid;
            ",
        )?;
    }

    tx.pragma_update(None, "user_version", SYNCED_PRODUTOS_VERSION)?;
    tx.commit()
}

pub fn run_migrations(conn: &Connection) -> Result<(), String> {

    conn.execute_batch(
        r#"

        CREATE TABLE IF NOT EXISTS cargas (
            id TEXT PRIMARY KEY,
            produto TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            custo_unitario REAL NOT NULL,
            preco_venda REAL,
            lucro_esperado REAL,
            created_at TEXT NOT NULL,
            quebras INTEGER DEFAULT 0,
            valor_quebras REAL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS clientes (
            id TEXT PRIMARY KEY,
            nome TEXT NOT NULL,
            telefone TEXT,
            endereco TEXT,
            created_at TEXT NOT NULL,
            observacoes TEXT,
            numero TEXT,
            bairro TEXT
        );

        CREATE TABLE IF NOT EXISTS movimentacoes (
            id TEXT PRIMARY KEY,
            produto TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            tipo TEXT NOT NULL,
            origem TEXT NOT NULL,
            referencia_id TEXT,
            created_at TEXT NOT NULL,
            carga_id TEXT
        );

        CREATE TABLE IF NOT EXISTS pedidos (
            id TEXT PRIMARY KEY,
            cliente_id TEXT NOT NULL,
            produto TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            preco_unitario REAL NOT NULL,
            valor_total REAL NOT NULL,
            status TEXT DEFAULT 'pendente',
            created_at TEXT NOT NULL,
            carga_id TEXT
        );
        

        CREATE TABLE IF NOT EXISTS sync_queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            operation TEXT NOT NULL,
            payload TEXT,
            created_at TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            next_retry_at TEXT,
            status TEXT NOT NULL DEFAULT 'PENDING'
        );
        
        "#
    )
    .map_err(|e| e.to_string())?;

    add_column_if_not_exists(conn, "cargas", "valor_quebras", "REAL DEFAULT 0")?;
    add_column_if_not_exists(conn, "cargas", "quantidade_final", "INTEGER")?;
    add_column_if_not_exists(conn, "pedidos", "carga_id", "TEXT")?;
    add_column_if_not_exists(
        conn,
        "clientes",
        "observacoes",
        "TEXT"
    )?;
    add_column_if_not_exists(conn, "clientes", "numero", "TEXT")?;
    add_column_if_not_exists(conn, "clientes", "bairro", "TEXT")?;

    conn.execute(
    "
    UPDATE cargas
    SET quantidade_final = quantidade
    WHERE quantidade_final IS NULL
    ",
    [],
    )
    .map_err(|e| e.to_string())?;

    prepare_produtos_for_sync(conn).map_err(|e| e.to_string())?;
    create_produtos_table(conn).map_err(|e| e.to_string())?;

    Ok(())
}