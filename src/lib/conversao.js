// Processa os avisos do webhook do Asaas.
// - Cobrança de assinatura que já existe aqui: atualiza a tabela de pagamentos (e o status da assinatura).
// - Primeiro pagamento vindo do carrinho (checkout): transforma o lead em assinante + assinatura.
// O envio na fila de produção entra na etapa da fila.
const { q, one, many, tx } = require('../db');
const asaas = require('./asaas');
const { puxarCobrancas } = require('./cobrancas');

const PAGO = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'];
const PAGO_STATUS = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'];

async function regraComissao(db, cupomId) {
  if (!cupomId) return null;
  const p = await db.one(`SELECT p.tipo FROM cupons c JOIN parceiros p ON p.id = c.parceiro_id WHERE c.id = $1`, [cupomId]);
  if (!p) return null;
  const cfg = await db.one('SELECT valor FROM configuracoes WHERE chave = $1', [`comissao_${p.tipo}`]);
  return cfg ? { tipo: p.tipo, ...cfg.valor } : null;
}

// Dados do provedor (Asaas ou Mercado Pago) para criar ou reativar a assinatura aqui.
// ext = { provedor, ambiente, assinaturaExterna, clienteExterno, pagoEm (AAAA-MM-DD) }
const extAsaas = (sub, pagamento, ambiente) => ({
  provedor: 'asaas', ambiente, assinaturaExterna: sub.id, clienteExterno: sub.customer || pagamento.customer || null,
  pagoEm: pagamento.clientPaymentDate || pagamento.paymentDate || new Date().toISOString().slice(0, 10),
});

// Cria assinante + assinatura a partir do lead do checkout. Idempotente: se já converteu, devolve a assinatura.
async function converter(ck, ext) {
  return tx(async (db) => {
    const atual = await db.one('SELECT * FROM checkouts WHERE id = $1 FOR UPDATE', [ck.id]);
    if (atual.assinatura_id) return db.one('SELECT * FROM assinaturas WHERE id = $1', [atual.assinatura_id]);
    const l = await db.one('SELECT * FROM leads WHERE id = $1 FOR UPDATE', [ck.lead_id]);
    let s = await db.one('SELECT * FROM assinantes WHERE cpf = $1', [l.cpf]);
    if (!s) {
      s = await db.one('INSERT INTO assinantes (nome, cpf, email, whatsapp, asaas_cliente_id) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [l.nome, l.cpf, l.email, l.whatsapp, ext.provedor === 'asaas' ? ext.clienteExterno : null]);
    }
    const e = l.endereco || {};
    const asaasId = ext.provedor === 'asaas' ? ext.assinaturaExterna : null;
    const mpId = ext.provedor === 'mercadopago' ? ext.assinaturaExterna : null;
    const a = await db.one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, asaas_ambiente,
        cep, rua, numero, complemento, bairro, cidade, uf, cor_diario_id, cupom_id, promocao_id, regra_comissao, origem, provedor, mp_assinatura_id)
      VALUES ($1,'ativa',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [s.id, Number(String(ext.pagoEm).slice(8, 10)), ck.valor_seguintes, asaasId, ext.ambiente,
      e.cep, e.rua, e.numero, e.complemento, e.bairro, e.cidade, e.uf, l.cor_diario_id, ck.cupom_id, ck.promocao_id,
      await regraComissao(db, ck.cupom_id), ck.link_id ? 'link' : 'carrinho', ext.provedor, mpId]);
    await db.q(`INSERT INTO membros (assinatura_id, nome, nascimento, genero, tipo, ordem)
      SELECT $1, nome, nascimento, genero, tipo, ordem FROM membros WHERE lead_id = $2 ORDER BY ordem, id`, [a.id, l.id]);
    await db.q('UPDATE leads SET convertido_em = now(), assinatura_id = $1, atualizado_em = now() WHERE id = $2', [a.id, l.id]);
    await db.q('UPDATE checkouts SET pago_em = now(), assinatura_id = $1 WHERE id = $2', [a.id, ck.id]);
    if (ck.link_id) await db.q('UPDATE links_pagamento SET pago_em = now() WHERE id = $1', [ck.link_id]);
    return a;
  });
}

