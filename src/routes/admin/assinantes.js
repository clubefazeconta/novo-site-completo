// Assinantes (a pessoa, C1001) e assinaturas (A1001): listas, fichas e edições.
// Cancelar inativa a assinatura no Asaas; reativar volta para ativa lá (ou pelo link de reativação, com novo pagamento).
const crypto = require('crypto');
const express = require('express');
const { FINANCEIRO_SQL, PAGO_SQL } = require('../../lib/envios');
const { q, one, many, tx } = require('../../db');
const { rota, Erro, exigir, texto, numero, data, paginacao, soDigitos, cpfValido, hojeISO } = require('../../lib/util');

const asaas = require('../../lib/asaas');
const { ambienteDeLeitura, painelWeb } = asaas;
const { puxarCobrancas } = require('../../lib/cobrancas');
const { precosAtuais, promocaoAtiva, calcular } = require('../../lib/preco');

const router = express.Router();

const SITUACAO_ASSINANTE = `CASE
  WHEN EXISTS (SELECT 1 FROM assinaturas a WHERE a.assinante_id = s.id AND a.status = 'aguardando_pagamento') THEN 'pen'
  WHEN EXISTS (SELECT 1 FROM assinaturas a WHERE a.assinante_id = s.id AND a.status = 'ativa') THEN 'ok'
  ELSE 'off' END`;

function filtroBusca(busca, params, cols) {
  if (!busca) return '';
  params.push(`%${busca}%`, soDigitos(busca) || '-', busca.toUpperCase());
  const n = params.length;
  return ` AND (${cols.nome} ILIKE $${n - 2} OR ${cols.email} ILIKE $${n - 2} OR ${cols.cpf} LIKE '%' || $${n - 1} || '%'
    OR regexp_replace(coalesce(${cols.whatsapp}, ''), '\\D', '', 'g') LIKE '%' || $${n - 1} || '%'
    OR ${cols.codigos.map((c) => `upper(${c}) = $${n}`).join(' OR ')})`;
}

// ---------- Listas ----------
router.get('/assinantes', rota(async (req, res) => {
  const params = [];
  let where = 'true';
  if (['ok', 'pen', 'off'].includes(req.query.filtro)) { params.push(req.query.filtro); where += ` AND ${SITUACAO_ASSINANTE} = $1`; }
  where += filtroBusca(texto(req.query.busca, 100), params, {
    nome: 's.nome', email: 's.email', cpf: 's.cpf', whatsapp: 's.whatsapp',
    codigos: ['s.codigo', '(SELECT string_agg(codigo, \',\') FROM assinaturas WHERE assinante_id = s.id)'],
  });
  const { limite, offset } = paginacao(req);
  const total = (await one(`SELECT count(*)::int AS n FROM assinantes s WHERE ${where}`, params)).n;
  const itens = await many(`SELECT s.*, ${SITUACAO_ASSINANTE} AS situacao,
      (SELECT count(*) FROM assinaturas a WHERE a.assinante_id = s.id)::int AS assinaturas
    FROM assinantes s WHERE ${where} ORDER BY s.criado_em DESC LIMIT ${limite} OFFSET ${offset}`, params);
  const contagens = await one(`SELECT count(*) FILTER (WHERE sit = 'ok')::int AS ok, count(*) FILTER (WHERE sit = 'pen')::int AS pen,
      count(*) FILTER (WHERE sit = 'off')::int AS off, count(*)::int AS total
    FROM (SELECT ${SITUACAO_ASSINANTE} AS sit FROM assinantes s) x`);
  res.json({ total, itens, contagens });
}));

router.get('/assinaturas', rota(async (req, res) => {
  const params = [];
  let where = 'true';
  const mapa = { ok: 'ativa', pen: 'aguardando_pagamento', off: 'cancelada' };
  if (mapa[req.query.filtro]) { params.push(mapa[req.query.filtro]); where += ' AND a.status = $1'; }
  where += filtroBusca(texto(req.query.busca, 100), params, {
    nome: 's.nome', email: 's.email', cpf: 's.cpf', whatsapp: 's.whatsapp', codigos: ['a.codigo', 's.codigo'],
  });
  const { limite, offset } = paginacao(req);
  const total = (await one(`SELECT count(*)::int AS n FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE ${where}`, params)).n;
  const itens = await many(`SELECT a.id, a.codigo, a.status, a.dia_pagamento, a.valor_mensal, a.proxima_box_numero, a.criado_em,
      s.id AS assinante_id, s.nome, s.codigo AS assinante_codigo,
      (SELECT count(*) FROM membros m WHERE m.assinatura_id = a.id)::int AS membros,
      cu.codigo AS cupom, p.nome AS parceiro
    FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id
    LEFT JOIN cupons cu ON cu.id = a.cupom_id LEFT JOIN parceiros p ON p.id = cu.parceiro_id
    WHERE ${where} ORDER BY a.criado_em DESC LIMIT ${limite} OFFSET ${offset}`, params);
  const contagens = await one(`SELECT count(*) FILTER (WHERE status = 'ativa')::int AS ok, count(*) FILTER (WHERE status = 'aguardando_pagamento')::int AS pen,
      count(*) FILTER (WHERE status = 'cancelada')::int AS off, count(*)::int AS total FROM assinaturas`);
  res.json({ total, itens, contagens });
}));

// ---------- Ficha do assinante ----------
router.get('/assinantes/:id', rota(async (req, res) => {
  const s = await one(`SELECT s.*, ${SITUACAO_ASSINANTE} AS situacao FROM assinantes s WHERE s.id = $1`, [req.params.id]);
  exigir(s, 'Assinante não encontrado.');
  s.assinaturas = await many(`SELECT a.id, a.codigo, a.status, a.dia_pagamento, a.proxima_box_numero, a.asaas_ambiente,
      (SELECT count(*) FROM membros m WHERE m.assinatura_id = a.id)::int AS membros
    FROM assinaturas a WHERE a.assinante_id = $1 ORDER BY a.criado_em`, [s.id]);
  s.asaas_web = painelWeb(s.assinaturas?.[0]?.asaas_ambiente);
  res.json(s);
}));

