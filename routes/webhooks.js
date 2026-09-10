const express = require('express');
const pool = require('../db');

const router = express.Router();

router.post('/asaas', async (req, res) => {
  // Confirma que a requisição realmente veio do Asaas
  const token = req.headers['asaas-access-token'];
  if (token !== process.env.ASAAS_WEBHOOK_TOKEN) {
    return res.status(401).json({ erro: 'token inválido' });
  }

  const evento = req.body;
  console.log(`[webhook asaas] evento recebido: ${evento.event} (${evento.id})`);

  try {
    // Idempotência: se esse evento já foi processado antes, não faz nada de novo
    const jaProcessado = await pool.query(
      'SELECT 1 FROM eventos_asaas_processados WHERE id = $1',
      [evento.id]
    );
    if (jaProcessado.rows.length > 0) {
      return res.status(200).json({ status: 'evento já processado antes' });
    }

    switch (evento.event) {
      case 'SUBSCRIPTION_CREATED':
      case 'SUBSCRIPTION_UPDATED':
        await pool.query(
          `UPDATE assinaturas SET status = $1, proxima_cobranca = $2, atualizado_em = NOW()
           WHERE asaas_subscription_id = $3`,
          [evento.subscription.status, evento.subscription.nextDueDate || null, evento.subscription.id]
        );
        break;

      case 'SUBSCRIPTION_INACTIVATED':
      case 'SUBSCRIPTION_DELETED':
        await pool.query(
          `UPDATE assinaturas SET status = $1, atualizado_em = NOW() WHERE asaas_subscription_id = $2`,
          [evento.event === 'SUBSCRIPTION_DELETED' ? 'DELETED' : 'INACTIVE', evento.subscription.id]
        );
        break;

      // Pagamento confirmado é o que realmente garante que a assinatura está ativa
      case 'PAYMENT_RECEIVED':
      case 'PAYMENT_CONFIRMED':
        if (evento.payment?.subscription) {
          await pool.query(
            `UPDATE assinaturas SET status = 'ACTIVE', atualizado_em = NOW() WHERE asaas_subscription_id = $1`,
            [evento.payment.subscription]
          );
        }
        break;

      default:
        console.log(`[webhook asaas] evento ignorado (sem regra ainda): ${evento.event}`);
    }

    await pool.query('INSERT INTO eventos_asaas_processados (id) VALUES ($1)', [evento.id]);
    res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('Erro ao processar webhook Asaas:', err);
    // Responde 200 mesmo com erro nosso, pra não travar a fila de eventos do Asaas.
    // O erro fica registrado no log pra gente investigar depois.
    res.status(200).json({ status: 'recebido, mas com erro interno (ver logs)' });
  }
});

module.exports = router;