// Reativação: a mesma assinatura volta a ficar ativa com a nova assinatura do Asaas.
// A jornada e o ciclo do diário continuam de onde pararam (proxima_box_numero e meses_pagos não mudam).
async function reativar(ck, ext) {
  return tx(async (db) => {
    const atual = await db.one('SELECT * FROM checkouts WHERE id = $1 FOR UPDATE', [ck.id]);
    if (atual.assinatura_id) return db.one('SELECT * FROM assinaturas WHERE id = $1', [atual.assinatura_id]);
    const link = ck.link_id ? await db.one('SELECT * FROM links_pagamento WHERE id = $1', [ck.link_id]) : null;
    const pagoEm = ext.pagoEm;
    const manter = !!link?.valor_fixo;
    const a = await db.one(`UPDATE assinaturas SET status = 'ativa', cancelada_em = NULL, motivo_cancelamento = NULL,
        asaas_assinatura_id = CASE WHEN $11 = 'asaas' THEN $2 ELSE asaas_assinatura_id END,
        mp_assinatura_id = CASE WHEN $11 = 'mercadopago' THEN $2 ELSE mp_assinatura_id END, provedor = $11,
        asaas_ambiente = $3, dia_pagamento = $4, valor_mensal = $5,
        cupom_id = CASE WHEN $6 THEN cupom_id ELSE $7 END,
        promocao_id = CASE WHEN $6 THEN promocao_id ELSE $8 END,
        regra_comissao = CASE WHEN $6 THEN regra_comissao ELSE $9::jsonb END,
        observacoes = concat_ws(E'\n', observacoes, $10::text), atualizado_em = now()
      WHERE id = $1 RETURNING *`,
    [ck.reativa_assinatura_id, ext.assinaturaExterna, ext.ambiente, Number(String(pagoEm).slice(8, 10)), ck.valor_seguintes,
      manter, ck.cupom_id, ck.promocao_id, await regraComissao(db, ck.cupom_id),
      link?.tipo === 'pendente'
        ? `Mensalidade pendente paga em ${String(pagoEm).split('-').reverse().join('/')} pelo link de pagamento, com outro cartão${ext.provedor === 'mercadopago' ? ' (nova assinatura no Mercado Pago)' : ''}.`
        : `Reativada em ${String(pagoEm).split('-').reverse().join('/')} pelo link de reativação${manter ? ' (valor anterior mantido)' : ''}${ext.provedor === 'mercadopago' ? ', no Mercado Pago' : ''}.`, ext.provedor]);
    if (ext.provedor === 'asaas' && ext.clienteExterno) await db.q('UPDATE assinantes SET asaas_cliente_id = $1, atualizado_em = now() WHERE id = $2', [ext.clienteExterno, a.assinante_id]);
    await db.q('UPDATE checkouts SET pago_em = now(), assinatura_id = $1 WHERE id = $2', [a.id, ck.id]);
    if (ck.link_id) await db.q('UPDATE links_pagamento SET pago_em = now() WHERE id = $1', [ck.link_id]);
    return a;
  }).then(async (a) => {
    // Link pendente pago no Asaas: a assinatura antiga e as cobranças em aberto dela são encerradas (a família não paga duas vezes).
    const link = ck.link_id ? await one('SELECT * FROM links_pagamento WHERE id = $1', [ck.link_id]) : null;
    if (link?.tipo === 'pendente' && ext.provedor === 'asaas' && link.asaas_assinatura_anterior && link.asaas_assinatura_anterior !== ext.assinaturaExterna) {
      // O envio previsto dessa mensalidade solta a cobrança antiga e passa para o pagamento novo (sem criar outro envio).
      if (link.cobranca_id) {
        await q('UPDATE envios SET cobranca_id = NULL, atualizado_em = now() WHERE cobranca_id = $1 AND pago_confirmado_em IS NULL', [link.cobranca_id]);
        // A cobrança antiga não gera outro envio nem aparece como vencida enquanto é encerrada no Asaas.
        await q(`UPDATE cobrancas SET historica = true, asaas_assinatura_origem = $2, atualizado_em = now() WHERE id = $1 AND situacao <> 'paga'`, [link.cobranca_id, link.asaas_assinatura_anterior]);
      }
      try { await encerrarAssinaturaAsaas(a.id, link.asaas_assinatura_anterior, ext.ambiente); } catch (err) {
        console.error('encerrar assinatura antiga do Asaas:', err.message);
        await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $2::text), atualizado_em = now() WHERE id = $1`,
          [a.id, `ATENÇÃO: não consegui encerrar a assinatura anterior no Asaas (${link.asaas_assinatura_anterior}). Inative-a e apague as cobranças em aberto dela no Asaas.`]);
      }
    }
    return a;
  });
}

// Encerra uma assinatura antiga no Asaas: apaga as cobranças em aberto e inativa a assinatura.
// Aqui no sistema, as cobranças em aberto dela saem (o envio previsto fica e passa para o novo pagamento).
async function encerrarAssinaturaAsaas(assinaturaId, subAntiga, ambiente) {
  const c = asaas.cfg(ambiente);
  const abertas = [];
  for (const status of ['PENDING', 'OVERDUE']) {
    const r = await asaas.get('/payments', { subscription: subAntiga, status, limit: 100 }, c);
    for (const p of r.data || []) abertas.push(p.id);
  }
  for (const id of abertas) await asaas.del(`/payments/${id}`, c);
  await asaas.put(`/subscriptions/${subAntiga}`, { status: 'INACTIVE' }, c);
  if (abertas.length) await q(`DELETE FROM cobrancas WHERE assinatura_id = $1 AND asaas_cobranca_id = ANY($2) AND situacao <> 'paga'`, [assinaturaId, abertas]);
  await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $2::text), atualizado_em = now() WHERE id = $1`,
    [assinaturaId, `Assinatura anterior no Asaas (${subAntiga}) encerrada depois do pagamento pelo link: ${abertas.length} cobrança(s) em aberto removida(s).`]);
}

// ext: dados do provedor (extAsaas ou o equivalente do Mercado Pago).
const concluirExt = (ck, ext) => (ck.reativa_assinatura_id ? reativar(ck, ext) : converter(ck, ext));
const concluir = (ck, sub, pagamento, ambiente) => concluirExt(ck, extAsaas(sub, pagamento, ambiente));

// Primeira mensalidade com desconto só no 1º mês: as próximas passam a ter o valor cheio combinado.
async function ajustarValorSeguinte(ck, sub, c) {
  if (Number(ck.valor_seguintes) === Number(ck.valor_primeira)) return;
  if (Number(sub.value) === Number(ck.valor_seguintes)) return;
  await asaas.put(`/subscriptions/${sub.id}`, { value: Number(ck.valor_seguintes), updatePendingPayments: true }, c);
}

async function processarEvento(evento) {
  const b = evento.payload || {};
  const ambiente = evento.ambiente;
  const pagamento = b.payment;
  // Assinatura inativada ou excluída direto no Asaas: cancela aqui também e avisa a família.
  if (['SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED'].includes(b.event) && b.subscription?.id) {
    const x = await one('SELECT id FROM assinaturas WHERE asaas_assinatura_id = $1', [b.subscription.id]);
    if (!x) return 'assinatura de fora do sistema';
    return (await require('./cancelamento').canceladaNoProvedor(x.id, 'Asaas')) ? 'cancelada' : 'já cancelada';
  }
  if (!pagamento || !pagamento.subscription) return 'ignorado';
  const c = asaas.cfg(ambiente);

  let a = await one('SELECT * FROM assinaturas WHERE asaas_assinatura_id = $1', [pagamento.subscription]);
  if (!a && PAGO.includes(b.event)) {
    const sub = await asaas.get(`/subscriptions/${pagamento.subscription}`, null, c);
    let ck = sub.checkoutSession
      ? await one('SELECT * FROM checkouts WHERE asaas_checkout_id = $1 AND ambiente = $2', [sub.checkoutSession, ambiente])
      : null;
    // Assinatura criada direto (carrinho de teste pela fatura).
    if (!ck) ck = await one('SELECT * FROM checkouts WHERE asaas_assinatura_id = $1 AND ambiente = $2', [sub.id, ambiente]);
    if (!ck) return 'assinatura de fora do sistema';
    a = await concluir(ck, sub, pagamento, ambiente);
    try {
      await ajustarValorSeguinte(ck, sub, c);
    } catch (err) {
      await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $1) WHERE id = $2`,
        [`Atenção: não foi possível ajustar no Asaas o valor das próximas mensalidades para R$ ${Number(ck.valor_seguintes).toFixed(2)} (${err.message}).`, a.id]);
      throw err;
    }
  }
  if (!a) return 'assinatura de fora do sistema';
  await puxarCobrancas(a.id);
  return 'ok';
}

// Confere direto no Asaas se um checkout foi pago (para quando o aviso do webhook não chega).
// Acha o cliente pelo CPF, a assinatura criada por esse checkout (checkoutSession) e a cobrança paga.
async function verificarCheckout(ck) {
  if (ck.assinatura_id || (!ck.asaas_checkout_id && !ck.asaas_assinatura_id)) return null;
  const c = asaas.cfg(ck.ambiente);
  if (ck.asaas_assinatura_id) {
    const sub = await asaas.get(`/subscriptions/${ck.asaas_assinatura_id}`, null, c);
    const pagamentos = (await asaas.get('/payments', { subscription: sub.id, limit: 20 }, c)).data || [];
    const pago = pagamentos.find((p) => PAGO_STATUS.includes(p.status));
    if (!pago) return null;
    const a = await concluir(ck, sub, pago, ck.ambiente);
    await puxarCobrancas(a.id);
    return a;
  }
  const l = ck.lead_id
    ? await one('SELECT cpf FROM leads WHERE id = $1', [ck.lead_id])
    : await one('SELECT s.cpf FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.id = $1', [ck.reativa_assinatura_id]);
  if (!l) return null;
  const clientes = (await asaas.get('/customers', { cpfCnpj: l.cpf, limit: 10 }, c)).data || [];
  for (const cli of clientes) {
    const subs = (await asaas.get('/subscriptions', { customer: cli.id, limit: 20 }, c)).data || [];
    const sub = subs.find((x) => x.checkoutSession === ck.asaas_checkout_id && !x.deleted);
    if (!sub) continue;
    const pagamentos = (await asaas.get('/payments', { subscription: sub.id, limit: 20 }, c)).data || [];
    const pago = pagamentos.find((p) => PAGO_STATUS.includes(p.status));
    if (!pago) return null;
    const a = await concluir(ck, sub, pago, ck.ambiente);
    try { await ajustarValorSeguinte(ck, sub, c); } catch (err) {
      await q(`UPDATE assinaturas SET observacoes = concat_ws(E'\\n', observacoes, $1) WHERE id = $2`,
        [`Atenção: não foi possível ajustar no Asaas o valor das próximas mensalidades para R$ ${Number(ck.valor_seguintes).toFixed(2)} (${err.message}).`, a.id]);
    }
    await puxarCobrancas(a.id);
    return a;
  }
  return null;
}

// Checkouts das últimas 48h ainda sem assinatura: confere um por um.
async function verificarCheckoutsAbertos() {
  const abertos = await many(`SELECT * FROM checkouts WHERE provedor = 'asaas' AND assinatura_id IS NULL AND (asaas_checkout_id IS NOT NULL OR asaas_assinatura_id IS NOT NULL)
    AND criado_em > now() - interval '48 hours' ORDER BY id`);
  for (const ck of abertos) {
    try { await verificarCheckout(ck); } catch (err) { console.error('verificar checkout', ck.id, err.message); }
  }
}

// Processa os avisos guardados que ainda não foram tratados, em ordem de chegada.
let rodando = false;
async function processarPendentes() {
  if (rodando) return;
  rodando = true;
  try {
    const pendentes = await many(`SELECT * FROM eventos_asaas WHERE processado_em IS NULL AND (tentativas < 5)
      ORDER BY recebido_em LIMIT 50`);
    for (const ev of pendentes) {
      try {
        const r = await processarEvento(ev);
        await q('UPDATE eventos_asaas SET processado_em = now(), erro = NULL, resultado = $2 WHERE id = $1', [ev.id, r]);
      } catch (err) {
        console.error('webhook asaas:', ev.id, err.message);
        await q('UPDATE eventos_asaas SET erro = $2, tentativas = tentativas + 1 WHERE id = $1', [ev.id, String(err.message).slice(0, 500)]);
      }
    }
  } finally {
    rodando = false;
  }
}

// Confere no Asaas se alguma assinatura ativa foi inativada ou excluída lá (quando o aviso não chega).
async function conferirCanceladasAsaas() {
  const lista = await many(`SELECT id, asaas_assinatura_id, asaas_ambiente FROM assinaturas
    WHERE provedor = 'asaas' AND status IN ('ativa', 'aguardando_pagamento') AND asaas_assinatura_id LIKE 'sub_%'`);
  for (const a of lista) {
    try {
      const sub = await asaas.get(`/subscriptions/${a.asaas_assinatura_id}`, null, asaas.cfg(a.asaas_ambiente));
      if (sub?.deleted || sub?.status === 'INACTIVE') await require('./cancelamento').canceladaNoProvedor(a.id, 'Asaas');
    } catch (err) {
      if (err.statusAsaas === 404) await require('./cancelamento').canceladaNoProvedor(a.id, 'Asaas');
      else console.error('conferir cancelada asaas', a.id, err.message);
    }
  }
}

module.exports = { conferirCanceladasAsaas, processarPendentes, processarEvento, converter, concluirExt, verificarCheckout, verificarCheckoutsAbertos };