// Excluir assinante de teste: só quando todas as assinaturas são do sandbox do Asaas.
// Apaga assinaturas, membros, cobranças e envios (em cascata) e os leads que viraram essas assinaturas.
// Não mexe em nada no Asaas.
router.delete('/assinantes/:id', rota(async (req, res) => {
  await tx(async (db) => {
    const s = await db.one('SELECT id FROM assinantes WHERE id = $1 FOR UPDATE', [req.params.id]);
    exigir(s, 'Assinante não encontrado.');
    const fora = await db.one(`SELECT count(*)::int AS n FROM assinaturas WHERE assinante_id = $1 AND asaas_ambiente IS DISTINCT FROM 'sandbox'`, [s.id]);
    exigir(fora.n === 0, 'Só dá para excluir assinante de teste (todas as assinaturas no sandbox do Asaas).');
    await db.q('DELETE FROM leads WHERE assinatura_id IN (SELECT id FROM assinaturas WHERE assinante_id = $1)', [s.id]);
    await db.q('DELETE FROM assinantes WHERE id = $1', [s.id]);
  });
  res.json({ ok: true });
}));

router.put('/assinantes/:id', rota(async (req, res) => {
  const nome = texto(req.body.nome, 120);
  const cpf = soDigitos(req.body.cpf);
  const email = texto(req.body.email, 160);
  exigir(nome, 'Informe o nome.');
  exigir(cpfValido(cpf), 'CPF inválido.');
  exigir(email && /.+@.+\..+/.test(email), 'E-mail inválido.');
  const outro = await one('SELECT codigo FROM assinantes WHERE cpf = $1 AND id <> $2', [cpf, req.params.id]);
  if (outro) throw new Erro(`Esse CPF já pertence ao assinante ${outro.codigo}.`);
  const r = await one('UPDATE assinantes SET nome=$1, cpf=$2, email=$3, whatsapp=$4, atualizado_em=now() WHERE id=$5 RETURNING *',
    [nome, cpf, email, texto(req.body.whatsapp, 30), req.params.id]);
  exigir(r, 'Assinante não encontrado.');
  res.json(r);
}));

// ---------- Buscar no Asaas (só leitura) ----------
router.get('/asaas/buscar', rota(async (req, res) => {
  const termo = texto(req.query.termo, 160);
  exigir(termo, 'Informe o CPF ou o e-mail usado no Asaas.');
  const cfg = ambienteDeLeitura();
  const digitos = soDigitos(termo);
  const filtro = termo.includes('@') ? { email: termo.toLowerCase() } : { cpfCnpj: digitos };
  exigir(filtro.email || digitos.length === 11 || digitos.length === 14, 'Digite um CPF válido ou um e-mail.');
  const clientes = (await asaas.get('/customers', { ...filtro, limit: 10 }, cfg)).data.filter((c) => !c.deleted);
  const resultado = [];
  for (const c of clientes) {
    const subs = (await asaas.get('/subscriptions', { customer: c.id, status: 'ACTIVE', limit: 20 }, cfg)).data.filter((x) => !x.deleted);
    const ja = subs.length ? await many('SELECT asaas_assinatura_id, codigo FROM assinaturas WHERE asaas_assinatura_id = ANY($1)', [subs.map((x) => x.id)]) : [];
    resultado.push({
      id: c.id, nome: c.name, email: c.email, cpf: c.cpfCnpj, whatsapp: c.mobilePhone || c.phone,
      cep: c.postalCode, rua: c.address, numero: c.addressNumber, complemento: c.complement, bairro: c.province, cidade: c.cityName, uf: c.state,
      assinaturas: subs.map((x) => ({
        id: x.id, valor: x.value, proximo_vencimento: x.nextDueDate, ciclo: x.cycle, forma: x.billingType, descricao: x.description,
        ja_cadastrada: ja.find((j) => j.asaas_assinatura_id === x.id)?.codigo || null,
      })),
    });
  }
  res.json({ ambiente: cfg.ambiente, clientes: resultado });
}));

// Situação da assinatura no Mercado Pago (só leitura).
router.get('/assinaturas/:id/mp-situacao', rota(async (req, res) => {
  const a = await one('SELECT mp_assinatura_id, asaas_ambiente FROM assinaturas WHERE id = $1', [req.params.id]);
  exigir(a?.mp_assinatura_id, 'Essa assinatura não tem o código do Mercado Pago.');
  const sub = await mp.get(`/preapproval/${encodeURIComponent(a.mp_assinatura_id)}`, null, mp.cfg(a.asaas_ambiente));
  const SIT = { authorized: 'ativa', paused: 'pausada', cancelled: 'cancelada', pending: 'pendente' };
  res.json({ situacao: SIT[sub.status] || sub.status, proximo_vencimento: sub.next_payment_date ? String(sub.next_payment_date).slice(0, 10) : null,
    valor: sub.auto_recurring?.transaction_amount ?? null });
}));

// Situação da assinatura no Asaas (só leitura): ativa, inativa ou excluída.
router.get('/assinaturas/:id/asaas-situacao', rota(async (req, res) => {
  const a = await one('SELECT asaas_assinatura_id, asaas_ambiente FROM assinaturas WHERE id = $1', [req.params.id]);
  exigir(a && temSubAsaas(a), 'Essa assinatura não tem o código do Asaas (sub_…).');
  try {
    const sub = await asaas.get(`/subscriptions/${encodeURIComponent(a.asaas_assinatura_id)}`, null, cfgDa(a));
    res.json({ situacao: sub.deleted ? 'excluida' : sub.status === 'ACTIVE' ? 'ativa' : sub.status === 'INACTIVE' ? 'inativa' : String(sub.status || '').toLowerCase(),
      proximo_vencimento: sub.nextDueDate || null, valor: sub.value ?? null });
  } catch (err) {
    if (err.statusAsaas === 404) return res.json({ situacao: 'excluida' });
    throw err;
  }
}));

router.post('/assinaturas/:id/puxar-cobrancas', rota(async (req, res) => {
  res.json(await puxarCobrancas(req.params.id));
}));

// ---------- Diagnóstico da integração (últimos avisos e checkouts) ----------
router.get('/asaas/diagnostico', rota(async (req, res) => {
  const eventos = await many(`SELECT id, tipo, ambiente, recebido_em, processado_em, resultado, erro, tentativas,
      payload->'payment'->>'id' AS cobranca, payload->'payment'->>'subscription' AS assinatura_asaas, payload->'payment'->>'status' AS status,
      payload->'checkout'->>'id' AS checkout
    FROM eventos_asaas ORDER BY id DESC LIMIT 30`);
  const checkouts = await many(`SELECT c.id, c.modo, c.asaas_checkout_id, c.asaas_assinatura_id, c.ambiente, c.criado_em, c.pago_em, c.assinatura_id, c.reativa_assinatura_id, c.erro, l.nome
    FROM checkouts c LEFT JOIN leads l ON l.id = c.lead_id ORDER BY c.id DESC LIMIT 10`);
  res.json({ eventos, checkouts });
}));

