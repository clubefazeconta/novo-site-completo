// Fila de produção e lotes.
// Na fila: envios com pagamento confirmado que ainda não estão em um lote.
// Lote: envios da mesma box produzidos juntos; o progresso (checklists) fica salvo.
const express = require('express');
const { q, one, many, tx } = require('../../db');
const { rota, exigir, idade, texto, hojeISO, paginacao, soDigitos } = require('../../lib/util');
const { maisDiasUteis, FINANCEIRO_SQL, PAGO_SQL, cancelarEnvio } = require('../../lib/envios');

// Despacho só com pagamento confirmado. A box pode ser preparada antes, mas não sai.
const SEM_PAGAMENTO = 'pagamento ainda não confirmado';
const pagamentoOk = async (db, envioId) => !!(await db.one(`SELECT 1 FROM envios e WHERE e.id = $1 AND ${PAGO_SQL('e')}`, [envioId]));
const me = require('../../lib/melhorenvio');
const { dispararEmails } = require('../../lib/gatilhos-email');

// Previsão de entrega: conta a partir do dia útil seguinte ao da etiqueta (gerada à noite, a postagem é no outro dia),
// mais o prazo da transportadora em dias úteis.
const previsaoEntrega = (hoje, dias) => maisDiasUteis(maisDiasUteis(hoje, 1), dias);

const router = express.Router();

const rotuloBox = (b) => (!b || !b.box_id ? 'Box a definir' : b.box_tipo === 'tematica' ? b.box_nome : `Box ${b.box_numero}`);

// Criança até a véspera dos 14 anos, na data do pagamento. Sem data de nascimento, vale o tipo do cadastro.
const ehCrianca = (m, naData) => {
  const i = idade(m.nascimento, naData);
  return i === null ? m.tipo === 'crianca' : i < 14;
};

// Aniversários nos 30 dias depois do pagamento: nome, idade que vai fazer e a data.
function aniversarios(membros, pagoEm) {
  const ini = new Date(`${pagoEm}T12:00:00Z`);
  const fim = new Date(ini.getTime() + 30 * 864e5);
  const out = [];
  for (const m of membros) {
    if (!m.nascimento) continue;
    const [ano, mes, dia] = String(m.nascimento).slice(0, 10).split('-').map(Number);
    for (const y of [ini.getUTCFullYear(), ini.getUTCFullYear() + 1]) {
      const d = new Date(Date.UTC(y, mes - 1, dia, 12));
      if (d >= ini && d <= fim) {
        out.push({ nome: m.nome.split(' ')[0], genero: m.genero, faz: y - ano, data: d.toISOString().slice(0, 10), idade_atual: idade(m.nascimento, pagoEm) });
        break;
      }
    }
  }
  return out;
}

async function membrosPorAssinatura(ids) {
  if (!ids.length) return {};
  const rows = await many(`SELECT assinatura_id, nome, nascimento, genero, tipo FROM membros WHERE assinatura_id = ANY($1) ORDER BY ordem, id`, [ids]);
  const out = {};
  for (const r of rows) (out[r.assinatura_id] ||= []).push(r);
  return out;
}

const SEL_ENVIO = `e.*, ${FINANCEIRO_SQL('c', 'e')} AS financeiro, ${PAGO_SQL('e')} AS pode_despachar, a.codigo AS assinatura_codigo, a.assinante_id, s.nome AS assinante, s.whatsapp,
  a.rua, a.numero, a.complemento, a.bairro, a.cidade, a.uf, a.cep,
  b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, b.capitulo, b.atividade, b.checklist AS box_checklist,
  cd.nome AS cor_nome, cd.hex AS cor_hex,
  -- Foto da pesquisa da box anterior da mesma assinatura: vai impressa nesta box.
  (SELECT r.foto_id FROM respostas_pesquisa r WHERE r.foto_id IS NOT NULL AND r.envio_id = (
    SELECT ep.id FROM envios ep WHERE ep.assinatura_id = e.assinatura_id AND ep.id <> e.id AND (coalesce(ep.pago_em, ep.vencimento), ep.id) < (coalesce(e.pago_em, e.vencimento), e.id)
    ORDER BY coalesce(ep.pago_em, ep.vencimento) DESC, ep.id DESC LIMIT 1) ORDER BY r.id DESC LIMIT 1) AS foto_pesquisa_id`;
const FROM_ENVIO = `FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
  LEFT JOIN boxes b ON b.id = e.box_id LEFT JOIN cores_diario cd ON cd.id = e.cor_diario_id LEFT JOIN cobrancas c ON c.id = e.cobranca_id`;

