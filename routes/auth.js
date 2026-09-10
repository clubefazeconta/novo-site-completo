const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { enviarCodigoLogin } = require('../services/email');

const router = express.Router();

function gerarCodigo() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Passo 1: cliente informa o e-mail, a gente manda o código
router.post('/solicitar-codigo', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ erro: 'email é obrigatório' });
  console.log(`[solicitar-codigo] pedido recebido pra ${email}`);

  try {
    const clienteResult = await pool.query('SELECT id FROM clientes WHERE email = $1', [email]);

    if (clienteResult.rows.length === 0) {
      // Por enquanto só quem já foi cadastrado manualmente consegue logar
      // (o autocadastro entra na Fase 6, junto com o site público)
      return res.status(404).json({ erro: 'E-mail não encontrado.' });
    }

    const clienteId = clienteResult.rows[0].id;
    const codigo = gerarCodigo();
    const expiraEm = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos

    await pool.query(
      'INSERT INTO codigos_login (cliente_id, codigo, expira_em) VALUES ($1, $2, $3)',
      [clienteId, codigo, expiraEm]
    );

    console.log(`[solicitar-codigo] código gerado, tentando enviar e-mail...`);
    await enviarCodigoLogin(email, codigo);
    console.log(`[solicitar-codigo] e-mail enviado com sucesso`);

    res.json({ mensagem: 'Código enviado pro seu e-mail.' });
  } catch (err) {
    console.error('Erro ao solicitar código:', err);
    res.status(500).json({ erro: 'Erro interno ao enviar código' });
  }
});

// Passo 2: cliente digita o código de volta, a gente confirma e cria a sessão
router.post('/verificar-codigo', async (req, res) => {
  const { email, codigo } = req.body;
  if (!email || !codigo) return res.status(400).json({ erro: 'email e codigo são obrigatórios' });

  try {
    const clienteResult = await pool.query('SELECT id, nome FROM clientes WHERE email = $1', [email]);
    if (clienteResult.rows.length === 0) {
      return res.status(404).json({ erro: 'E-mail não encontrado' });
    }
    const cliente = clienteResult.rows[0];

    const codigoResult = await pool.query(
      `SELECT id FROM codigos_login
       WHERE cliente_id = $1 AND codigo = $2 AND usado = false AND expira_em > NOW()
       ORDER BY criado_em DESC LIMIT 1`,
      [cliente.id, codigo]
    );

    if (codigoResult.rows.length === 0) {
      return res.status(401).json({ erro: 'Código inválido ou expirado' });
    }

    await pool.query('UPDATE codigos_login SET usado = true WHERE id = $1', [codigoResult.rows[0].id]);

    const token = jwt.sign({ clienteId: cliente.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.cookie('sessao', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.json({ mensagem: 'Login realizado', nome: cliente.nome });
  } catch (err) {
    console.error('Erro ao verificar código:', err);
    res.status(500).json({ erro: 'Erro interno ao verificar código' });
  }
});

module.exports = router;