// ---------- Ficha da assinatura ----------
router.get('/assinaturas/:id', rota(async (req, res) => {
  const a = await one(`SELECT a.*, s.nome, s.codigo AS assinante_codigo, s.asaas_cliente_id,
      cu.codigo AS cupom, cu.tipo_desconto AS cupom_tipo, cu.valor AS cupom_valor, cu.aplica_em AS cupom_aplica_em, p.nome AS parceiro,
      cd.nome AS cor_nome, cd.hex AS cor_hex
    FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id
    LEFT JOIN cupons cu ON cu.id = a.cupom_id LEFT JOIN parceiros p ON p.id = cu.parceiro_id
    LEFT JOIN cores_diario cd ON cd.id = a.cor_diario_id
    WHERE a.id = $1`, [req.params.id]);
  exigir(a, 'Assinatura não encontrada.');
  // Assinante existente: "desde" é a primeira mensalidade ou envio que se conhece, não o dia do cadastro aqui.
  if (a.origem === 'existente') {
    a.desde = (await one(`SELECT least(
        (SELECT min(coalesce(pago_em::date, vencimento)) FROM cobrancas WHERE assinatura_id = $1),
        (SELECT min(coalesce(pago_em, enviado_em)) FROM envios WHERE assinatura_id = $1 AND antigo)) AS d`, [a.id]))?.d || null;
  }
  a.membros = await many('SELECT * FROM membros WHERE assinatura_id = $1 ORDER BY ordem, id', [a.id]);
  // Ordem cronológica de verdade: data do envio; sem envio ainda, data do pagamento ou do vencimento (nunca a data de importação).
  a.envios = await many(`SELECT e.*, b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, b.atividade,
      ${FINANCEIRO_SQL('c', 'e')} AS financeiro, ${PAGO_SQL('e')} AS pode_despachar,
      (SELECT count(*) FROM respostas_pesquisa r WHERE r.envio_id = e.id)::int AS respostas
    FROM envios e LEFT JOIN boxes b ON b.id = e.box_id LEFT JOIN cobrancas c ON c.id = e.cobranca_id
    WHERE e.assinatura_id = $1 ORDER BY coalesce(e.enviado_em, e.pago_em, e.vencimento, (e.criado_em AT TIME ZONE 'America/Sao_Paulo')::date) DESC, e.id DESC`, [a.id]);
  a.cobrancas = await many(`SELECT c.*, (SELECT codigo FROM envios e WHERE e.cobranca_id = c.id LIMIT 1) AS envio
    FROM cobrancas c WHERE c.assinatura_id = $1 ORDER BY coalesce(c.vencimento, c.pago_em) DESC`, [a.id]);
  a.asaas_web = painelWeb(a.asaas_ambiente);
  a.valor_membro_extra = Number((await one(`SELECT valor FROM configuracoes WHERE chave = 'valor_membro_extra'`))?.valor ?? 0);
  res.json(a);
}));

router.get('/envios/:id/respostas', rota(async (req, res) => {
  res.json(await many('SELECT * FROM respostas_pesquisa WHERE envio_id = $1 ORDER BY id', [req.params.id]));
}));

router.put('/assinaturas/:id/endereco', rota(async (req, res) => {
  const b = req.body;
  const cep = soDigitos(b.cep);
  exigir(cep.length === 8, 'CEP inválido.');
  for (const [k, msg] of [['rua', 'a rua'], ['numero', 'o número'], ['bairro', 'o bairro'], ['cidade', 'a cidade'], ['uf', 'o estado']]) {
    exigir(texto(b[k]), `Informe ${msg}.`);
  }
  // Vale para os envios que ainda não foram despachados (o endereço é lido na hora da etiqueta).
  await q(`UPDATE assinaturas SET cep=$1, rua=$2, numero=$3, complemento=$4, bairro=$5, cidade=$6, uf=$7, atualizado_em=now() WHERE id=$8`,
    [cep, texto(b.rua, 160), texto(b.numero, 20), texto(b.complemento, 120), texto(b.bairro, 120), texto(b.cidade, 120), texto(b.uf, 2).toUpperCase(), req.params.id]);
  res.json({ ok: true });
}));

router.put('/assinaturas/:id/cor', rota(async (req, res) => {
  await q('UPDATE assinaturas SET cor_diario_id = $1, atualizado_em = now() WHERE id = $2', [req.body.cor_diario_id || null, req.params.id]);
  res.json({ ok: true });
}));

router.put('/assinaturas/:id/observacoes', rota(async (req, res) => {
  await q('UPDATE assinaturas SET observacoes = $1, atualizado_em = now() WHERE id = $2', [texto(req.body.observacoes, 4000), req.params.id]);
  res.json({ ok: true });
}));

function membroDoCorpo(b) {
  const nome = texto(b.nome, 120);
  exigir(nome, 'Informe o nome do membro.');
  return [nome, data(b.nascimento), ['feminino', 'masculino'].includes(b.genero) ? b.genero : 'nao_informado'];
}

router.post('/assinaturas/:id/membros', rota(async (req, res) => {
  // Membro extra: a mensalidade sobe pelo valor atual do membro extra, a partir da próxima cobrança.
  const v = membroDoCorpo(req.body);
  const out = await tx(async (db) => {
    const extra = Number((await db.one(`SELECT valor FROM configuracoes WHERE chave = 'valor_membro_extra'`)).valor);
    const ordem = (await db.one('SELECT coalesce(max(ordem), 0) + 1 AS o FROM membros WHERE assinatura_id = $1', [req.params.id])).o;
    const m = await db.one(`INSERT INTO membros (assinatura_id, nome, nascimento, genero, tipo, ordem) VALUES ($1,$2,$3,$4,'extra',$5) RETURNING *`,
      [req.params.id, ...v, ordem]);
    const a = await db.one('UPDATE assinaturas SET valor_mensal = valor_mensal + $1, atualizado_em = now() WHERE id = $2 RETURNING valor_mensal', [extra, req.params.id]);
    return { membro: m, valor_mensal: a.valor_mensal };
  });
  res.json(out);
}));