// ---------- Na fila ----------
router.get('/fila', rota(async (req, res) => {
  const todos = await many(`SELECT ${SEL_ENVIO} ${FROM_ENVIO} WHERE e.status = 'a_preparar' AND e.lote_id IS NULL ORDER BY e.prazo, e.id`);
  const membros = await membrosPorAssinatura([...new Set(todos.map((e) => e.assinatura_id))]);
  const grupos = new Map();
  for (const e of todos) {
    const chave = e.box_id ? String(e.box_id) : 'definir';
    const g = grupos.get(chave) || { chave, rotulo: rotuloBox(e), n: 0, ordem: e.box_tipo === 'tematica' ? 1e6 : (e.box_numero ?? e.jornada_numero ?? 1e7) };
    g.n += 1;
    grupos.set(chave, g);
  }
  const filtro = req.query.box && req.query.box !== 'todas' ? String(req.query.box) : null;
  const itens = todos.filter((e) => !filtro || (e.box_id ? String(e.box_id) : 'definir') === filtro).map((e) => {
    const ms = membros[e.assinatura_id] || [];
    const pago = String(e.pago_em || e.vencimento || e.prazo).slice(0, 10);
    const criancas = ms.filter((m) => ehCrianca(m, pago)).length;
    return {
      id: e.id, codigo: e.codigo, prazo: e.prazo, pago_em: e.pago_em, vencimento: e.vencimento, financeiro: e.financeiro, ocorrencia: e.ocorrencia,
      assinante: e.assinante, assinatura_id: e.assinatura_id, assinatura: e.assinatura_codigo,
      adultos: ms.length - criancas, criancas, box_id: e.box_id, box: rotuloBox(e), jornada_numero: e.jornada_numero,
      diario: e.leva_diario ? (e.cor_nome || 'cor a definir') : null, aniversarios: aniversarios(ms, pago),
    };
  });
  res.json({ itens, total: todos.length, boxes: [...grupos.values()].sort((x, y) => x.ordem - y.ordem) });
}));

// ---------- Lotes ----------
router.post('/lotes', rota(async (req, res) => {
  const ids = (Array.isArray(req.body.envio_ids) ? req.body.envio_ids : []).map(Number).filter(Boolean);
  exigir(ids.length, 'Selecione pelo menos um envio.');
  const lote = await tx(async (db) => {
    const envios = await db.many(`SELECT id, box_id, status, lote_id FROM envios WHERE id = ANY($1) FOR UPDATE`, [ids]);
    exigir(envios.length === ids.length && envios.every((e) => e.status === 'a_preparar' && !e.lote_id),
      'Algum envio selecionado já saiu da fila. Atualize a página.');
    exigir(envios.every((e) => e.box_id), 'Tem envio com "Box a definir". Cadastre a box em Boxes antes de criar o lote.');
    exigir(new Set(envios.map((e) => e.box_id)).size === 1, 'O lote é de uma box só. Filtre pela box e selecione de novo.');
    const l = await db.one('INSERT INTO lotes (box_id) VALUES ($1) RETURNING *', [envios[0].box_id]);
    await db.q(`UPDATE envios SET lote_id = $1, status = 'em_producao', atualizado_em = now() WHERE id = ANY($2)`, [l.id, ids]);
    return l;
  });
  res.json(lote);
}));

const EMBALADO = `e.status IN ('embalado', 'enviado', 'entregue')`;

router.get('/lotes', rota(async (req, res) => {
  const lotes = await many(`SELECT l.id, l.codigo, l.criado_em, b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, l.box_id,
      count(e.id)::int AS total, count(e.id) FILTER (WHERE ${EMBALADO})::int AS embalados,
      min(e.prazo) FILTER (WHERE NOT (${EMBALADO})) AS prazo_aberto
    FROM lotes l LEFT JOIN boxes b ON b.id = l.box_id LEFT JOIN envios e ON e.lote_id = l.id
    WHERE l.fechado_em IS NULL GROUP BY l.id, b.id ORDER BY l.criado_em DESC`);
  res.json(lotes.map((l) => ({ ...l, box: rotuloBox(l) })));
}));

// Lote vazio (os envios saíram dele, ex.: cancelados): pode ser excluído. Lote com envio não.
router.delete('/lotes/:id', rota(async (req, res) => {
  const r = await one(`DELETE FROM lotes l WHERE l.id = $1 AND l.fechado_em IS NULL AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.lote_id = l.id) RETURNING id`, [req.params.id]);
  exigir(r, 'Só dá para excluir um lote em andamento que não tem nenhum envio.');
  res.json({ ok: true });
}));

async function itensChecklist(box) {
  const emb = await many('SELECT id, item FROM checklist_embalagem ORDER BY ordem, id');
  return {
    atividade: (Array.isArray(box?.box_checklist) ? box.box_checklist : []).map((t) => ({ chave: `a:${t}`, item: t })),
    embalagem: emb.map((x) => ({ chave: `e:${x.id}`, item: x.item })),
  };
}

// Itens do "Importante" de cada envio (aniversários, diário, brinde): também são marcados ao embalar.
function importantes(e, ms) {
  const pago = String(e.pago_em || e.vencimento || e.prazo).slice(0, 10);
  const out = aniversarios(ms, pago).map((a) => ({ chave: `i:aniv:${a.nome}:${a.data}`, tipo: 'aniversario', ...a }));
  if (e.leva_diario) out.push({ chave: 'i:diario', tipo: 'diario', nome: e.cor_nome || 'cor a definir', hex: e.cor_hex || null });
  if (e.brinde) out.push({ chave: 'i:brinde', tipo: 'brinde', frase: e.brinde.frase || null });
  if (e.foto_pesquisa_id) out.push({ chave: 'i:foto', tipo: 'foto', foto_id: Number(e.foto_pesquisa_id) });
  return out;
}

const completo = (checklist, itens, imp = []) => [...itens.atividade, ...itens.embalagem, ...imp].every((i) => checklist?.[i.chave]);

