const express = require('express');
const pool = require('../db');
const { buscarAssinaturaMaisRecenteDoCliente } = require('../services/asaas');
const { enviarPagamentoConfirmado } = require('../services/email');

const router = express.Router();

// Quando um checkout RECORRENTE é pago, o Asaas já criou a assinatura de
// verdade por trás — aqui a gente acha ela e transforma o checkout
// pendente na assinatura real.
async function resolverCheckoutRecorrentePago(pendente) {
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

  await pool.query('DELETE FROM checkouts_pendentes WHERE id = $1', [pendente.id]);
}

// Quando o checkout AVULSO (primeira cobrança com desconto) é pago, a
// assinatura já existe desde a criação (aguardando o segundo ciclo) — só
// precisa marcar como ativa e registrar esse pagamento avulso.
async function resolverCheckoutAvulsoPago(pendente, checkoutId) {
  await pool.query(
    `UPDATE assinaturas SET status = 'ACTIVE', atualizado_em = NOW() WHERE id = $1`,
    [pendente.assinatura_id]
  );

  await pool.query(
    `INSERT INTO pagamentos (assinatura_id, asaas_payment_id, status, valor, vencimento, pago_em)
     VALUES ($1, $2, 'CONFIRMED', $3, CURRENT_DATE, NOW())
     ON CONFLICT (asaas_payment_id) DO NOTHING`,
    [pendente.assinatura_id, `checkout_${checkoutId}`, pendente.valor]
  );

  await avisarPagamentoConfirmado(pendente.assinatura_id, pendente.valor);
  await pool.query('DELETE FROM checkouts_pendentes WHERE id = $1', [pendente.id]);
}

// Manda o e-mail de "pagamento confirmado" e guarda o registro do aviso
// (pra aparecer depois na tela do assinante) — nunca deixa um erro de
// e-mail derrubar o processamento do webhook em si.
async function avisarPagamentoConfirmado(assinaturaId, valor) {
  try {
    const cliente = await pool.query(`
      SELECT c.id, c.nome, c.email FROM clientes c
      JOIN assinaturas a ON a.cliente_id = c.id WHERE a.id = $1
    `, [assinaturaId]);
    const c = cliente.rows[0];
    if (!c) return;
    await enviarPagamentoConfirmado(c.email, c.nome, valor);
    await pool.query(
      `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'pagamento_confirmado', $2)`,
      [c.id, assinaturaId]
    );
  } catch (err) {
    console.error('Falha ao avisar pagamento confirmado por e-mail:', err);
  }
}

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

  if (status === 'CONFIRMED') {
    await avisarPagamentoConfirmado(assinaturaId, payment.value);
  }
}

router.post('/asaas', async (req, res) => {
  // Confirma que a requisição realmente veio do Asaas
  const token = req.headers['asaas-access-token'];
  if (token !== process.env.ASAAS_WEBHOOK_TOKEN) {
    return res.status(401).json({ erro: 'token inválido' });
  }

  const evento = req.body;
  // O ID do Asaas vem como "evt_hash&numero" — o número depois do & muda a
  // cada tentativa de reenvio, então só a parte antes do & identifica o
  // evento de verdade. Usar o ID inteiro fazia reenvios parecerem "novos".
  const eventoId = evento.id?.split('&')[0] || evento.id;
  console.log(`[webhook asaas] evento recebido: ${evento.event} (${eventoId})`);

  try {
    const jaProcessado = await pool.query(
      'SELECT 1 FROM eventos_asaas_processados WHERE id = $1',
      [eventoId]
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

      case 'CHECKOUT_PAID': {
        const pendenteResult = await pool.query(
          'SELECT * FROM checkouts_pendentes WHERE asaas_checkout_id = $1',
          [evento.checkout.id]
        );
        const pendente = pendenteResult.rows[0];
        if (pendente) {
          if (pendente.tipo === 'PRIMEIRO_PAGAMENTO_AVULSO') {
            await resolverCheckoutAvulsoPago(pendente, evento.checkout.id);
          } else {
            await resolverCheckoutRecorrentePago(pendente);
          }
        }
        break;
      }

      case 'SUBSCRIPTION_INACTIVATED':
      case 'SUBSCRIPTION_DELETED':
        await pool.query(
          `UPDATE assinaturas SET status = $1, atualizado_em = NOW() WHERE asaas_subscription_id = $2`,
          [evento.event === 'SUBSCRIPTION_DELETED' ? 'DELETED' : 'INACTIVE', evento.subscription.id]
        );
        break;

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
        await registrarPagamento(evento.payment, 'PENDING');
        break;

      // Cobrança pendente foi removida (ex: assinatura cancelada e a
      // cobrança do próximo mês, ainda não paga, some junto)
      case 'PAYMENT_DELETED':
        if (evento.payment?.id) {
          await pool.query(
            `UPDATE pagamentos SET status = 'DELETED' WHERE asaas_payment_id = $1`,
            [evento.payment.id]
          );
        }
        break;

      default:
        console.log(`[webhook asaas] evento ignorado (sem regra ainda): ${evento.event}`);
    }

    await pool.query('INSERT INTO eventos_asaas_processados (id) VALUES ($1)', [eventoId]);
    res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('Erro ao processar webhook Asaas:', err);
    res.status(200).json({ status: 'recebido, mas com erro interno (ver logs)' });
  }
});

module.exports = router;
