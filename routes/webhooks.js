const express = require('express');
const pool = require('../db');
const { buscarAssinaturaMaisRecenteDoCliente, buscarPrimeiraCobranca, atualizarValorPagamento } = require('../services/asaas');

const router = express.Router();

// Quando o Checkout é pago, o Asaas já criou a assinatura de verdade por
// trás — aqui a gente acha ela e transforma o checkout pendente na
// assinatura real, aplicando cupom/cores que estavam guardados.
async function resolverCheckoutPago(checkoutId) {
  const pendenteResult = await pool.query(
    'SELECT * FROM checkouts_pendentes WHERE asaas_checkout_id = $1',
    [checkoutId]
  );
  const pendente = pendenteResult.rows[0];
  if (!pendente) return; // não é um checkout nosso, ou já foi resolvido

  const clienteResult = await pool.query('SELECT asaas_customer_id FROM clientes WHERE id = $1', [pendente.cliente_id]);
  const asaasCustomerId = clienteResult.rows[0]?.asaas_customer_id;
  if (!asaasCustomerId) return;

  const assinaturaAsaas = await buscarAssinaturaMaisRecenteDoCliente(asaasCustomerId);
  if (!assinaturaAsaas) return;

  await pool.query(
    `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, cupom_id, disco_cor_id, elastico_cor_id)
     VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW(), $3, $4, $5)
     ON CONFLICT (asaas_subscription_id) DO NOTHING`,
    [pendente.cliente_id, assinaturaAsaas.id, pendente.cupom_id, pendente.disco_cor_id, pendente.elastico_cor_id]
  );

  if (pendente.cupom_id) {
    const assinaturaId = (await pool.query('SELECT id FROM assinaturas WHERE asaas_subscription_id = $1', [assinaturaAsaas.id])).rows[0].id;
    await pool.query('INSERT INTO cupons_utilizados (cupom_id, assinatura_id) VALUES ($1, $2)', [pendente.cupom_id, assinaturaId]);
  }

  // Se o cupom era só pra primeira cobrança, ajusta o valor dela isoladamente agora
  if (pendente.valor_primeira_cobranca) {
    const primeiraCobranca = await buscarPrimeiraCobranca(assinaturaAsaas.id);
    if (primeiraCobranca) {
      await atualizarValorPagamento(primeiraCobranca.id, Number(pendente.valor_primeira_cobranca));
    }
  }

  await pool.query('DELETE FROM checkouts_pendentes WHERE id = $1', [pendente.id]);
}


// Insere ou atualiza uma cobrança individual, ligada à assinatura pelo
// asaas_subscription_id. Se a cobrança já existir (mesmo asaas_payment_id),
// só atualiza o status — não duplica.
async function registrarPagamento(payment, status) {
  if (!payment?.id || !payment?.subscription) return;

  let assinaturaResult = await pool.query(
    'SELECT id FROM assinaturas WHERE asaas_subscription_id = $1',
    [payment.subscription]
  );

  // Pode ser que o pagamento chegue antes da gente saber que essa
  // assinatura existe (ordem dos webhooks não é garantida) — tenta resolver
  if (assinaturaResult.rows.length === 0 && payment.customer) {
    await resolverCheckoutPendentePorAssinatura(payment.customer, payment.subscription);
    assinaturaResult = await pool.query(
      'SELECT id FROM assinaturas WHERE asaas_subscription_id = $1',
      [payment.subscription]
    );
  }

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

async function resolverCheckoutPendentePorAssinatura(asaasCustomerId, asaasSubscriptionId) {
  const pendenteResult = await pool.query(
    `SELECT cp.* FROM checkouts_pendentes cp
     JOIN clientes c ON c.id = cp.cliente_id
     WHERE c.asaas_customer_id = $1`,
    [asaasCustomerId]
  );
  const pendente = pendenteResult.rows[0];
  if (!pendente) return;

  await pool.query(
    `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, cupom_id, disco_cor_id, elastico_cor_id)
     VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW(), $3, $4, $5)
     ON CONFLICT (asaas_subscription_id) DO NOTHING`,
    [pendente.cliente_id, asaasSubscriptionId, pendente.cupom_id, pendente.disco_cor_id, pendente.elastico_cor_id]
  );

  if (pendente.cupom_id) {
    const assinaturaId = (await pool.query('SELECT id FROM assinaturas WHERE asaas_subscription_id = $1', [asaasSubscriptionId])).rows[0].id;
    await pool.query('INSERT INTO cupons_utilizados (cupom_id, assinatura_id) VALUES ($1, $2)', [pendente.cupom_id, assinaturaId]);
  }

  if (pendente.valor_primeira_cobranca) {
    const primeiraCobranca = await buscarPrimeiraCobranca(asaasSubscriptionId);
    if (primeiraCobranca) {
      await atualizarValorPagamento(primeiraCobranca.id, Number(pendente.valor_primeira_cobranca));
    }
  }

  await pool.query('DELETE FROM checkouts_pendentes WHERE id = $1', [pendente.id]);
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
        // Se essa assinatura ainda não existe no nosso banco, pode ser
        // porque acabou de nascer de um Checkout pago — tenta resolver
        await resolverCheckoutPendentePorAssinatura(evento.subscription.customer, evento.subscription.id);
        await pool.query(
          `UPDATE assinaturas SET proxima_cobranca = $1, atualizado_em = NOW()
           WHERE asaas_subscription_id = $2`,
          [evento.subscription.nextDueDate || null, evento.subscription.id]
        );
        break;

      // O Checkout foi pago — a assinatura de verdade já existe no Asaas,
      // só falta linkar ela com o checkout pendente que a gente guardou
      case 'CHECKOUT_PAID':
        await resolverCheckoutPago(evento.checkout.id);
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