// Envio com os dados para os itens do "Importante".
async function envioParaChecklist(db, id) {
  const e = await db.one(`SELECT e.*, b.checklist AS box_checklist, cd.nome AS cor_nome, cd.hex AS cor_hex,
    (SELECT r.foto_id FROM respostas_pesquisa r WHERE r.foto_id IS NOT NULL AND r.envio_id = (
    SELECT ep.id FROM envios ep WHERE ep.assinatura_id = e.assinatura_id AND ep.id <> e.id AND (coalesce(ep.pago_em, ep.vencimento), ep.id) < (coalesce(e.pago_em, e.vencimento), e.id)
    ORDER BY coalesce(ep.pago_em, ep.vencimento) DESC, ep.id DESC LIMIT 1) ORDER BY r.id DESC LIMIT 1) AS foto_pesquisa_id FROM envios e
    LEFT JOIN boxes b ON b.id = e.box_id LEFT JOIN cores_diario cd ON cd.id = e.cor_diario_id WHERE e.id = $1 FOR UPDATE OF e`, [id]);
  if (!e) return null;
  e.membros = await db.many('SELECT nome, nascimento, genero, tipo FROM membros WHERE assinatura_id = $1 ORDER BY ordem, id', [e.assinatura_id]);
  return e;
}

router.get('/lotes/:id', rota(async (req, res) => {
  const l = await one(`SELECT l.*, b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, b.capitulo, b.atividade, b.checklist AS box_checklist
    FROM lotes l LEFT JOIN boxes b ON b.id = l.box_id WHERE l.id = $1`, [req.params.id]);
  exigir(l, 'Lote não encontrado.');
  const envios = await many(`SELECT ${SEL_ENVIO} ${FROM_ENVIO} WHERE e.lote_id = $1 ORDER BY e.prazo, e.id`, [l.id]);
  const membros = await membrosPorAssinatura([...new Set(envios.map((e) => e.assinatura_id))]);
  const itens = await itensChecklist(l);
  const resumo = { atividades: envios.length, kits: { f: 0, m: 0, n: 0, adultos: 0, criancas: 0 }, diarios: {}, fotos: 0, aniversarios: 0, aniv: { f: 0, m: 0, n: 0, adultos: 0, criancas: 0 }, brindes: 0 };
  const lista = envios.map((e) => {
    const ms = membros[e.assinatura_id] || [];
    const pago = String(e.pago_em || e.vencimento || e.prazo).slice(0, 10);
    for (const m of ms) {
      resumo.kits[m.genero === 'feminino' ? 'f' : m.genero === 'masculino' ? 'm' : 'n'] += 1;
      resumo.kits[ehCrianca(m, pago) ? 'criancas' : 'adultos'] += 1;
    }
    if (e.leva_diario) resumo.diarios[e.cor_nome || 'cor a definir'] = (resumo.diarios[e.cor_nome || 'cor a definir'] || 0) + 1;
    const imp = importantes(e, ms);
    for (const a of imp.filter((i) => i.tipo === 'aniversario')) {
      resumo.aniversarios += 1;
      resumo.aniv[a.genero === 'feminino' ? 'f' : a.genero === 'masculino' ? 'm' : 'n'] += 1;
      resumo.aniv[a.idade_atual !== null && a.idade_atual < 14 ? 'criancas' : 'adultos'] += 1;
    }
    if (e.brinde) resumo.brindes += 1;
    if (e.foto_pesquisa_id) resumo.fotos += 1;
    return {
      id: e.id, codigo: e.codigo, assinante: e.assinante, assinatura: e.assinatura_codigo, assinatura_id: e.assinatura_id, prazo: e.prazo, pago_em: e.pago_em, status: e.status,
      vencimento: e.vencimento, financeiro: e.financeiro, pode_despachar: e.pode_despachar, ocorrencia: e.ocorrencia,
      membros: ms.map((m) => ({ nome: m.nome, idade: idade(m.nascimento, pago), genero: m.genero, tipo: m.tipo })),
      importantes: imp,
      endereco: { rua: e.rua, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf, cep: e.cep },
      checklist: e.checklist || {}, logistica: e.logistica, entregador: e.entregador, rastreio: e.rastreio,
      whatsapp: e.whatsapp, etiqueta_gerada_em: e.etiqueta_gerada_em, enviado_em: e.enviado_em, previsao_entrega: e.previsao_entrega,
      me_servico_id: e.me_servico_id, me_servico: e.me_servico, me_valor: e.me_valor, me_prazo_dias: e.me_prazo_dias, me_status: e.me_status, me_erro: e.me_erro, me_pedido: e.me_etiqueta_id,
    };
  });
  res.json({
    id: l.id, codigo: l.codigo, criado_em: l.criado_em, fechado_em: l.fechado_em,
    box: { rotulo: rotuloBox(l), capitulo: l.capitulo, atividade: l.atividade },
    itens, resumo, envios: lista,
    box_checklist: Array.isArray(l.box_checklist) ? l.box_checklist : [],
    melhor_envio: me.configurado(),
    pontos_postagem: (await one(`SELECT valor FROM configuracoes WHERE chave = 'pontos_postagem'`))?.valor || {},
    remetente: (await one(`SELECT valor FROM configuracoes WHERE chave = 'remetente'`))?.valor || null,
  });
}));

// Marca ou desmarca um item (checklists ou "Importante"). Com tudo marcado, o envio fica Embalado.
router.put('/envios/:id/checklist', rota(async (req, res) => {
  const chave = String(req.body.chave || '').slice(0, 200);
  exigir(/^[aei]:/.test(chave), 'Item inválido.');
  const r = await tx(async (db) => {
    const e = await envioParaChecklist(db, req.params.id);
    exigir(e && e.lote_id, 'Envio não encontrado em um lote.');
    exigir(['em_producao', 'embalado'].includes(e.status), 'Esse envio já foi despachado.');
    const checklist = { ...(e.checklist || {}) };
    if (req.body.marcado) checklist[chave] = true; else delete checklist[chave];
    const status = completo(checklist, await itensChecklist(e), importantes(e, e.membros)) ? 'embalado' : 'em_producao';
    await db.q(`UPDATE envios SET checklist = $1, status = $2, embalado_em = CASE WHEN $2 = 'embalado' THEN coalesce(embalado_em, now()) END, atualizado_em = now() WHERE id = $3`, [checklist, status, e.id]);
    return { status, checklist };
  });
  res.json(r);
}));

