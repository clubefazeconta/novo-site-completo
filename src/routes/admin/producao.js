// Fila de produção e lotes.
// Na fila: envios com pagamento confirmado que ainda não estão em um lote.
// Lote: envios da mesma box produzidos juntos; o progresso (checklists) fica salvo.
const express = require('express');
const { q, one, many, tx } = require('../../db');
const { rota, exigir, idade } = require('../../lib/util');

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

const SEL_ENVIO = `e.*, a.codigo AS assinatura_codigo, a.assinante_id, s.nome AS assinante, s.whatsapp,
  a.rua, a.numero, a.complemento, a.bairro, a.cidade, a.uf, a.cep,
  b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, b.capitulo, b.atividade, b.checklist AS box_checklist,
  cd.nome AS cor_nome, cd.hex AS cor_hex`;
const FROM_ENVIO = `FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
  LEFT JOIN boxes b ON b.id = e.box_id LEFT JOIN cores_diario cd ON cd.id = e.cor_diario_id`;

// ---------- Na fila ----------
router.get('/fila', rota(async (req, res) => {
  const todos = await many(`SELECT ${SEL_ENVIO} ${FROM_ENVIO} WHERE e.status = 'pagamento_confirmado' AND e.lote_id IS NULL ORDER BY e.prazo, e.id`);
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
    const pago = String(e.pago_em).slice(0, 10);
    const criancas = ms.filter((m) => ehCrianca(m, pago)).length;
    return {
      id: e.id, codigo: e.codigo, prazo: e.prazo, pago_em: e.pago_em, assinante: e.assinante, assinatura_id: e.assinatura_id, assinatura: e.assinatura_codigo,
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
    exigir(envios.length === ids.length && envios.every((e) => e.status === 'pagamento_confirmado' && !e.lote_id),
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

async function itensChecklist(box) {
  const emb = await many('SELECT id, item FROM checklist_embalagem ORDER BY ordem, id');
  return {
    atividade: (Array.isArray(box?.box_checklist) ? box.box_checklist : []).map((t) => ({ chave: `a:${t}`, item: t })),
    embalagem: emb.map((x) => ({ chave: `e:${x.id}`, item: x.item })),
  };
}

// Itens do "Importante" de cada envio (aniversários, diário, brinde): também são marcados ao embalar.
function importantes(e, ms) {
  const pago = String(e.pago_em).slice(0, 10);
  const out = aniversarios(ms, pago).map((a) => ({ chave: `i:aniv:${a.nome}:${a.data}`, tipo: 'aniversario', ...a }));
  if (e.leva_diario) out.push({ chave: 'i:diario', tipo: 'diario', nome: e.cor_nome || 'cor a definir', hex: e.cor_hex || null });
  if (e.brinde) out.push({ chave: 'i:brinde', tipo: 'brinde', frase: e.brinde.frase || null });
  return out;
}

const completo = (checklist, itens, imp = []) => [...itens.atividade, ...itens.embalagem, ...imp].every((i) => checklist?.[i.chave]);

// Envio com os dados para os itens do "Importante".
async function envioParaChecklist(db, id) {
  const e = await db.one(`SELECT e.*, b.checklist AS box_checklist, cd.nome AS cor_nome, cd.hex AS cor_hex FROM envios e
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
    const pago = String(e.pago_em).slice(0, 10);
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
    return {
      id: e.id, codigo: e.codigo, assinante: e.assinante, assinatura: e.assinatura_codigo, assinatura_id: e.assinatura_id, prazo: e.prazo, pago_em: e.pago_em, status: e.status,
      membros: ms.map((m) => ({ nome: m.nome, idade: idade(m.nascimento, pago), genero: m.genero, tipo: m.tipo })),
      importantes: imp,
      endereco: { rua: e.rua, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, uf: e.uf, cep: e.cep },
      checklist: e.checklist || {}, logistica: e.logistica, entregador: e.entregador, rastreio: e.rastreio,
    };
  });
  res.json({
    id: l.id, codigo: l.codigo, criado_em: l.criado_em, fechado_em: l.fechado_em,
    box: { rotulo: rotuloBox(l), capitulo: l.capitulo, atividade: l.atividade },
    itens, resumo, envios: lista,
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
    await db.q('UPDATE envios SET checklist = $1, status = $2, atualizado_em = now() WHERE id = $3', [checklist, status, e.id]);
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
      await db.q(`UPDATE envios SET checklist = $1, status = 'embalado', atualizado_em = now() WHERE id = $2`, [cheio, e.id]);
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
    await db.q(`UPDATE envios SET lote_id = NULL, status = 'pagamento_confirmado', checklist = '{}', atualizado_em = now() WHERE id = $1`, [e.id]);
    const resta = await db.one('SELECT count(*)::int AS n FROM envios WHERE lote_id = $1', [e.lote_id]);
    if (!resta.n) await db.q('DELETE FROM lotes WHERE id = $1', [e.lote_id]);
    return { lote_apagado: !resta.n };
  });
  res.json(r);
}));

module.exports = router;