router.put('/assinaturas/:id/membros/:mid', rota(async (req, res) => {
  const r = await one('UPDATE membros SET nome=$1, nascimento=$2, genero=$3 WHERE id=$4 AND assinatura_id=$5 RETURNING *',
    [...membroDoCorpo(req.body), req.params.mid, req.params.id]);
  exigir(r, 'Membro não encontrado.');
  res.json(r);
}));

router.delete('/assinaturas/:id/membros/:mid', rota(async (req, res) => {
  const out = await tx(async (db) => {
    const m = await db.one('SELECT tipo FROM membros WHERE id = $1 AND assinatura_id = $2', [req.params.mid, req.params.id]);
    exigir(m, 'Membro não encontrado.');
    if (m.tipo !== 'extra') throw new Erro('O adulto e a criança principais não podem ser removidos, só editados.');
    const extra = Number((await db.one(`SELECT valor FROM configuracoes WHERE chave = 'valor_membro_extra'`)).valor);
    await db.q('DELETE FROM membros WHERE id = $1', [req.params.mid]);
    const a = await db.one('UPDATE assinaturas SET valor_mensal = greatest(0, valor_mensal - $1), atualizado_em = now() WHERE id = $2 RETURNING valor_mensal', [extra, req.params.id]);
    return { valor_mensal: a.valor_mensal };
  });
  res.json(out);
}));

// Cancelar: inativa a assinatura no Asaas (para de gerar cobranças, continua visível lá), exclui as cobranças
// pendentes e atrasadas dela e só depois marca como cancelada aqui. Se o Asaas recusar a inativação, nada muda.
const temSubAsaas = (a) => a.provedor !== 'mercadopago' && !!(a.asaas_assinatura_id && a.asaas_assinatura_id.startsWith('sub_'));
const temSubMp = (a) => a.provedor === 'mercadopago' && !!a.mp_assinatura_id;
const mp = require('../../lib/mercadopago');
const cfgDa = (a) => asaas.cfg(a.asaas_ambiente || asaas.ambienteDeLeitura().ambiente);

router.post('/assinaturas/:id/cancelar', rota(async (req, res) => {
  const a = await one('SELECT id, status, asaas_assinatura_id, asaas_ambiente, provedor, mp_assinatura_id FROM assinaturas WHERE id = $1', [req.params.id]);
  exigir(a && a.status !== 'cancelada', 'Assinatura não encontrada ou já cancelada.');
  // Marca que o cancelamento vem do painel: o aviso do provedor que chega em seguida não manda e-mail de novo.
  const canc = require('../../lib/cancelamento');
  canc.pelPainel.add(Number(a.id));
  canc.soltar(a.id);
  const apagadas = [];
  const falhas = [];
  // Mercado Pago: cancela a assinatura lá (para de cobrar). Cancelada no MP não volta; reativar é pelo link.
  if (temSubMp(a)) {
    try {
      await mp.put(`/preapproval/${encodeURIComponent(a.mp_assinatura_id)}`, { status: 'cancelled' }, mp.cfg(a.asaas_ambiente));
    } catch (err) {
      if (err.statusMp !== 404) throw err;
    }
  }
  if (temSubAsaas(a)) {
    const c = cfgDa(a);
    const sub = encodeURIComponent(a.asaas_assinatura_id);
    let existe = true;
    try {
      await asaas.put(`/subscriptions/${sub}`, { status: 'INACTIVE' }, c);
    } catch (err) {
      if (err.statusAsaas !== 404) throw err; // já excluída no Asaas: segue e cancela aqui
      existe = false;
    }
    if (existe) {
      const r = await asaas.get('/payments', { subscription: a.asaas_assinatura_id, limit: 100 }, c);
      for (const p of (r.data || []).filter((x) => !x.deleted && ['PENDING', 'OVERDUE'].includes(x.status))) {
        try { await asaas.del(`/payments/${encodeURIComponent(p.id)}`, c); apagadas.push(p.id); } catch (err) { falhas.push(`${p.id} (${err.message})`); }
      }
    }
  }
  await tx(async (db) => {
    await db.q(`UPDATE assinaturas SET status = 'cancelada', cancelada_em = now(), motivo_cancelamento = $1, atualizado_em = now(),
        observacoes = CASE WHEN $3::text IS NULL THEN observacoes ELSE concat_ws(E'\n', observacoes, $3::text) END WHERE id = $2`,
    [texto(req.body.motivo, 500), a.id, falhas.length ? `Atenção: ao cancelar, não foi possível excluir no Asaas a(s) cobrança(s) ${falhas.join(', ')}. Confira no Asaas.` : null]);
    // Envios previstos que ainda não foram pagos nem despachados deixam de existir (o histórico fica).
    await require('../../lib/envios').cancelarEnviosFuturos(a.id, db);
    if (apagadas.length) await db.q('DELETE FROM cobrancas WHERE assinatura_id = $1 AND asaas_cobranca_id = ANY($2)', [a.id, apagadas]);
  });
  // E-mail "Assinatura cancelada" para a família (a equipe pode desmarcar na janela).
  let avisoEmail = null;
  if (req.body.avisar !== false) {
    try { avisoEmail = await canc.avisarCancelamento(a.id); } catch (err) { console.error('e-mail de cancelamento:', err.message); avisoEmail = 'erro'; }
  }
  res.json({ ok: true, asaas: temSubAsaas(a), mercadopago: temSubMp(a), cobrancas_excluidas: apagadas.length, falhas, email: avisoEmail });
}));

// Reativar: com assinatura no Asaas, volta para ativa lá, com a próxima cobrança no cartão salvo na data escolhida.
// A jornada e o ciclo do diário continuam de onde pararam.
router.post('/assinaturas/:id/reativar', rota(async (req, res) => {
  const a = await one('SELECT id, status, asaas_assinatura_id, asaas_ambiente, provedor, mp_assinatura_id FROM assinaturas WHERE id = $1', [req.params.id]);
  exigir(a && a.status === 'cancelada', 'Só dá para reativar uma assinatura cancelada.');
  if (temSubMp(a)) throw new Erro('No Mercado Pago, assinatura cancelada não volta. Use o link de reativação.');
  if (temSubAsaas(a)) {
    const quando = data(req.body?.proxima_cobranca);
    exigir(quando, 'Escolha a data da próxima cobrança.');
    exigir(quando >= hojeISO(), 'A próxima cobrança não pode ser antes de hoje.');
    try {
      await asaas.put(`/subscriptions/${encodeURIComponent(a.asaas_assinatura_id)}`, { status: 'ACTIVE', nextDueDate: quando }, cfgDa(a));
    } catch (err) {
      if (err.statusAsaas === 404) throw new Erro('Essa assinatura foi excluída no Asaas e não volta. Use o link de reativação.');
      throw err;
    }
  }
  await q(`UPDATE assinaturas SET status = 'ativa', cancelada_em = NULL, motivo_cancelamento = NULL, atualizado_em = now() WHERE id = $1`, [a.id]);
  res.json({ ok: true });
}));