// Marcar como embalados: marca todos os itens (checklists e "Importante") dos envios selecionados.
router.post('/lotes/:id/embalar', rota(async (req, res) => {
  const ids = (Array.isArray(req.body.envio_ids) ? req.body.envio_ids : []).map(Number).filter(Boolean);
  exigir(ids.length, 'Selecione pelo menos um envio.');
  const l = await one('SELECT id FROM lotes WHERE id = $1', [req.params.id]);
  exigir(l, 'Lote não encontrado.');
  const n = await tx(async (db) => {
    let feitos = 0;
    for (const id of ids) {
      const e = await envioParaChecklist(db, id);
      if (!e || e.lote_id !== l.id || !['em_producao', 'embalado'].includes(e.status)) continue;
      const itens = await itensChecklist(e);
      const cheio = Object.fromEntries([...itens.atividade, ...itens.embalagem, ...importantes(e, e.membros)].map((i) => [i.chave, true]));
      await db.q(`UPDATE envios SET checklist = $1, status = 'embalado', embalado_em = coalesce(embalado_em, now()), atualizado_em = now() WHERE id = $2`, [cheio, e.id]);
      feitos += 1;
    }
    return feitos;
  });
  res.json({ ok: true, embalados: n });
}));

// Tirar do lote: o envio volta para a fila e entra num próximo lote. Lote vazio é apagado.
router.post('/envios/:id/tirar', rota(async (req, res) => {
  const r = await tx(async (db) => {
    const e = await db.one('SELECT id, lote_id, status FROM envios WHERE id = $1 FOR UPDATE', [req.params.id]);
    exigir(e && e.lote_id, 'Envio não encontrado em um lote.');
    exigir(['em_producao', 'embalado'].includes(e.status), 'Esse envio já foi despachado.');
    await db.q(`UPDATE envios SET lote_id = NULL, status = 'a_preparar', checklist = '{}', embalado_em = NULL, atualizado_em = now() WHERE id = $1`, [e.id]);
    const resta = await db.one('SELECT count(*)::int AS n FROM envios WHERE lote_id = $1', [e.lote_id]);
    if (!resta.n) await db.q('DELETE FROM lotes WHERE id = $1', [e.lote_id]);
    return { lote_apagado: !resta.n };
  });
  res.json(r);
}));

// ---------- Envio (logística própria) ----------
// Escolha da logística, guardada antes de gerar a etiqueta.
router.put('/envios/:id/logistica', rota(async (req, res) => {
  const logistica = ['propria', 'melhor_envio'].includes(req.body.logistica) ? req.body.logistica : null;
  const s = req.body.servico || {};
  const r = await one(`UPDATE envios SET logistica = $1, entregador = $2, me_servico_id = $3, me_servico = $4, me_valor = $5, me_prazo_dias = $6, atualizado_em = now()
    WHERE id = $7 AND status IN ('em_producao', 'embalado') RETURNING id`,
  [logistica, texto(req.body.entregador, 80), logistica === 'melhor_envio' ? parseInt(s.id, 10) || null : null,
    logistica === 'melhor_envio' ? texto(s.nome, 120) : null, logistica === 'melhor_envio' ? Number(s.preco) || null : null,
    logistica === 'melhor_envio' ? parseInt(s.prazo, 10) || null : null, req.params.id]);
  exigir(r, 'Esse envio já foi despachado.');
  res.json({ ok: true });
}));

// ---------- Melhor Envio ----------
async function dadosMe(db, envioId) {
  const e = await db.one(`SELECT e.*, a.rua, a.numero, a.complemento, a.bairro, a.cidade, a.uf, a.cep,
      s.nome AS assinante, s.whatsapp, s.email AS assinante_email, s.cpf,
      b.comprimento_cm, b.largura_cm, b.altura_cm, b.peso_kg, b.peso_extra_membro_kg,
      (SELECT count(*) FROM membros m WHERE m.assinatura_id = a.id)::int AS n_membros
    FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    LEFT JOIN boxes b ON b.id = e.box_id WHERE e.id = $1`, [envioId]);
  exigir(e, 'Envio não encontrado.');
  const rem = (await db.one(`SELECT valor FROM configuracoes WHERE chave = 'remetente'`))?.valor || {};
  const cfgEnvio = (await db.one(`SELECT valor FROM configuracoes WHERE chave = 'envio'`))?.valor || {};
  exigir(e.comprimento_cm && e.largura_cm && e.altura_cm && e.peso_kg, 'A box deste envio está sem medidas ou peso. Preencha em Boxes.');
  exigir(rem.cep && String(rem.cep).length === 8, 'Preencha o CEP do remetente em Configurações › Envios.');
  exigir(e.cep, 'A assinatura está sem CEP.');
  const volume = {
    width: Math.ceil(Number(e.largura_cm)), height: Math.ceil(Number(e.altura_cm)), length: Math.ceil(Number(e.comprimento_cm)),
    weight: Math.round((Number(e.peso_kg) + Number(e.peso_extra_membro_kg || 0) * Math.max(0, e.n_membros - 2)) * 1000) / 1000,
  };
  return { e, rem, seguro: Number(cfgEnvio.seguro) || 90, item: cfgEnvio.item || 'Faz e Conta', ocultos: cfgEnvio.servicos_ocultos || [1, 2], volume };
}

