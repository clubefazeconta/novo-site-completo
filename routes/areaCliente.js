const express = require('express');
const pool = require('../db');

const router = express.Router();

// Perfil básico do cliente logado
router.get('/perfil', async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT nome, email, telefone FROM clientes WHERE id = $1',
      [req.clienteId]
    );
    res.json(resultado.rows[0] || null);
  } catch (err) {
    console.error('Erro ao buscar perfil:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar perfil' });
  }
});

router.put('/perfil', async (req, res) => {
  const { nome, telefone } = req.body;
  try {
    await pool.query('UPDATE clientes SET nome = $1, telefone = $2 WHERE id = $3', [
      nome,
      telefone,
      req.clienteId,
    ]);
    res.json({ mensagem: 'Perfil atualizado' });
  } catch (err) {
    console.error('Erro ao atualizar perfil:', err);
    res.status(500).json({ erro: 'Erro interno ao atualizar perfil' });
  }
});

// Membros da família
router.get('/membros', async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT id, nome, data_nascimento FROM membros_familia WHERE cliente_id = $1 ORDER BY id',
      [req.clienteId]
    );
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar membros:', err);
    res.status(500).json({ erro: 'Erro interno ao listar membros' });
  }
});

router.post('/membros', async (req, res) => {
  const { nome, data_nascimento, genero } = req.body;
  if (!nome) return res.status(400).json({ erro: 'nome é obrigatório' });
  try {
    const resultado = await pool.query(
      'INSERT INTO membros_familia (cliente_id, nome, data_nascimento, genero) VALUES ($1, $2, $3, $4) RETURNING id',
      [req.clienteId, nome, data_nascimento || null, genero || null]
    );
    res.json({ mensagem: 'Membro adicionado', id: resultado.rows[0].id });
  } catch (err) {
    console.error('Erro ao adicionar membro:', err);
    res.status(500).json({ erro: 'Erro interno ao adicionar membro' });
  }
});

router.delete('/membros/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM membros_familia WHERE id = $1 AND cliente_id = $2', [
      req.params.id,
      req.clienteId,
    ]);
    res.json({ mensagem: 'Membro removido' });
  } catch (err) {
    console.error('Erro ao remover membro:', err);
    res.status(500).json({ erro: 'Erro interno ao remover membro' });
  }
});

// Endereço (um só por cliente, por enquanto — sempre o "padrão")
router.get('/endereco', async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT * FROM enderecos WHERE cliente_id = $1 AND padrao = true LIMIT 1',
      [req.clienteId]
    );
    res.json(resultado.rows[0] || null);
  } catch (err) {
    console.error('Erro ao buscar endereço:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar endereço' });
  }
});

router.put('/endereco', async (req, res) => {
  const { cep, logradouro, numero, complemento, bairro, cidade, estado } = req.body;
  try {
    const existente = await pool.query(
      'SELECT id FROM enderecos WHERE cliente_id = $1 AND padrao = true LIMIT 1',
      [req.clienteId]
    );

    if (existente.rows.length > 0) {
      await pool.query(
        `UPDATE enderecos SET cep=$1, logradouro=$2, numero=$3, complemento=$4, bairro=$5, cidade=$6, estado=$7
         WHERE id = $8`,
        [cep, logradouro, numero, complemento, bairro, cidade, estado, existente.rows[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO enderecos (cliente_id, cep, logradouro, numero, complemento, bairro, cidade, estado, padrao)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
        [req.clienteId, cep, logradouro, numero, complemento, bairro, cidade, estado]
      );
    }
    res.json({ mensagem: 'Endereço salvo' });
  } catch (err) {
    console.error('Erro ao salvar endereço:', err);
    res.status(500).json({ erro: 'Erro interno ao salvar endereço' });
  }
});

router.get('/cores-disponiveis', async (req, res) => {
  try {
    const resultado = await pool.query(
      'SELECT id, tipo, nome, cor_hex FROM cores_diario WHERE disponivel = true ORDER BY tipo, nome'
    );
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar cores disponíveis:', err);
    res.status(500).json({ erro: 'Erro interno ao listar cores' });
  }
});

router.get('/boxes', async (req, res) => {
  const clienteId = req.clienteId; // preenchido pelo middleware exigirLogin
  try {
    // Box atual = a de mes_referencia mais recente do cliente
    const atualResult = await pool.query(
      `SELECT mes_referencia, data_pagamento, data_prevista_envio,
              codigo_rastreio, ultimo_status_rastreio
       FROM boxes_recebidas
       WHERE cliente_id = $1
       ORDER BY mes_referencia DESC
       LIMIT 1`,
      [clienteId]
    );

    const atual = atualResult.rows[0] || null;

    // Anteriores = todas as outras, mais recente primeiro
    const anterioresResult = await pool.query(
      `SELECT mes_referencia, status_envio
       FROM boxes_recebidas
       WHERE cliente_id = $1
         AND mes_referencia < COALESCE($2, mes_referencia + interval '1 day')
       ORDER BY mes_referencia DESC`,
      [clienteId, atual ? atual.mes_referencia : null]
    );

    res.json({
      atual,
      anteriores: anterioresResult.rows,
    });
  } catch (err) {
    console.error('Erro ao buscar boxes do cliente:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar boxes' });
  }
});

module.exports = router;