// ---------- Link de reativação ----------
// Preço atual (como assinatura nova) com cupom ou desconto avulso, ou "manter valor anterior".
async function previaReativacao(a, b) {
  const totalMembros = (await one('SELECT count(*)::int AS n FROM membros WHERE assinatura_id = $1', [a.id])).n;
  if (b.desconto === 'manter') {
    const v = Number(a.valor_mensal);
    return { calc: { cheio: v, extras: Math.max(0, totalMembros - 2), primeira: { valor: v, promocao: 0, desconto: 0 }, seguintes: { valor: v, promocao: 0, desconto: 0 } }, desconto: null, manter: true, promo: null };
  }
  let desconto = null;
  if (b.desconto === 'cupom' && b.cupom_id) {
    const c = await one('SELECT * FROM cupons WHERE id = $1', [b.cupom_id]);
    if (c) desconto = { tipo: c.tipo_desconto, valor: c.valor, aplica_em: c.aplica_em, cupom_id: c.id };
  } else if (b.desconto === 'avulso') {
    const v = numero(b.valor);
    exigir(v > 0, 'Informe o valor do desconto.');
    const tipo = b.tipo === 'valor' ? 'valor' : 'percentual';
    if (tipo === 'percentual') exigir(v <= 100, 'O desconto em % vai até 100.');
    desconto = { tipo, valor: v, aplica_em: b.aplica_em === 'todas' ? 'todas' : 'primeiro_mes' };
  }
  const promo = await promocaoAtiva();
  return { calc: calcular(await precosAtuais(), Math.max(2, totalMembros), promo, desconto), desconto, manter: false, promo };
}

async function assinaturaParaReativar(id) {
  const a = await one(`SELECT a.*, s.nome FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.id = $1`, [id]);
  exigir(a, 'Assinatura não encontrada.');
  exigir(a.status === 'cancelada', 'Só dá para gerar link de reativação de uma assinatura cancelada.');
  return a;
}

router.post('/assinaturas/:id/reativacao/previa', rota(async (req, res) => {
  const a = await assinaturaParaReativar(req.params.id);
  res.json({ ...(await previaReativacao(a, req.body || {})).calc, valor_anterior: Number(a.valor_mensal) });
}));

router.post('/assinaturas/:id/reativacao/link', rota(async (req, res) => {
  const a = await assinaturaParaReativar(req.params.id);
  exigir(a.cep && a.rua, 'Preencha o endereço da assinatura antes de gerar o link.');
  const { calc, desconto, manter } = await previaReativacao(a, req.body || {});
  exigir(calc.primeira.valor > 0, 'O valor da mensalidade ficou zerado.');
  const token = 'R-' + crypto.randomBytes(6).toString('base64url');
  await q(`INSERT INTO links_pagamento (token, tipo, assinatura_id, cupom_id, desconto_tipo, desconto_valor, desconto_aplica_em, valor_fixo, expira_em)
           VALUES ($1, 'reativacao', $2, $3, $4, $5, $6, $7, now() + interval '7 days')`,
  [token, a.id, desconto?.cupom_id || null, desconto && !desconto.cupom_id ? desconto.tipo : null,
    desconto && !desconto.cupom_id ? desconto.valor : null, desconto ? desconto.aplica_em : null, manter ? a.valor_mensal : null]);
  const base = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  const url = `${base}/reativar/${token}`;
  res.json({ url, calc, mensagem: `Oi, ${a.nome.split(' ')[0]}! Seu link para reativar a assinatura da Faz e Conta: ${url}` });
}));

// ---------- Link para pagar a mensalidade pendente (Problemas de pagamento) ----------
// Asaas: a própria fatura pendente do Asaas (a família paga com outro cartão ou outro meio).
// Mercado Pago: página nossa (/reativar/P-…) que abre uma assinatura nova no MP com outro cartão, mesmo valor;
// quando ela pagar, a assinatura volta a ficar ativa e a assinatura antiga do MP é cancelada.
router.post('/assinaturas/:id/link-pendente', rota(async (req, res) => {
  const a = await one(`SELECT a.*, s.nome FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.id = $1`, [req.params.id]);
  exigir(a, 'Assinatura não encontrada.');
  exigir(a.status !== 'cancelada', 'Essa assinatura está cancelada: use o link de reativação.');
  const primeiro = String(a.nome || '').trim().split(/\s+/)[0];
  if (a.provedor === 'mercadopago') {
    exigir(a.status === 'aguardando_pagamento', 'No Mercado Pago, esse link é para mensalidade recusada (assinatura aguardando pagamento).');
    exigir(a.cep && a.rua, 'Preencha o endereço da assinatura antes de gerar o link.');
    const token = 'P-' + crypto.randomBytes(6).toString('base64url');
    await q(`INSERT INTO links_pagamento (token, tipo, assinatura_id, valor_fixo, expira_em) VALUES ($1, 'pendente', $2, $3, now() + interval '7 days')`,
      [token, a.id, a.valor_mensal]);
    const base = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
    const url = `${base}/reativar/${token}`;
    return res.json({ url, tipo: 'mercadopago', mensagem: `Oi, ${primeiro}! A mensalidade da sua assinatura Faz e Conta não foi paga. Por esse link você paga com outro cartão e a sua box segue normalmente: ${url}` });
  }
  // Asaas: em vez da fatura (que aceita débito), o link abre a página de pagamento do Asaas só com cartão de crédito,
  // igual ao carrinho. Pago, vira a nova assinatura da família; a antiga e as cobranças em aberto dela são encerradas.
  const c = await one(`SELECT id, vencimento, coalesce(valor_cheio - coalesce(desconto, 0), valor_cheio) AS valor FROM cobrancas
    WHERE assinatura_id = $1 AND NOT historica AND situacao IN ('recusada', 'atrasada', 'vencida_sem_resposta', 'prevista') AND vencimento <= $2
    ORDER BY vencimento LIMIT 1`, [a.id, hojeISO()]);
  exigir(c, 'Não achei mensalidade vencida nesta assinatura. Clique em "Atualizar do Asaas" na ficha e tente de novo.');
  exigir(a.cep && a.rua, 'Preencha o endereço da assinatura antes de gerar o link.');
  const ja = await one(`SELECT token FROM links_pagamento WHERE tipo = 'pendente' AND cobranca_id = $1 AND pago_em IS NULL AND expira_em > now() ORDER BY id DESC LIMIT 1`, [c.id]);
  const token = ja?.token || 'P-' + crypto.randomBytes(6).toString('base64url');
  if (!ja) {
    await q(`INSERT INTO links_pagamento (token, tipo, assinatura_id, valor_fixo, expira_em, cobranca_id, asaas_assinatura_anterior)
      VALUES ($1, 'pendente', $2, $3, now() + interval '7 days', $4, $5)`, [token, a.id, a.valor_mensal, c.id, a.asaas_assinatura_id]);
  }
  const base = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  const url = `${base}/reativar/${token}`;
  res.json({ url, tipo: 'asaas', vencimento: c.vencimento, valor: Number(c.valor),
    mensagem: `Oi, ${primeiro}! A mensalidade da sua assinatura Faz e Conta não foi paga. Por esse link você paga no cartão de crédito e a sua box segue normalmente: ${url}` });
}));