// Cotação: todos os fretes que vierem, menos os ocultos (PAC e SEDEX), do mais barato para o mais caro.
router.post('/envios/:id/cotacao', rota(async (req, res) => {
  const { e, rem, seguro, ocultos, volume } = await dadosMe({ one }, req.params.id);
  const r = await me.chamar('POST', '/shipment/calculate', {
    from: { postal_code: String(rem.cep) },
    to: { postal_code: String(e.cep) },
    products: [{ id: e.codigo, ...volume, insurance_value: seguro, quantity: 1 }],
    options: { receipt: false, own_hand: false },
  }, rem.email);
  const opcoes = (Array.isArray(r) ? r : []).filter((o) => !o.error && !ocultos.includes(o.id) && (o.custom_price ?? o.price))
    .map((o) => ({ id: o.id, nome: `${o.company?.name || ''} ${o.name || ''}`.trim(), preco: Number(o.custom_price ?? o.price),
      prazo: o.custom_delivery_time ?? o.delivery_time, empresa: o.company?.name || '', foto: o.company?.picture || null }))
    .sort((x, y) => x.preco - y.preco);
  res.json({ opcoes, volume });
}));

// Gera a etiqueta no Melhor Envio: carrinho → compra (saldo da carteira) → geração. Se parar no meio, tenta de novo do ponto onde parou.
async function etiquetaMe(envioId) {
  exigir(await pagamentoOk({ one }, envioId), 'O pagamento dessa mensalidade ainda não foi confirmado. A etiqueta só sai depois do pagamento.');
  const { e, rem, seguro, item, volume } = await dadosMe({ one }, envioId);
  exigir(e.me_servico_id, 'Escolha um frete do Melhor Envio.');
  exigir(rem.documento && rem.telefone && rem.email && rem.bairro, 'Preencha CPF, telefone, e-mail e bairro do remetente em Configurações › Envios.');
  let pedido = e.me_etiqueta_id;
  try {
    if (!pedido) {
      const so = (v) => String(v || '').replace(/\D/g, '');
      const pessoa = (p) => ({ ...p, country_id: 'BR' });
      const c = await me.chamar('POST', '/cart', {
        service: e.me_servico_id,
        from: pessoa({ name: rem.nome, phone: so(rem.telefone), email: rem.email, document: so(rem.documento).length === 11 ? so(rem.documento) : undefined,
          company_document: so(rem.documento).length === 14 ? so(rem.documento) : undefined, state_register: so(rem.documento).length === 14 ? 'ISENTO' : undefined,
          address: rem.rua, complement: rem.complemento || undefined, number: rem.numero, district: rem.bairro, city: rem.cidade, postal_code: so(rem.cep), state_abbr: rem.uf }),
        to: pessoa({ name: e.assinante, phone: so(e.whatsapp).replace(/^55(?=\d{10,11}$)/, ''), email: e.assinante_email, document: so(e.cpf),
          address: e.rua, complement: e.complemento || undefined, number: e.numero, district: e.bairro, city: e.cidade, postal_code: so(e.cep), state_abbr: e.uf }),
        products: [{ name: item, quantity: '1', unitary_value: seguro.toFixed(2) }],
        volumes: [volume],
        options: { insurance_value: seguro, receipt: false, own_hand: false, reverse: false, non_commercial: true, platform: 'Painel Faz&Conta', tags: [{ tag: e.codigo, url: null }] },
      }, rem.email);
      pedido = c.id;
      await q(`UPDATE envios SET me_etiqueta_id = $1, me_status = 'no carrinho', me_erro = NULL, me_valor = coalesce($2, me_valor) WHERE id = $3`, [pedido, c.price ? Number(c.price) : null, e.id]);
    }
    try {
      await me.chamar('POST', '/shipment/checkout', { orders: [pedido] }, rem.email);
    } catch (err) {
      if (!(err.statusMe === 422 && /pag/i.test(err.message))) throw err; // já estava pago: segue
    }
    await q(`UPDATE envios SET me_status = 'pago' WHERE id = $1`, [e.id]);
    await me.chamar('POST', '/shipment/generate', { orders: [pedido] }, rem.email);
  } catch (err) {
    await q('UPDATE envios SET me_erro = $1 WHERE id = $2', [String(err.message).slice(0, 500), e.id]);
    throw err;
  }
  return { e, pedido };
}

// Fecha o lote quando todos os envios já têm etiqueta (enviados ou entregues).
async function fecharLoteSePronto(db, loteId) {
  const r = await db.one(`SELECT count(*) FILTER (WHERE status NOT IN ('enviado', 'entregue'))::int AS abertos, count(*)::int AS total FROM envios WHERE lote_id = $1`, [loteId]);
  if (r.total && !r.abertos) await db.q('UPDATE lotes SET fechado_em = now() WHERE id = $1 AND fechado_em IS NULL', [loteId]);
  return r.total && !r.abertos;
}

