const express = require('express');
const pool = require('../db');

const router = express.Router();

// Insere ou atualiza uma cobrança individual, ligada à assinatura pelo
// asaas_subscription_id. Se a cobrança já existir (mesmo asaas_payment_id),
// só atualiza o status — não duplica.
async function registrarPagamento(payment, status) {
  if (!payment?.id || !payment?.subscription) return;

  const assinaturaResult = await pool.query(
    'SELECT id FROM assinaturas WHERE asaas_subscription_id = $1',
    [payment.subscription]
  );
  const assinaturaId = assinaturaResult.rows[0]?.id;
  if (!assinaturaId) return;

  await pool.query(
    `INSERT INTO pagamentos (assinatura_id, asaas_payment_id, status, valor, vencimento, pago_em)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (asaas_payment_id)
     DO UPDATE SET status = $3, pago_em = $6`,
    [
      assinaturaId,
      payment.id,
      status,
      payment.value || null,
      payment.dueDate || null,
      status === 'CONFIRMED' ? new Date() : null,
    ]
  );
}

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
      // Esses eventos dizem que a "recorrência" está ativa, não que o
      // pagamento desse ciclo foi confirmado — por isso só atualizam a
      // data da próxima cobrança, nunca o status de pagamento.
      case 'SUBSCRIPTION_CREATED':
      case 'SUBSCRIPTION_UPDATED':
        await pool.query(
          `UPDATE assinaturas SET proxima_cobranca = $1, atualizado_em = NOW()
           WHERE asaas_subscription_id = $2`,
          [evento.subscription.nextDueDate || null, evento.subscription.id]
        );
        break;

      // Esses sim significam que a assinatura parou de verdade
      case 'SUBSCRIPTION_INACTIVATED':
      case 'SUBSCRIPTION_DELETED':
        await pool.query(
          `UPDATE assinaturas SET status = $1, atualizado_em = NOW() WHERE asaas_subscription_id = $2`,
          [evento.event === 'SUBSCRIPTION_DELETED' ? 'DELETED' : 'INACTIVE', evento.subscription.id]
        );
        break;

      // Pagamento confirmado é o único evento que realmente garante que
      // aquela cobrança específica foi paga
      case 'PAYMENT_RECEIVED':
      case 'PAYMENT_CONFIRMED':
        await registrarPagamento(evento.payment, 'CONFIRMED');
        if (evento.payment?.subscription) {
          await pool.query(
            `UPDATE assinaturas SET status = 'ACTIVE', atualizado_em = NOW() WHERE asaas_subscription_id = $1`,
            [evento.payment.subscription]
          );
        }
        break;

      case 'PAYMENT_OVERDUE':
        await registrarPagamento(evento.payment, 'OVERDUE');
        if (evento.payment?.subscription) {
          await pool.query(
            `UPDATE assinaturas SET status = 'ATRASADA', atualizado_em = NOW() WHERE asaas_subscription_id = $1`,
            [evento.payment.subscription]
          );
        }
        break;

      case 'PAYMENT_CREATED':
        // Cobrança nova gerada pro próximo ciclo (ainda pendente)
        await registrarPagamento(evento.payment, 'PENDING');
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