// ---------- Conciliar cobranças de assinaturas antigas do Asaas (mesma família) ----------
// Só leitura no Asaas. Lista as outras assinaturas do mesmo cliente e as cobranças delas; a equipe escolhe o que importar
// e a qual envio antigo cada pagamento corresponde. Cobranças importadas ficam marcadas como históricas:
// não criam envio, não contam mês pago e não disparam e-mail.
async function clienteAsaasDa(a) {
  if (a.asaas_cliente_id) return a.asaas_cliente_id;
  const sub = await asaas.get(`/subscriptions/${encodeURIComponent(a.asaas_assinatura_id)}`, null, cfgDa(a));
  return sub.customer || null;
}
const diasEntre = (x, y) => Math.abs((new Date(`${String(x).slice(0, 10)}T12:00:00Z`) - new Date(`${String(y).slice(0, 10)}T12:00:00Z`)) / 864e5);

router.get('/assinaturas/:id/conciliar', rota(async (req, res) => {
  const a = await one(`SELECT a.*, s.asaas_cliente_id FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.id = $1`, [req.params.id]);
  exigir(a && temSubAsaas(a), 'A conciliação é para assinaturas do Asaas (sub_…).');
  const cfg = cfgDa(a);
  const cliente = await clienteAsaasDa(a);
  exigir(cliente, 'Não achei o cliente desta assinatura no Asaas.');
  const subs = (await asaas.get('/subscriptions', { customer: cliente, limit: 100 }, cfg)).data || [];
  // Envios já cadastrados que ainda não têm pagamento ligado (ex.: envios antigos).
  const envios = await many(`SELECT e.id, e.codigo, e.pago_em, e.enviado_em, e.antigo, b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome
    FROM envios e LEFT JOIN boxes b ON b.id = e.box_id WHERE e.assinatura_id = $1 AND e.cobranca_id IS NULL AND e.status <> 'cancelada'
    ORDER BY coalesce(e.enviado_em, e.pago_em) NULLS LAST, e.id`, [a.id]);
  const sugerir = (data) => {
    if (!data) return null;
    const c = envios.filter((e) => e.pago_em && diasEntre(e.pago_em, data) <= 7).sort((x, y) => diasEntre(x.pago_em, data) - diasEntre(y.pago_em, data))[0];
    return c ? c.id : null;
  };
  const outras = [];
  for (const sub of subs.filter((x) => x.id !== a.asaas_assinatura_id)) {
    const pags = [];
    let offset = 0;
    for (;;) {
      const r = await asaas.get('/payments', { subscription: sub.id, limit: 100, offset }, cfg);
      for (const p of r.data || []) if (!p.deleted) pags.push(p);
      if (!r.hasMore) break;
      offset += (r.data || []).length;
    }
    const ja = pags.length ? await many(`SELECT c.asaas_cobranca_id, x.codigo FROM cobrancas c JOIN assinaturas x ON x.id = c.assinatura_id WHERE c.asaas_cobranca_id = ANY($1)`, [pags.map((p) => p.id)]) : [];
    outras.push({
      id: sub.id, status: sub.deleted ? 'REMOVIDA' : sub.status, valor: sub.value, descricao: sub.description || '', criada: sub.dateCreated || null,
      cobrancas: pags.sort((x, y) => String(x.dueDate).localeCompare(String(y.dueDate))).map((p) => {
        const pago = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(p.status) ? (p.clientPaymentDate || p.paymentDate || null) : null;
        return { id: p.id, vencimento: p.dueDate, pago_em: pago, valor: p.value, status: p.status, forma: p.billingType,
          ja_importada: ja.find((j) => j.asaas_cobranca_id === p.id)?.codigo || null, envio_sugerido: pago ? sugerir(pago) : null };
      }),
    });
  }
  // Pagamentos desta assinatura (já no sistema) sem envio: anteriores ao cadastro, por exemplo.
  const semEnvio = await many(`SELECT c.id, c.asaas_cobranca_id, c.vencimento, c.pago_em, coalesce(c.valor_pago, c.valor_cheio) AS valor, c.historica
    FROM cobrancas c WHERE c.assinatura_id = $1 AND c.situacao = 'paga' AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.cobranca_id = c.id)
    ORDER BY c.pago_em`, [a.id]);
  res.json({
    cliente, atual: a.asaas_assinatura_id, outras,
    sem_envio: semEnvio.map((c) => ({ ...c, envio_sugerido: sugerir(c.pago_em) })),
    envios: envios.map((e) => ({ id: e.id, codigo: e.codigo, box: e.box_tipo === 'tematica' ? e.box_nome : e.box_numero ? `Box ${e.box_numero}` : 'Box', pago_em: e.pago_em, enviado_em: e.enviado_em })),
  });
}));