// Gerar etiqueta: o envio passa a Enviado. Logística própria: previsão = envio + 2 dias úteis.
router.post('/envios/:id/etiqueta', rota(async (req, res) => {
  const r = await tx(async (db) => {
    const e = await db.one('SELECT * FROM envios WHERE id = $1 FOR UPDATE', [req.params.id]);
    exigir(e && e.lote_id, 'Envio não encontrado em um lote.');
    exigir(e.status === 'embalado', e.status === 'em_producao' ? 'Termine os checklists antes de gerar a etiqueta.' : 'A etiqueta desse envio já foi gerada.');
    exigir(await pagamentoOk(db, e.id), 'O pagamento dessa mensalidade ainda não foi confirmado. A box pode ficar preparada, mas só sai depois do pagamento.');
    const entregador = texto(req.body.entregador, 80) || e.entregador;
    exigir(['propria', 'melhor_envio'].includes(req.body.logistica), 'Escolha a forma de envio.');
    if (req.body.logistica === 'melhor_envio') return { melhor_envio: true };
    exigir(entregador, 'Escreva o nome do motoboy ou da transportadora.');
    const hoje = hojeISO();
    await db.q(`UPDATE envios SET logistica = 'propria', entregador = $1, etiqueta_gerada_em = now(), status = 'enviado',
        enviado_em = $2, previsao_entrega = $3, atualizado_em = now() WHERE id = $4`, [entregador, hoje, previsaoEntrega(hoje, 2), e.id]);
    return { lote_fechado: await fecharLoteSePronto(db, e.lote_id) };
  });
  if (!r.melhor_envio) { dispararEmails(); return res.json(r); }
  // Melhor Envio: fora da transação (chamadas externas). Débito no saldo da carteira.
  res.json({ lote_fechado: await gerarMe(req.params.id) });
  dispararEmails();
}));

async function gerarMe(envioId) {
  const { e } = await etiquetaMe(envioId);
  const hoje = hojeISO();
  return tx(async (db) => {
    await db.q(`UPDATE envios SET logistica = 'melhor_envio', etiqueta_gerada_em = now(), status = 'enviado', me_status = 'gerada', me_erro = NULL,
        enviado_em = $1, previsao_entrega = $2, atualizado_em = now() WHERE id = $3`, [hoje, previsaoEntrega(hoje, Math.max(1, Number(e.me_prazo_dias) || 5)), e.id]);
    return fecharLoteSePronto(db, e.lote_id);
  });
}

// Gerar etiquetas em massa: os embalados selecionados, cada um pela forma escolhida no cartão
// (frete do Melhor Envio ou logística própria). Os que não estão prontos ficam de fora, com o motivo.
router.post('/lotes/:id/gerar-etiquetas', rota(async (req, res) => {
  const ids = (Array.isArray(req.body.envio_ids) ? req.body.envio_ids : []).map(Number).filter(Boolean);
  exigir(ids.length, 'Selecione pelo menos um envio.');
  const nome = texto(req.body.entregador, 80);
  const envios = await many('SELECT * FROM envios WHERE lote_id = $1 AND id = ANY($2) ORDER BY prazo, id', [req.params.id, ids]);
  const out = { geradas: [], puladas: [], erros: [], lote_fechado: false };
  const hoje = hojeISO();
  for (const e of envios) {
    if (e.status !== 'embalado') { if (e.status === 'em_producao') out.puladas.push({ codigo: e.codigo, motivo: 'ainda não está embalado' }); continue; }
    if (!(await pagamentoOk({ one }, e.id))) { out.puladas.push({ codigo: e.codigo, motivo: SEM_PAGAMENTO }); continue; }
    if (e.logistica === 'melhor_envio' && e.me_servico_id) {
      try { out.lote_fechado = await gerarMe(e.id) || out.lote_fechado; out.geradas.push(e.id); } catch (err) { out.erros.push({ codigo: e.codigo, motivo: err.message }); }
    } else if (e.logistica === 'propria' && (nome || e.entregador)) {
      out.lote_fechado = await tx(async (db) => {
        await db.q(`UPDATE envios SET entregador = $1, etiqueta_gerada_em = now(), status = 'enviado', enviado_em = $2, previsao_entrega = $3, atualizado_em = now()
          WHERE id = $4 AND status = 'embalado'`, [nome || e.entregador, hoje, previsaoEntrega(hoje, 2), e.id]);
        return fecharLoteSePronto(db, e.lote_id);
      }) || out.lote_fechado;
      out.geradas.push(e.id);
    } else {
      out.puladas.push({ codigo: e.codigo, motivo: e.logistica === 'propria' ? 'sem o nome do motoboy' : 'sem forma de envio escolhida' });
    }
  }
  res.json(out);
  dispararEmails();
}));

// Link para imprimir as etiquetas do Melhor Envio (no formato deles).
router.post('/melhor-envio/imprimir', rota(async (req, res) => {
  const ids = (Array.isArray(req.body.envio_ids) ? req.body.envio_ids : []).map(Number).filter(Boolean);
  const pedidos = (await many(`SELECT me_etiqueta_id FROM envios WHERE id = ANY($1) AND logistica = 'melhor_envio' AND me_etiqueta_id IS NOT NULL
    AND status IN ('enviado', 'entregue')`, [ids])).map((x) => x.me_etiqueta_id);
  exigir(pedidos.length, 'Nenhuma etiqueta do Melhor Envio gerada entre os selecionados.');
  const rem = (await one(`SELECT valor FROM configuracoes WHERE chave = 'remetente'`))?.valor || {};
  const r = await me.chamar('POST', '/shipment/print', { orders: pedidos, mode: 'private' }, rem.email);
  exigir(r?.url, 'O Melhor Envio não devolveu o link da etiqueta. Tente de novo em alguns segundos.');
  res.json({ url: r.url });
}));

