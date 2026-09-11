const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { buscarConfiguracoes } = require('../services/config');

const router = express.Router();

// Preço atual, pra montar o resumo financeiro sem repetir número fixo no site
router.get('/configuracoes', async (req, res) => {
  try {
    const config = await buscarConfiguracoes();
    res.json(config);
  } catch (err) {
    console.error('Erro ao buscar configurações públicas:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Cores disponíveis, pra escolher antes mesmo de ter conta
router.get('/cores', async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT id, tipo, nome, cor_hex FROM cores_diario WHERE disponivel = true ORDER BY tipo, nome'
    );
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao buscar cores públicas:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Cadastro (lead). Se o e-mail já existir, NÃO cria nada e pede login por
// código — evita que alguém abra sessão na conta de outra pessoa.
router.post('/cadastro', async (req, res) => {
  const { nome, email, telefone, cpf, endereco, membros, discoCorId, elasticoCorId } = req.body;

  if (!nome || !email) {
    return res.status(400).json({ erro: 'nome e email são obrigatórios' });
  }

  try {
    const existente = await pool.query('SELECT id FROM clientes WHERE email = $1', [email]);
    if (existente.rows.length > 0) {
      return res.status(409).json({
        erro: 'email_existente',
        mensagem: 'Esse e-mail já tem cadastro. Faça login com o código pra continuar.',
      });
    }

    const cliente = await pool.query(
      'INSERT INTO clientes (nome, email, telefone, cpf) VALUES ($1, $2, $3, $4) RETURNING id',
      [nome, email, telefone || null, cpf || null]
    );
    const clienteId = cliente.rows[0].id;

    if (endereco) {
      await pool.query(
        `INSERT INTO enderecos (cliente_id, cep, logradouro, numero, complemento, bairro, cidade, estado, padrao)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
        [
          clienteId,
          endereco.cep || null,
          endereco.logradouro || null,
          endereco.numero || null,
          endereco.complemento || null,
          endereco.bairro || null,
          endereco.cidade || null,
          endereco.estado || null,
        ]
      );
    }

    if (Array.isArray(membros)) {
      for (const membro of membros) {
        if (!membro.nome) continue;
        await pool.query(
          'INSERT INTO membros_familia (cliente_id, nome, data_nascimento, genero) VALUES ($1, $2, $3, $4)',
          [clienteId, membro.nome, membro.data_nascimento || null, membro.genero || null]
        );
      }
    }

    // Autologin: e-mail era novo, então já pode confiar e abrir sessão direto
    const token = jwt.sign({ clienteId }, process.env.JWT_SECRET, { expiresIn: '30d' });
    res.cookie('sessao', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.json({ mensagem: 'Cadastro realizado', clienteId, discoCorId, elasticoCorId });
  } catch (err) {
    console.error('Erro ao cadastrar lead:', err);
    res.status(500).json({ erro: 'Erro interno ao cadastrar' });
  }
});

module.exports = router;
