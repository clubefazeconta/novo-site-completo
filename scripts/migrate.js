// Roda todos os arquivos .sql da pasta migrations/, em ordem.
// Uso: npm run migrate (com DATABASE_URL já configurada no ambiente)

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../db');

async function migrate() {
  const dir = path.join(__dirname, '..', 'migrations');
  const arquivos = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  for (const arquivo of arquivos) {
    const sql = fs.readFileSync(path.join(dir, arquivo), 'utf8');
    console.log(`Aplicando ${arquivo}...`);
    await pool.query(sql);
  }

  console.log('Migrations aplicadas com sucesso.');
  await pool.end();
}

migrate().catch((err) => {
  console.error('Erro ao rodar migrations:', err);
  process.exit(1);
});