router.post('/assinaturas/:id/conciliar', rota(async (req, res) => {
  const a = await one(`SELECT a.*, s.asaas_cliente_id FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.id = $1`, [req.params.id]);
  exigir(a && temSubAsaas(a), 'A conciliação é para assinaturas do Asaas (sub_…).');
  const cfg = cfgDa(a);
  const importar = (Array.isArray(req.body.importar) ? req.body.importar : []).filter((x) => /^pay_/.test(String(x.asaas_cobranca_id || '')));
  const vincular = Array.isArray(req.body.vincular) ? req.body.vincular : [];
  exigir(importar.length || vincular.length, 'Escolha pelo menos uma cobrança.');
  const cliente = importar.length ? await clienteAsaasDa(a) : null;
  // Lê de novo cada cobrança no Asaas: só importa se for do mesmo cliente e de outra assinatura.
  const lidas = [];
  for (const x of importar) {
    const p = await asaas.get(`/payments/${encodeURIComponent(x.asaas_cobranca_id)}`, null, cfg);
    exigir(p && !p.deleted && p.customer === cliente, `A cobrança ${x.asaas_cobranca_id} não é deste cliente no Asaas.`);
    exigir(p.subscription && p.subscription !== a.asaas_assinatura_id, `A cobrança ${x.asaas_cobranca_id} é da assinatura atual: use "Atualizar do Asaas".`);
    lidas.push({ p, envio_id: Number(x.envio_id) || null });
  }
  const { SITUACAO_ASAAS, cartaoDa } = require('../../lib/cobrancas');
  const out = await tx(async (db) => {
    let importadas = 0;
    let ligadas = 0;
    const ligar = async (cobrancaId, envioId) => {
      if (!envioId) return;
      const e = await db.one(`SELECT id FROM envios WHERE id = $1 AND assinatura_id = $2 AND cobranca_id IS NULL FOR UPDATE`, [envioId, a.id]);
      exigir(e, 'Um dos envios escolhidos já tem pagamento ligado. Atualize a janela.');
      const c = await db.one(`SELECT * FROM cobrancas WHERE id = $1 AND assinatura_id = $2 AND situacao = 'paga'
        AND NOT EXISTS (SELECT 1 FROM envios x WHERE x.cobranca_id = cobrancas.id)`, [cobrancaId, a.id]);
      exigir(c, 'Só dá para ligar um pagamento confirmado que ainda não tem envio.');
      await db.q(`UPDATE envios SET cobranca_id = $1, pago_em = coalesce(pago_em, $2), valor_pago = coalesce(valor_pago, $3), vencimento = coalesce(vencimento, $4), atualizado_em = now() WHERE id = $5`,
        [c.id, c.pago_em, c.valor_pago ?? c.valor_cheio, c.vencimento, e.id]);
      ligadas += 1;
    };
    for (const { p, envio_id: envioId } of lidas) {
      const situacao = SITUACAO_ASAAS[p.status] || 'prevista';
      const cheio = Number(p.originalValue ?? p.value);
      const ja = await db.one('SELECT id, assinatura_id FROM cobrancas WHERE asaas_cobranca_id = $1', [p.id]);
      exigir(!ja || ja.assinatura_id === a.id, `A cobrança ${p.id} já está em outra assinatura do sistema.`);
      const c = ja || await db.one(`INSERT INTO cobrancas (assinatura_id, asaas_cobranca_id, vencimento, pago_em, valor_cheio, desconto, valor_pago, situacao, asaas_status,
          link_fatura, forma_pagamento, cartao, historica, asaas_assinatura_origem)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,$13) RETURNING id`,
      [a.id, p.id, p.dueDate || null, situacao === 'paga' ? (p.clientPaymentDate || p.paymentDate || null) : null, cheio,
        Math.max(0, Math.round((cheio - Number(p.value)) * 100) / 100), situacao === 'paga' ? Number(p.value) : null, situacao, p.status,
        p.invoiceUrl || null, p.billingType || null, cartaoDa(p), p.subscription]);
      if (!ja) importadas += 1;
      if (situacao === 'paga') await ligar(c.id, envioId);
    }
    for (const v of vincular) await ligar(Number(v.cobranca_id), Number(v.envio_id));
    return { importadas, ligadas };
  });
  res.json(out);
}));

