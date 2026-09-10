const { Pool } = require('pg');

// No Railway, a variável DATABASE_URL já vem pronta quando você adiciona
// o plugin do Postgres ao projeto — não precisa configurar host/user/senha
// na mão.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway')
    ? { rejectUnauthorized: false }
    : false,
});

pool.on('error', (err) => {
  // Nunca deixar um erro de conexão ociosa derrubar o processo inteiro
  // (mesma lição aprendida no Painel Arello)
  console.error('Erro inesperado no pool do Postgres:', err);
});

module.exports = pool;
