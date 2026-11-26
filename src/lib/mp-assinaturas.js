// Assinaturas cobradas pelo Mercado Pago (preapproval sem plano, cartão digitado na página do MP).
// - Carrinho: cria a assinatura "pendente" no MP e manda a família para o init_point.
// - Faturas (authorized_payments) viram linhas em cobrancas; a primeira paga transforma o lead em assinatura.
// - Avisos do webhook só dizem "vá conferir": tudo é lido de novo na API do MP.
const { q, one, many } = require('../db');
const mp = require('./mercadopago');
const { finalizar } = require('./cobrancas');
const { concluirExt } = require('./conversao');
const { hojeISO } = require('./util');

const dia = (v) => (v ? String(v).slice(0, 10) : null);

// Situação da fatura do MP no nosso vocabulário. null = não guardar (fatura cancelada).
function situacaoFatura(ap) {
  const ps = ap.payment?.status;
  if (ps === 'approved' || ps === 'authorized') return 'paga';
  if (ps === 'refunded' || ps === 'charged_back') return 'estornada';
  if (ps === 'rejected' || ps === 'canceled') return 'recusada';
  if (ap.status === 'canceled') return null;
  return 'prevista';
}

async function faturas(preapprovalId, c) {
  // Sem "limit": o MP recusa valores acima do máximo dele. Pagina pelo tamanho que ele devolve.
  const todas = [];
  try {
    for (let pagina = 0; pagina < 40; pagina++) {
      const r = await mp.get('/authorized_payments/search', { preapproval_id: preapprovalId, offset: todas.length || undefined }, c);
      const lista = r?.results || [];
      todas.push(...lista);
      if (!lista.length || todas.length >= (r?.paging?.total ?? 0)) break;
    }
  } catch (err) {
    // Se a busca de faturas falhar, ainda dá para achar o pagamento pela referência.
    console.error('mp: faturas da assinatura', preapprovalId, err.message);
  }
  return todas;
}

// Pagamentos aprovados com a nossa referência (checkout-N). O MP às vezes registra a 1ª cobrança da assinatura
// como pagamento comum antes (ou em vez) de aparecer como fatura; por isso olhamos os dois lugares.
async function pagamentosDaReferencia(ref, c) {
  const r = await mp.get('/v1/payments/search', { external_reference: ref, sort: 'date_created', criteria: 'asc' }, c);
  return r?.results || [];
}
// Motivos de recusa do MP em português (os que não estão aqui aparecem como o MP manda).
const MOTIVO_RECUSA = {
  cc_rejected_insufficient_amount: 'saldo insuficiente', cc_rejected_bad_filled_security_code: 'código de segurança errado',
  cc_rejected_bad_filled_date: 'validade errada', cc_rejected_bad_filled_other: 'dados do cartão errados',
  cc_rejected_bad_filled_card_number: 'número do cartão errado', cc_rejected_call_for_authorize: 'precisa autorizar com o banco',
  cc_rejected_card_disabled: 'cartão bloqueado', cc_rejected_duplicated_payment: 'pagamento duplicado',
  cc_rejected_high_risk: 'recusado por segurança', cc_rejected_max_attempts: 'tentativas demais', cc_rejected_other_reason: 'recusado pelo banco',
};
const SIT_PAGAMENTO = { approved: 'paga', authorized: 'paga', refunded: 'estornada', charged_back: 'estornada', rejected: 'recusada', cancelled: null, pending: 'prevista', in_process: 'prevista' };

