// Cobranças de uma assinatura lidas do Asaas (só leitura no Asaas; grava só no nosso banco).
const { q, one } = require('../db');
const { exigir } = require('./util');
const asaas = require('./asaas');

const SITUACAO_ASAAS = {
  RECEIVED: 'paga', CONFIRMED: 'paga', RECEIVED_IN_CASH: 'paga', DUNNING_RECEIVED: 'paga',
  PENDING: 'prevista', AWAITING_RISK_ANALYSIS: 'prevista',
  OVERDUE: 'atrasada', DUNNING_REQUESTED: 'atrasada',
  REFUNDED: 'estornada', REFUND_REQUESTED: 'estornada', REFUND_IN_PROGRESS: 'estornada',
  CHARGEBACK_REQUESTED: 'estornada', CHARGEBACK_DISPUTE: 'estornada', AWAITING_CHARGEBACK_REVERSAL: 'estornada',
};
// Bandeira e final do cartão, quando a cobrança traz (creditCard.creditCardBrand / creditCardNumber). Nunca o número inteiro.
const cartaoDa = (c) => (c.creditCard && c.creditCard.creditCardNumber
  ? `${String(c.creditCard.creditCardBrand || 'Cartão').toLowerCase().replace(/^./, (x) => x.toUpperCase())} final ${String(c.creditCard.creditCardNumber).slice(-4)}` : null);

// Registra o histórico de cobranças, ajusta o status (ativa / aguardando pagamento) e cria os envios das pagas.
async function puxarCobrancas(assinaturaId) {
  const a = await one('SELECT id, asaas_assinatura_id, asaas_ambiente, provedor FROM assinaturas WHERE id = $1', [assinaturaId]);
  exigir(a, 'Assinatura não encontrada.');
  if (a.provedor === 'mercadopago') return require('./mp-assinaturas').puxarCobrancasMP(a.id);
  exigir(a.asaas_assinatura_id && a.asaas_assinatura_id.startsWith('sub_'), 'Essa assinatura não tem o código do Asaas (sub_…).');
  const cfg = asaas.cfg(a.asaas_ambiente);
  let offset = 0;
  let total = 0;
  for (;;) {
    const r = await asaas.get('/payments', { subscription: a.asaas_assinatura_id, limit: 100, offset }, cfg);
    for (const c of r.data) {
      if (c.deleted) continue;
      const cheio = Number(c.originalValue ?? c.value);
      const pago = Number(c.value);
      const situacao = SITUACAO_ASAAS[c.status] || 'prevista';
      await q(`INSERT INTO cobrancas (assinatura_id, asaas_cobranca_id, vencimento, pago_em, valor_cheio, desconto, valor_pago, situacao, asaas_status, link_fatura, forma_pagamento, cartao)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
               ON CONFLICT (asaas_cobranca_id) DO UPDATE SET vencimento=EXCLUDED.vencimento, pago_em=EXCLUDED.pago_em, valor_cheio=EXCLUDED.valor_cheio,
                 desconto=EXCLUDED.desconto, valor_pago=EXCLUDED.valor_pago, situacao=EXCLUDED.situacao, asaas_status=EXCLUDED.asaas_status,
                 link_fatura=EXCLUDED.link_fatura, forma_pagamento=EXCLUDED.forma_pagamento, cartao=coalesce(EXCLUDED.cartao, cobrancas.cartao), atualizado_em=now()`,
      [a.id, c.id, c.dueDate || null, situacao === 'paga' ? (c.clientPaymentDate || c.paymentDate || null) : null, cheio,
        Math.max(0, Math.round((cheio - pago) * 100) / 100), situacao === 'paga' ? pago : null, situacao, c.status, c.invoiceUrl || null, c.billingType || null, cartaoDa(c)]);
      total += 1;
    }
    if (!r.hasMore) break;
    offset += r.data.length;
  }
  const envios = await finalizar(a.id);
  return { total, ambiente: cfg.ambiente, envios };
}

// Depois de ler as cobranças (Asaas ou Mercado Pago): ajusta o status e cria os envios das pagas.
async function finalizar(assinaturaId) {
  // Cobrança atrasada ou recusada sem nenhuma paga depois dela: assinatura fica "Aguardando pagamento".
  // Quando é paga, volta para "Ativa". Muda só o nosso banco; cancelada não é tocada.
  await q(`UPDATE assinaturas a SET status = CASE WHEN EXISTS (
        SELECT 1 FROM cobrancas c WHERE c.assinatura_id = a.id AND c.situacao IN ('atrasada', 'recusada')
          AND NOT EXISTS (SELECT 1 FROM cobrancas p WHERE p.assinatura_id = a.id AND p.situacao = 'paga' AND p.vencimento >= c.vencimento)
      ) THEN 'aguardando_pagamento' ELSE 'ativa' END, atualizado_em = now()
    WHERE a.id = $1 AND a.status IN ('ativa', 'aguardando_pagamento')`, [assinaturaId]);
  // Mensalidade prevista (próximos 30 dias) ou paga sem envio: cria o envio; pagamento confirmado: conta o mês.
  const r = await require('./envios').criarEnvios(assinaturaId);
  if (r.confirmados || r.criados) require('./gatilhos-email').dispararEmails();
  return r.criados;
}

module.exports = { puxarCobrancas, finalizar, SITUACAO_ASAAS, cartaoDa };
