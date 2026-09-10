const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { exigirAdmin } = require('../middleware/adminAuth');

const router = express.Router();

// Login do admin: uma senha única guardada em variável de ambiente
// (dá pra evoluir pra usuário/senha por pessoa depois, se precisar)
router.post('/login', (req, res) => {
  const { senha } = req.body;
  if (!senha || senha !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ erro: 'Senha incorreta' });
  }

  const token = jwt.sign({ admin: true }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie('sessao_admin', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ mensagem: 'Login de admin realizado' });
});

// Tudo abaixo daqui exige estar logado como admin
router.use(exigirAdmin);

// Lista de assinaturas com o status do último pagamento de cada uma
router.get('/assinaturas', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT
        c.id AS cliente_id, c.nome, c.email,
        a.id AS assinatura_id, a.status AS status_assinatura, a.proxima_cobranca,
        p.status AS status_ultimo_pagamento, p.vencimento AS vencimento_ultimo_pagamento
      FROM assinaturas a
      JOIN clientes c ON c.id = a.cliente_id
      LEFT JOIN LATERAL (
        SELECT status, vencimento FROM pagamentos
        WHERE assinatura_id = a.id
        ORDER BY criado_em DESC LIMIT 1
      ) p ON true
      ORDER BY a.data_inicio DESC
    `);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar assinaturas:', err);
    res.status(500).json({ erro: 'Erro interno ao listar assinaturas' });
  }
});

// Cadastro manual de cliente (antes feito direto no Postgres pelo Railway)
router.post('/clientes', async (req, res) => {
  const { nome, email, cpf, telefone } = req.body;
  if (!nome || !email) {
    return res.status(400).json({ erro: 'nome e email são obrigatórios' });
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO clientes (nome, email, cpf, telefone) VALUES ($1, $2, $3, $4)
       RETURNING id, nome, email`,
      [nome, email, cpf || null, telefone || null]
    );
    res.json({ mensagem: 'Cliente cadastrado', cliente: resultado.rows[0] });
  } catch (err) {
    console.error('Erro ao cadastrar cliente:', err);
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe cliente com esse e-mail' });
    }
    res.status(500).json({ erro: 'Erro interno ao cadastrar cliente' });
  }
});

module.exports = router;
