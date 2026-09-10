const express = require('express');
const pool = require('../db');

const router = express.Router();

// TODO (Fase 2): trocar `req.query.cliente_id` por `req.cliente_id`,
// vindo do middleware de sessão do login por código. Por enquanto aceita
// via query string só pra dar pra testar a rota isoladamente.
router.get('/boxes', async (req, res) => {
  const clienteId = req.query.cliente_id;

  if (!clienteId) {
    return res.status(400).json({ erro: 'cliente_id é obrigatório (temporário até a Fase 2)' });
  }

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
