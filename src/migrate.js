// Aplica, em ordem, os arquivos .sql de src/migrations que ainda não rodaram.
// Cada arquivo roda uma vez só (fica registrado na tabela "migracoes").
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS migracoes (
    arquivo TEXT PRIMARY KEY,
    aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const feitas = new Set((await pool.query('SELECT arquivo FROM migracoes')).rows.map((r) => r.arquivo));
  const dir = path.join(__dirname, 'migrations');
  const arquivos = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  for (const arquivo of arquivos) {
    if (feitas.has(arquivo)) continue;
    const sql = fs.readFileSync(path.join(dir, arquivo), 'utf8');
    console.log(`Aplicando ${arquivo}...`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO migracoes (arquivo) VALUES ($1)', [arquivo]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  console.log('Banco de dados em dia.');
  await pool.end();
}

migrate().catch((err) => {
  console.error('Erro ao aplicar as migrações:', err);
  process.exit(1);
});
