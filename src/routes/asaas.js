// Webhook do Asaas: confere o token, guarda o aviso e processa logo depois (fora da resposta).
const crypto = require('crypto');
const express = require('express');
const { q } = require('../db');
const { processarPendentes } = require('../lib/conversao');

const router = express.Router();

function igual(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function receber(req, res) {
  const token = req.get('asaas-access-token');
  let ambiente = null;
  if (igual(token, process.env.ASAAS_SANDBOX_WEBHOOK_TOKEN)) ambiente = 'sandbox';
  else if (igual(token, process.env.ASAAS_WEBHOOK_TOKEN)) ambiente = 'producao';
  if (!ambiente) return res.status(401).json({ erro: 'Token inválido.' });

  const b = req.body || {};
  const tipo = String(b.event || 'DESCONHECIDO').slice(0, 80);
  // O Asaas manda um id por evento; ele evita guardar o mesmo aviso duas vezes quando há reenvio.
  const eventoId = b.id ? `${ambiente}:${b.id}` : null;
  try {
    await q(`INSERT INTO eventos_asaas (evento_id, tipo, payload, ambiente) VALUES ($1, $2, $3, $4)
             ON CONFLICT (evento_id) DO NOTHING`, [eventoId, tipo, JSON.stringify(b), ambiente]);
    res.json({ recebido: true });
    setImmediate(() => processarPendentes().catch((e) => console.error('processar avisos:', e)));
  } catch (err) {
    console.error('webhook asaas:', err);
    res.status(500).json({ erro: 'Falha ao guardar o aviso.' });
  }
}

router.post('/webhook', receber);

module.exports = router;
module.exports.receber = receber;