// Rastreio: atualiza código, postagem e entrega dos envios do Melhor Envio.
async function atualizarRastreioMe() {
  if (!me.configurado()) return 0;
  const todos = await many(`SELECT id, me_etiqueta_id FROM envios WHERE logistica = 'melhor_envio' AND status = 'enviado' AND me_etiqueta_id IS NOT NULL ORDER BY id`);
  if (!todos.length) return 0;
  const rem = (await one(`SELECT valor FROM configuracoes WHERE chave = 'remetente'`))?.valor || {};
  let n = 0;
  // Uma chamada para cada 100 envios.
  for (let i = 0; i < todos.length; i += 100) {
    const envios = todos.slice(i, i + 100);
    const r = await me.chamar('POST', '/shipment/tracking', { orders: envios.map((x) => x.me_etiqueta_id) }, rem.email);
    for (const x of envios) {
      const t = r?.[x.me_etiqueta_id];
      if (!t) continue;
      const entregue = t.delivered_at ? String(t.delivered_at).slice(0, 10) : null;
      await q(`UPDATE envios SET rastreio = coalesce($1, rastreio), me_status = coalesce($2, me_status),
          status = CASE WHEN $3::date IS NOT NULL THEN 'entregue' ELSE status END, entregue_em = coalesce($3::date, entregue_em), atualizado_em = now()
        WHERE id = $4`, [t.tracking || t.melhorenvio_tracking || null, t.status || null, entregue, x.id]);
      n += 1;
    }
  }
  if (n) dispararEmails();
  return n;
}

router.post('/melhor-envio/rastreio', rota(async (req, res) => {
  res.json({ atualizados: await atualizarRastreioMe() });
}));

// Etiquetas em lote: gera a etiqueta dos selecionados que estão embalados (logística própria) e devolve quais imprimir.
// Os que já têm etiqueta da logística própria entram só na impressão.
router.post('/lotes/:id/etiquetas', rota(async (req, res) => {
  const ids = (Array.isArray(req.body.envio_ids) ? req.body.envio_ids : []).map(Number).filter(Boolean);
  exigir(ids.length, 'Selecione pelo menos um envio.');
  const nome = texto(req.body.entregador, 80);
  const r = await tx(async (db) => {
    const envios = await db.many('SELECT * FROM envios WHERE lote_id = $1 AND id = ANY($2) ORDER BY prazo, id FOR UPDATE', [req.params.id, ids]);
    const hoje = hojeISO();
    const out = { geradas: [], imprimir: [], puladas: [] };
    for (const e of envios) {
      if (['enviado', 'entregue'].includes(e.status)) {
        if (e.logistica === 'propria') out.imprimir.push(e.id); else out.puladas.push({ codigo: e.codigo, motivo: 'vai pelo Melhor Envio' });
        continue;
      }
      if (e.status !== 'embalado') { out.puladas.push({ codigo: e.codigo, motivo: 'ainda não está embalado' }); continue; }
      if (!(await pagamentoOk(db, e.id))) { out.puladas.push({ codigo: e.codigo, motivo: SEM_PAGAMENTO }); continue; }
      if (e.logistica === 'melhor_envio') { out.puladas.push({ codigo: e.codigo, motivo: 'frete do Melhor Envio: gere no cartão do envio' }); continue; }
      const entregador = nome || e.entregador;
      if (!entregador) { out.puladas.push({ codigo: e.codigo, motivo: 'sem o nome do motoboy ou da transportadora' }); continue; }
      await db.q(`UPDATE envios SET logistica = 'propria', entregador = $1, etiqueta_gerada_em = now(), status = 'enviado',
          enviado_em = $2, previsao_entrega = $3, atualizado_em = now() WHERE id = $4`, [entregador, hoje, previsaoEntrega(hoje, 2), e.id]);
      out.geradas.push(e.id);
      out.imprimir.push(e.id);
    }
    out.lote_fechado = await fecharLoteSePronto(db, Number(req.params.id));
    return out;
  });
  res.json(r);
}));

// Desfazer a etiqueta (gerada por engano): o envio volta a Embalado e o lote reabre.
router.post('/envios/:id/desfazer-etiqueta', rota(async (req, res) => {
  await tx(async (db) => {
    const e = await db.one('SELECT * FROM envios WHERE id = $1 FOR UPDATE', [req.params.id]);
    exigir(e && e.status === 'enviado' && e.logistica === 'propria', 'Só dá para desfazer a etiqueta de um envio da logística própria ainda não entregue.');
    await db.q(`UPDATE envios SET status = 'embalado', etiqueta_gerada_em = NULL, enviado_em = NULL, previsao_entrega = NULL, atualizado_em = now() WHERE id = $1`, [e.id]);
    if (e.lote_id) await db.q('UPDATE lotes SET fechado_em = NULL WHERE id = $1', [e.lote_id]);
  });
  res.json({ ok: true });
}));

// Logística própria: marcar como Entregue na mão (antes da data da previsão).
router.post('/envios/:id/entregue', rota(async (req, res) => {
  const r = await one(`UPDATE envios SET status = 'entregue', entregue_em = $1, atualizado_em = now()
    WHERE id = $2 AND status = 'enviado' AND logistica = 'propria' RETURNING id`, [hojeISO(), req.params.id]);
  exigir(r, 'Só dá para marcar como entregue um envio da logística própria que está a caminho.');
  require('../../lib/gatilhos-email').dispararEmails();
  res.json({ ok: true });
}));

