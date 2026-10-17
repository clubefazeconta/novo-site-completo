const { Pool, types } = require('pg');

// Datas (DATE) chegam como texto AAAA-MM-DD, sem conversão de fuso.
types.setTypeParser(1082, (v) => v);

const url = process.env.DATABASE_URL || '';
const pool = new Pool({
  connectionString: url,
  ssl: /railway|rlwy/.test(url) ? { rejectUnauthorized: false } : false,
});

// Um erro numa conexão ociosa não pode derrubar o processo.
pool.on('error', (err) => console.error('Erro no pool do Postgres:', err));

async function q(text, params) {
  return pool.query(text, params);
}

async function one(text, params) {
  const r = await pool.query(text, params);
  return r.rows[0] || null;
}

async function many(text, params) {
  const r = await pool.query(text, params);
  return r.rows;
}

// Executa várias operações numa transação só.
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn({
      q: (t, p) => client.query(t, p),
      one: async (t, p) => (await client.query(t, p)).rows[0] || null,
      many: async (t, p) => (await client.query(t, p)).rows,
    });
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, q, one, many, tx };