// Lê as faturas da assinatura no MP e grava no nosso banco; depois ajusta status e cria envios.
async function puxarCobrancasMP(assinaturaId) {
  const a = await one('SELECT id, mp_assinatura_id, asaas_ambiente FROM assinaturas WHERE id = $1', [assinaturaId]);
  if (!a?.mp_assinatura_id) throw new Error('Essa assinatura não tem o código do Mercado Pago.');
  const c = mp.cfg(a.asaas_ambiente);
  // Cancelada direto no Mercado Pago (pela família, por exemplo): cancela aqui e avisa por e-mail.
  try {
    const sub = await mp.get(`/preapproval/${encodeURIComponent(a.mp_assinatura_id)}`, null, c);
    if (sub?.status === 'cancelled') await require('./cancelamento').canceladaNoProvedor(a.id, 'Mercado Pago');
  } catch (err) { console.error('mp: status da assinatura', a.id, err.message); }
  let total = 0;
  const vistos = new Set();
  for (const ap of await faturas(a.mp_assinatura_id, c)) {
    const situacao = situacaoFatura(ap);
    if (!situacao) continue;
    const valor = Number(ap.transaction_amount);
    if (ap.payment?.id) {
      vistos.add(String(ap.payment.id));
      // Se esse pagamento já entrou como pagamento comum, a linha passa a ser a da fatura.
      await q(`UPDATE cobrancas SET mp_cobranca_id = $1 WHERE mp_pagamento_id = $2 AND mp_cobranca_id LIKE 'pay-%'`, [String(ap.id), String(ap.payment.id)]);
    }
    // retry_attempt: quantas vezes o MP já tentou cobrar de novo; status 'recycling' = ele ainda vai tentar.
    await q(`INSERT INTO cobrancas (assinatura_id, mp_cobranca_id, mp_pagamento_id, vencimento, pago_em, valor_cheio, desconto, valor_pago, situacao, motivo, forma_pagamento,
               tentativas, ultima_tentativa_em, mp_status)
             VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$9,'CREDIT_CARD',$10,$11,$12)
             ON CONFLICT (mp_cobranca_id) DO UPDATE SET mp_pagamento_id=EXCLUDED.mp_pagamento_id, vencimento=EXCLUDED.vencimento, pago_em=EXCLUDED.pago_em,
               valor_cheio=EXCLUDED.valor_cheio, valor_pago=EXCLUDED.valor_pago, situacao=EXCLUDED.situacao, motivo=EXCLUDED.motivo,
               tentativas=EXCLUDED.tentativas, ultima_tentativa_em=EXCLUDED.ultima_tentativa_em, mp_status=EXCLUDED.mp_status, atualizado_em=now()`,
    [a.id, String(ap.id), ap.payment?.id ? String(ap.payment.id) : null, dia(ap.debit_date), situacao === 'paga' ? dia(ap.debit_date || ap.last_modified) : null,
      valor, situacao === 'paga' ? valor : null, situacao,
      situacao === 'recusada' ? (MOTIVO_RECUSA[ap.payment?.status_detail] || ap.payment?.status_detail || null) : null,
      Number.isInteger(ap.retry_attempt) ? ap.retry_attempt : null, ap.payment?.id ? (ap.last_modified || null) : null, ap.status || null]);
    total += 1;
  }
  // Pagamentos com a referência do checkout que ainda não apareceram como fatura.
  const ck = await one('SELECT id, mp_referencia FROM checkouts WHERE mp_assinatura_id = $1 ORDER BY id DESC LIMIT 1', [a.mp_assinatura_id]);
  if (ck) {
    for (const p of await pagamentosDaReferencia(ck.mp_referencia || `checkout-${ck.id}`, c)) {
      const situacao = SIT_PAGAMENTO[p.status];
      if (!situacao || vistos.has(String(p.id))) continue;
      const existe = await one('SELECT 1 FROM cobrancas WHERE mp_pagamento_id = $1', [String(p.id)]);
      const valor = Number(p.transaction_amount);
      const pago = situacao === 'paga' ? dia(p.date_approved || p.date_created) : null;
      if (existe) {
        await q(`UPDATE cobrancas SET situacao = $2, pago_em = $3, valor_pago = $4, atualizado_em = now() WHERE mp_pagamento_id = $1`,
          [String(p.id), situacao, pago, situacao === 'paga' ? valor : null]);
      } else {
        await q(`INSERT INTO cobrancas (assinatura_id, mp_cobranca_id, mp_pagamento_id, vencimento, pago_em, valor_cheio, desconto, valor_pago, situacao, motivo, forma_pagamento)
                 VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$9,'CREDIT_CARD') ON CONFLICT (mp_cobranca_id) DO NOTHING`,
        [a.id, `pay-${p.id}`, String(p.id), dia(p.date_created), pago, valor, situacao === 'paga' ? valor : null, situacao,
          situacao === 'recusada' ? (p.status_detail || null) : null]);
      }
      total += 1;
    }
  }
  const envios = await finalizar(a.id);
  return { total, ambiente: c.ambiente, envios, provedor: 'mercadopago' };
}