// Logística própria: na data da previsão, vira Entregue.
async function marcarEntreguesPropria() {
  await q(`UPDATE envios SET status = 'entregue', entregue_em = previsao_entrega, atualizado_em = now()
    WHERE status = 'enviado' AND logistica = 'propria' AND previsao_entrega <= $1`, [hojeISO()]);
}

// ---------- Tela Envios ----------
// Abas: preparo (ainda não saiu), caminho, histórico e todos. Filtros financeiro e operacional combinam entre si.
const OPERACIONAL = ['a_preparar', 'em_producao', 'embalado', 'enviado', 'entregue', 'cancelada'];
const FINANCEIRO = ['aguardando', 'atraso', 'confirmado', 'recusado', 'estornado'];
router.get('/envios', rota(async (req, res) => {
  await marcarEntreguesPropria();
  const aba = ['historico', 'caminho', 'todos'].includes(req.query.aba) ? req.query.aba : 'preparo';
  const params = [];
  const WHERE_ABA = {
    preparo: `e.status IN ('a_preparar', 'em_producao', 'embalado')`,
    caminho: `e.status = 'enviado'`,
    historico: `e.status = 'entregue' AND NOT e.antigo`,
    todos: 'true',
  };
  let where = WHERE_ABA[aba];
  const fin = FINANCEIRO.includes(req.query.fin) ? req.query.fin : null;
  const op = req.query.op === 'liberado' || req.query.op === 'ocorrencia' || OPERACIONAL.includes(req.query.op) ? req.query.op : null;
  if (fin) { params.push(fin); where += ` AND ${FINANCEIRO_SQL('c', 'e')} = $${params.length}`; }
  if (op === 'liberado') where += ` AND e.status = 'a_preparar' AND ${PAGO_SQL('e')}`;
  else if (op === 'ocorrencia') where += ' AND e.ocorrencia IS NOT NULL';
  else if (op) { params.push(op); where += ` AND e.status = $${params.length}`; }
  const busca = texto(req.query.busca, 100);
  if (busca) {
    const n = params.length;
    params.push(`%${busca}%`, busca.toUpperCase(), soDigitos(busca) ? `#${soDigitos(busca)}` : '-');
    where += ` AND (s.nome ILIKE $${n + 1} OR upper(e.rastreio) = $${n + 2} OR upper(a.codigo) = $${n + 2} OR e.codigo = $${n + 3} OR upper(e.codigo) = $${n + 2} OR e.entregador ILIKE $${n + 1})`;
  }
  const FROM = `FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id LEFT JOIN cobrancas c ON c.id = e.cobranca_id`;
  const { limite, offset } = paginacao(req);
  const total = (await one(`SELECT count(*)::int AS n ${FROM} WHERE ${where}`, params)).n;
  // Preparo: pela proximidade do vencimento (padrão) ou pelo prazo de postagem.
  const porPrazo = req.query.ordem === 'prazo';
  const ordem = {
    preparo: porPrazo ? 'e.prazo, e.id' : 'coalesce(e.vencimento, e.pago_em), e.prazo, e.id',
    caminho: `(e.previsao_entrega < '${hojeISO()}') DESC, e.previsao_entrega, e.id`,
    historico: 'e.entregue_em DESC, e.id DESC',
    todos: porPrazo ? 'e.prazo DESC NULLS LAST, e.id DESC' : 'coalesce(e.enviado_em, e.vencimento, e.pago_em) DESC NULLS LAST, e.id DESC',
  }[aba];
  const itens = await many(`SELECT e.id, e.codigo, e.status, e.pago_em, e.vencimento, e.prazo, e.lote_id, lo.codigo AS lote, e.enviado_em, e.entregue_em, e.previsao_entrega,
      e.logistica, e.rastreio, e.entregador, e.me_servico, e.leva_diario, e.ocorrencia, cd.nome AS cor_nome,
      ${FINANCEIRO_SQL('c', 'e')} AS financeiro, ${PAGO_SQL('e')} AS pode_despachar, c.valor_cheio, c.link_fatura,
      (SELECT count(*) FROM membros m WHERE m.assinatura_id = a.id)::int AS membros,
      a.id AS assinatura_id, a.codigo AS assinatura, a.assinante_id, s.nome AS assinante,
      b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, e.box_id, e.jornada_numero
    ${FROM} LEFT JOIN boxes b ON b.id = e.box_id LEFT JOIN lotes lo ON lo.id = e.lote_id LEFT JOIN cores_diario cd ON cd.id = e.cor_diario_id
    WHERE ${where} ORDER BY ${ordem} LIMIT ${limite} OFFSET ${offset}`, params);
  const cont = await one(`SELECT count(*) FILTER (WHERE status = 'enviado')::int AS caminho,
      count(*) FILTER (WHERE status IN ('a_preparar', 'em_producao', 'embalado'))::int AS preparo FROM envios`);
  res.json({ itens: itens.map((e) => ({ ...e, box: rotuloBox(e) })), total, caminho: cont.caminho, preparo: cont.preparo });
}));

// Cancelar um envio que ainda não saiu (ex.: pagamento estornado ou recusado e a família não vai seguir).
router.post('/envios/:id/cancelar', rota(async (req, res) => {
  res.json(await cancelarEnvio(req.params.id));
}));

// Ocorrência revisada pela equipe: some do destaque.
router.post('/envios/:id/ocorrencia/resolver', rota(async (req, res) => {
  await q('UPDATE envios SET ocorrencia = NULL, atualizado_em = now() WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
module.exports.marcarEntreguesPropria = marcarEntreguesPropria;
module.exports.atualizarRastreioMe = atualizarRastreioMe;
