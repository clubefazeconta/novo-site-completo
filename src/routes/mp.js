// Webhook do Mercado Pago (/api/mp/webhook). Guarda o aviso e responde na hora.
// O aviso não é confiável por si só: o processamento lê a assinatura e as faturas de novo na API do MP.
const express = require('express');
const { q } = require('../db');
const mp = require('../lib/mercadopago');

const router = express.Router();
const TIPOS = { preapproval: 'subscription_preapproval', authorized_payment: 'subscription_authorized_payment' };

router.post('/webhook', async (req, res) => {
  const b = req.body || {};
  const bruto = String(b.type || req.query.type || req.query.topic || 'desconhecido').slice(0, 80);
  const tipo = TIPOS[bruto] || bruto;
  const recurso = String(b.data?.id || req.query['data.id'] || req.query.id || '').slice(0, 80) || null;
  // Produção ainda não está ligada: avisos de produção só entram quando houver chave de produção.
  const ambiente = b.live_mode === true && mp.configurado('producao') ? 'producao' : 'sandbox';
  const eventoId = b.id ? `${ambiente}:${b.id}` : (recurso ? `${ambiente}:${tipo}:${recurso}:${b.action || ''}:${Date.now()}` : null);
  try {
    await q(`INSERT INTO eventos_mp (evento_id, tipo, recurso_id, ambiente, payload) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (evento_id) DO NOTHING`,
      [eventoId, tipo, recurso, ambiente, JSON.stringify({ body: b, query: req.query })]);
    res.sendStatus(200);
    setImmediate(() => require('../lib/mp-assinaturas').processarPendentesMP().catch((e) => console.error('processar avisos mp:', e)));
  } catch (err) {
    console.error('webhook mp:', err);
    res.sendStatus(500);
  }
});

module.exports = router;