// Primeira mensalidade com desconto só no 1º mês: as próximas passam a ter o valor cheio.
async function ajustarValorSeguinte(ck, sub, c) {
  if (Number(ck.valor_seguintes) === Number(ck.valor_primeira)) return;
  if (Number(sub.auto_recurring?.transaction_amount) === Number(ck.valor_seguintes)) return;
  await mp.put(`/preapproval/${encodeURIComponent(sub.id)}`, { auto_recurring: { transaction_amount: Number(ck.valor_seguintes) } }, c);
}

// Confere no MP se o checkout já foi pago. Se foi, cria (ou reativa) a assinatura aqui.
async function concluirCheckoutMP(ck) {
  if (ck.assinatura_id || !ck.mp_assinatura_id) return null;
  const c = mp.cfg(ck.ambiente);
  const sub = await mp.get(`/preapproval/${encodeURIComponent(ck.mp_assinatura_id)}`, null, c);
  const fatura = (await faturas(sub.id, c)).find((ap) => situacaoFatura(ap) === 'paga');
  const pagamentos = fatura ? [] : await pagamentosDaReferencia(ck.mp_referencia || `checkout-${ck.id}`, c);
  const pagamento = pagamentos.find((p) => SIT_PAGAMENTO[p.status] === 'paga');
  if (!fatura && !pagamento) {
    // Cartão recusado: marca no checkout para aparecer em Leads › Parou em.
    const recusado = [...pagamentos].reverse().find((p) => p.status === 'rejected');
    if (recusado) {
      await q(`UPDATE checkouts SET recusado_em = coalesce(recusado_em, $2), recusa_motivo = $3 WHERE id = $1`,
        [ck.id, recusado.date_created || new Date().toISOString(), MOTIVO_RECUSA[recusado.status_detail] || recusado.status_detail || null]);
    }
    return null;
  }
  const pagoEm = fatura ? dia(fatura.debit_date) : dia(pagamento.date_approved || pagamento.date_created);
  // Link de mensalidade pendente: a assinatura antiga do MP (a que recusou) é cancelada depois que a nova pagar.
  const antiga = ck.reativa_assinatura_id ? (await one('SELECT mp_assinatura_id, provedor FROM assinaturas WHERE id = $1', [ck.reativa_assinatura_id])) : null;
  const a = await concluirExt(ck, {
    provedor: 'mercadopago', ambiente: ck.ambiente, assinaturaExterna: sub.id,
    clienteExterno: sub.payer_id ? String(sub.payer_id) : null, pagoEm: pagoEm || hojeISO(),
  });
  try {
    await ajustarValorSeguinte(ck, sub, c);
  } catch (err) {
    await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $1) WHERE id = $2`,
      [`Atenção: não foi possível ajustar no Mercado Pago o valor das próximas mensalidades para R$ ${Number(ck.valor_seguintes).toFixed(2)} (${err.message}).`, a.id]);
  }
  if (antiga?.provedor === 'mercadopago' && antiga.mp_assinatura_id && antiga.mp_assinatura_id !== sub.id) {
    try {
      await mp.put(`/preapproval/${encodeURIComponent(antiga.mp_assinatura_id)}`, { status: 'cancelled' }, c);
    } catch (err) {
      await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $1) WHERE id = $2`,
        [`Atenção: não foi possível cancelar no Mercado Pago a assinatura antiga ${antiga.mp_assinatura_id} (${err.message}). Cancele lá para não cobrar duas vezes.`, a.id]);
    }
  }
  await puxarCobrancasMP(a.id);
  return a;
}

