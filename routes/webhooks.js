const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { buscarAssinaturaMaisRecenteDoCliente } = require('../services/asaas');
const { enviarPagamentoConfirmado, enviarEntregue } = require('../services/email');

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
  console.log('[checkout pago] assinatura criada pelo Asaas:', JSON.stringify(assinaturaAsaas));

  await pool.query(
    `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, proxima_cobranca, cupom_id, disco_cor_id, elastico_cor_id)
     VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW(), $3, $4, $5, $6)
     ON CONFLICT (asaas_subscription_id) DO NOTHING`,
    [pendente.cliente_id, assinaturaAsaas.id, assinaturaAsaas.nextDueDate || null, pendente.cupom_id, pendente.disco_cor_id, pendente.elastico_cor_id]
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
    const enviado = await enviarPagamentoConfirmado(c.email, c.nome, valor);
    if (enviado) {
      await pool.query(
        `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'pagamento_confirmado', $2)`,
        [c.id, assinaturaId]
      );
    }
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

      // Vencimento ou valor de uma cobrança pendente foi alterado (ex: a
      // gente atualiza o vencimento pra hoje no "Reenviar cobrança")
      case 'PAYMENT_UPDATED':
        if (evento.payment?.id) {
          await pool.query(
            `UPDATE pagamentos SET vencimento = $1, valor = $2 WHERE asaas_payment_id = $3`,
            [evento.payment.dueDate || null, evento.payment.value || null, evento.payment.id]
          );
        }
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

// --- Webhook do Melhor Envio (atualizações de status da etiqueta) ---
//
// Confirma a autenticidade comparando a assinatura HMAC-SHA256 enviada no
// cabeçalho x-me-signature com o hash calculado aqui usando o mesmo
// Client Secret do aplicativo. Sem isso, qualquer um poderia mandar um
// falso "order.delivered" pro nosso endpoint.
function assinaturaValida(req) {
  const assinaturaRecebida = req.headers['x-me-signature'];
  const secret = process.env.MELHOR_ENVIOS_CLIENT_SECRET;
  if (!assinaturaRecebida || !secret || !req.rawBody) return false;
  const hashCalculado = crypto.createHmac('sha256', secret).update(req.rawBody).digest('base64');
  try {
    return crypto.timingSafeEqual(Buffer.from(assinaturaRecebida), Buffer.from(hashCalculado));
  } catch {
    return false; // tamanhos diferentes já indicam que não bate
  }
}

// O Melhor Envio parece testar a URL com um GET antes de aceitar o
// cadastro do webhook — sem isso, dá 404 na hora de salvar. Os eventos de
// verdade chegam por POST, ali embaixo.
router.get('/melhor-envio', (req, res) => {
  res.status(200).send('ok');
});

router.post('/melhor-envio', async (req, res) => {
  if (!assinaturaValida(req)) {
    return res.status(401).json({ erro: 'assinatura inválida' });
  }

  const { event, data } = req.body;
  const etiquetaId = data?.id;
  if (!etiquetaId) return res.status(200).json({ status: 'ok' });

  try {
    // Sempre que vier um tracking novo (pode demorar até 1 dia útil pra
    // aparecer, segundo a doc), já atualiza — mesmo fora do evento "posted"
    if (data.tracking) {
      await pool.query(
        `UPDATE boxes_recebidas SET codigo_rastreio = $1 WHERE melhor_envios_etiqueta_id = $2`,
        [data.tracking, etiquetaId]
      );
    }

    if (event === 'order.delivered') {
      const box = await pool.query(`
        UPDATE boxes_recebidas SET status_envio = 'entregue', entregue_em = NOW()
        WHERE melhor_envios_etiqueta_id = $1
        RETURNING id, cliente_id
      `, [etiquetaId]);

      if (box.rows[0]) {
        const cliente = await pool.query('SELECT nome, email FROM clientes WHERE id = $1', [box.rows[0].cliente_id]);
        if (cliente.rows[0]) {
          try {
            const enviado = await enviarEntregue(cliente.rows[0].email, cliente.rows[0].nome);
            if (enviado) {
              await pool.query(
                `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'entregue', $2)`,
                [box.rows[0].cliente_id, box.rows[0].id]
              );
            }
          } catch (erroEmail) {
            console.error('Box marcada como entregue, mas falhou ao avisar por e-mail:', erroEmail);
          }
        }
      }
    }

    res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('Erro ao processar webhook Melhor Envio:', err);
    res.status(200).json({ status: 'recebido, mas com erro interno (ver logs)' });
  }
});

module.exports = router;