// ---------- Cadastrar assinante que já existe (já assina e paga pelo Asaas) ----------
router.post('/assinantes/existente', rota(async (req, res) => {
  const b = req.body;
  const nome = texto(b.nome, 120);
  const cpf = soDigitos(b.cpf);
  const email = texto(b.email, 160);
  exigir(nome, 'Informe o nome.');
  exigir(cpfValido(cpf), 'CPF inválido.');
  exigir(email && /.+@.+\..+/.test(email), 'E-mail inválido.');
  const valor = numero(b.valor_mensal);
  exigir(valor > 0, 'Informe o valor mensal que ela paga hoje.');
  const dia = parseInt(b.dia_pagamento, 10);
  exigir(dia >= 1 && dia <= 31, 'Informe o dia do pagamento.');
  const ultimaBox = parseInt(b.ultima_box, 10) || 0;
  const mesesPagos = parseInt(b.meses_pagos, 10) || 0;
  const membros = Array.isArray(b.membros) ? b.membros : [];
  exigir(membros.length >= 2, 'Cadastre pelo menos o adulto e a criança.');
  const cep = soDigitos(b.cep);
  exigir(cep.length === 8, 'CEP inválido.');

  const out = await tx(async (db) => {
    let s = await db.one('SELECT * FROM assinantes WHERE cpf = $1', [cpf]);
    if (!s) {
      s = await db.one('INSERT INTO assinantes (nome, cpf, email, whatsapp, asaas_cliente_id) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [nome, cpf, email, texto(b.whatsapp, 30), texto(b.asaas_cliente_id, 60)]);
    }
    const a = await db.one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id,
        cep, rua, numero, complemento, bairro, cidade, uf, cor_diario_id, proxima_box_numero, meses_pagos, origem, observacoes, asaas_ambiente)
      VALUES ($1,'ativa',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'existente',$15,$16) RETURNING *`,
    [s.id, dia, valor, texto(b.asaas_assinatura_id, 60), cep, texto(b.rua, 160), texto(b.numero, 20), texto(b.complemento, 120),
      texto(b.bairro, 120), texto(b.cidade, 120), (texto(b.uf, 2) || '').toUpperCase(), b.cor_diario_id || null,
      ultimaBox + 1, mesesPagos, texto(b.observacoes, 2000), b.asaas_ambiente === 'producao' ? 'producao' : (b.asaas_ambiente === 'sandbox' ? 'sandbox' : (process.env.ASAAS_API_KEY ? 'producao' : 'sandbox'))]);
    for (let i = 0; i < membros.length; i++) {
      const m = membros[i];
      exigir(texto(m.nome), 'Preencha o nome de todos os membros.');
      await db.q('INSERT INTO membros (assinatura_id, nome, nascimento, genero, tipo, ordem) VALUES ($1,$2,$3,$4,$5,$6)',
        [a.id, texto(m.nome, 120), data(m.nascimento), ['feminino', 'masculino'].includes(m.genero) ? m.genero : 'nao_informado',
          i === 0 ? 'adulto' : i === 1 ? 'crianca' : 'extra', i]);
    }
    // Envios antigos: entram como Entregue, com a pesquisa encerrada.
    for (const e of Array.isArray(b.envios_antigos) ? b.envios_antigos : []) {
      const box = await db.one(`SELECT id FROM boxes WHERE id = $1`, [e.box_id || 0]);
      await db.q(`INSERT INTO envios (assinatura_id, box_id, status, pago_em, valor_pago, enviado_em, entregue_em, rastreio, logistica, antigo, pago_confirmado_em)
                  VALUES ($1,$2,'entregue',$3,$4,$5,$5,$6,$7,true,now())`,
      [a.id, box ? box.id : null, data(e.pago_em), numero(e.valor), data(e.enviado_em), texto(e.rastreio, 60), e.rastreio ? 'melhor_envio' : 'propria']);
    }
    return a;
  });
  res.json(out);
}));

// Corrigir um envio antigo (cadastrado à mão): box, datas, rastreio e a mensalidade paga a que ele corresponde.
// A próxima box da jornada é recalculada pelos envios já pagos, e os envios previstos são renumerados.
router.put('/assinaturas/:id/envios-antigos/:envioId', rota(async (req, res) => {
  const b = req.body;
  await tx(async (db) => {
    const a = await db.one('SELECT * FROM assinaturas WHERE id = $1 FOR UPDATE', [req.params.id]);
    exigir(a, 'Assinatura não encontrada.');
    const e = await db.one('SELECT * FROM envios WHERE id = $1 AND assinatura_id = $2', [req.params.envioId, a.id]);
    exigir(e && e.antigo, 'Só dá para editar aqui envios antigos (cadastrados à mão).');
    const box = await db.one('SELECT id, tipo, numero FROM boxes WHERE id = $1', [b.box_id || 0]);
    exigir(box, 'Escolha a box.');
    let cobrancaId = null;
    if (b.cobranca_id) {
      const c = await db.one(`SELECT id FROM cobrancas WHERE id = $1 AND assinatura_id = $2 AND situacao = 'paga'`, [b.cobranca_id, a.id]);
      exigir(c, 'Essa mensalidade não está paga ou não é desta assinatura.');
      const outro = await db.one('SELECT codigo FROM envios WHERE cobranca_id = $1 AND id <> $2', [c.id, e.id]);
      exigir(!outro, `Essa mensalidade já está ligada ao envio ${outro?.codigo}.`);
      cobrancaId = c.id;
    }
    await db.q(`UPDATE envios SET box_id = $1, pago_em = $2, enviado_em = $3, entregue_em = coalesce($3, entregue_em), rastreio = $4,
        logistica = CASE WHEN $4::text IS NULL THEN 'propria' ELSE 'melhor_envio' END, cobranca_id = $5, atualizado_em = now() WHERE id = $6`,
    [box.id, data(b.pago_em), data(b.enviado_em), texto(b.rastreio, 60), cobrancaId, e.id]);
    // Próxima da jornada = maior Box da jornada já paga (antiga ou com pagamento contado) + 1.
    const m = await db.one(`SELECT max(bx.numero) AS n FROM envios en JOIN boxes bx ON bx.id = en.box_id
      WHERE en.assinatura_id = $1 AND bx.tipo = 'jornada' AND en.status <> 'cancelada' AND (en.antigo OR en.pago_confirmado_em IS NOT NULL)`, [a.id]);
    await db.q('UPDATE assinaturas SET proxima_box_numero = $1, atualizado_em = now() WHERE id = $2', [(m?.n || 0) + 1, a.id]);
    await db.q(`DELETE FROM envios WHERE assinatura_id = $1 AND NOT antigo AND pago_confirmado_em IS NULL AND status = 'a_preparar' AND lote_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM cobrancas c WHERE c.id = envios.cobranca_id AND c.situacao = 'paga')`, [a.id]);
  });
  // Os envios previstos (ainda não pagos, na fila e fora de lote) são refeitos com a box certa: temática e jornada.
  await require('../../lib/envios').criarEnvios(req.params.id);
  res.json({ ok: true });
}));

// Mensalidade paga (ex.: antes do cadastro do assinante existente) que ainda não foi enviada: cria o envio dela.
// Os previstos livres são refeitos depois, para a jornada e o caderno seguirem a ordem certa.
router.post('/assinaturas/:id/cobrancas/:cobrancaId/gerar-envio', rota(async (req, res) => {
  await tx(async (db) => {
    const c = await db.one(`SELECT c.* FROM cobrancas c WHERE c.id = $1 AND c.assinatura_id = $2 FOR UPDATE`, [req.params.cobrancaId, req.params.id]);
    exigir(c, 'Mensalidade não encontrada.');
    exigir(c.situacao === 'paga' && c.pago_em, 'Só dá para criar envio de mensalidade paga.');
    exigir(!c.historica, 'Essa mensalidade é do histórico antigo (já conciliada).');
    const ja = await db.one('SELECT codigo FROM envios WHERE cobranca_id = $1', [c.id]);
    exigir(!ja, `Essa mensalidade já tem o envio ${ja?.codigo}.`);
    await db.q('UPDATE cobrancas SET gerar_envio = true WHERE id = $1', [c.id]);
    await db.q(`DELETE FROM envios WHERE assinatura_id = $1 AND NOT antigo AND pago_confirmado_em IS NULL AND status = 'a_preparar' AND lote_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM cobrancas x WHERE x.id = envios.cobranca_id AND x.situacao = 'paga')`, [req.params.id]);
  });
  await require('../../lib/envios').criarEnvios(req.params.id);
  const e = await one(`SELECT e.codigo, b.tipo, b.numero, b.nome, e.leva_diario FROM envios e LEFT JOIN boxes b ON b.id = e.box_id WHERE e.cobranca_id = $1`, [req.params.cobrancaId]);
  res.json({ ok: true, envio: e });
}));

module.exports = router;