// Descobre de qual assinatura do MP é o aviso.
async function preapprovalDoEvento(ev, c) {
  if (ev.tipo === 'subscription_preapproval') return ev.recurso_id;
  if (ev.tipo === 'subscription_authorized_payment') {
    const ap = await mp.get(`/authorized_payments/${encodeURIComponent(ev.recurso_id)}`, null, c);
    return ap?.preapproval_id || null;
  }
  return null;
}

async function processarEventoMP(ev) {
  const c = mp.cfg(ev.ambiente);
  // Aviso de pagamento comum: acha o checkout pela referência (checkout-N).
  if (ev.tipo === 'payment' && ev.recurso_id) {
    const p = await mp.get(`/v1/payments/${encodeURIComponent(ev.recurso_id)}`, null, c);
    const m = /^checkout-(\d+)(?:-|$)/.exec(String(p?.external_reference || ''));
    if (!m) return 'pagamento de fora do sistema';
    const ck = await one('SELECT * FROM checkouts WHERE id = $1', [Number(m[1])]);
    if (!ck?.mp_assinatura_id) return 'checkout sem assinatura do MP';
    if (ck.assinatura_id) { await puxarCobrancasMP(ck.assinatura_id); return 'ok'; }
    return (await concluirCheckoutMP(ck)) ? 'convertido' : 'ainda sem pagamento';
  }
  const pre = await preapprovalDoEvento(ev, c);
  if (!pre) return 'ignorado';
  const a = await one('SELECT id FROM assinaturas WHERE mp_assinatura_id = $1', [pre]);
  if (a) { await puxarCobrancasMP(a.id); return 'ok'; }
  const ck = await one('SELECT * FROM checkouts WHERE mp_assinatura_id = $1', [pre]);
  if (!ck) return 'assinatura de fora do sistema';
  return (await concluirCheckoutMP(ck)) ? 'convertido' : 'ainda sem pagamento';
}

let rodando = false;
async function processarPendentesMP() {
  if (rodando) return;
  rodando = true;
  try {
    const pendentes = await many('SELECT * FROM eventos_mp WHERE processado_em IS NULL AND tentativas < 5 ORDER BY recebido_em LIMIT 50');
    for (const ev of pendentes) {
      try {
        const r = await processarEventoMP(ev);
        await q('UPDATE eventos_mp SET processado_em = now(), erro = NULL, resultado = $2 WHERE id = $1', [ev.id, r]);
      } catch (err) {
        console.error('webhook mp:', ev.id, err.message);
        await q('UPDATE eventos_mp SET erro = $2, tentativas = tentativas + 1 WHERE id = $1', [ev.id, String(err.message).slice(0, 500)]);
      }
    }
  } finally {
    rodando = false;
  }
}

// Para quando o aviso não chega: checkouts das últimas 48h e, uma vez por hora, as assinaturas ativas do MP.
async function verificarMP() {
  const abertos = await many(`SELECT * FROM checkouts WHERE provedor = 'mercadopago' AND assinatura_id IS NULL AND mp_assinatura_id IS NOT NULL
    AND criado_em > now() - interval '48 hours' ORDER BY id`);
  let convertidos = 0;
  for (const ck of abertos) {
    try { if (await concluirCheckoutMP(ck)) convertidos += 1; } catch (err) { console.error('verificar checkout mp', ck.id, err.message); }
  }
  if (abertos.length) console.log(`mp: ${abertos.length} checkout(s) aberto(s) conferido(s), ${convertidos} pago(s) agora`);
}
async function sincronizarAtivasMP() {
  const lista = await many(`SELECT id FROM assinaturas WHERE provedor = 'mercadopago' AND status IN ('ativa', 'aguardando_pagamento') AND mp_assinatura_id IS NOT NULL`);
  for (const a of lista) {
    try { await puxarCobrancasMP(a.id); } catch (err) { console.error('sincronizar mp', a.id, err.message); }
  }
}

module.exports = { puxarCobrancasMP, concluirCheckoutMP, processarPendentesMP, verificarMP, sincronizarAtivasMP, situacaoFatura };
