// Painel dos parceiros (/afiliadas). Entrada por código de 6 números enviado ao e-mail cadastrado no parceiro.
// O parceiro vê o próprio cupom, as comissões por mês (as mesmas do painel da equipe) e as famílias que usaram o cupom,
// só com o código da assinatura e as iniciais do nome e do sobrenome (sem contato nem endereço).
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { one, many, tx } = require('../db');
const { rota, Erro, exigir } = require('../lib/util');
const email = require('../lib/email');

const router = express.Router();
const COOKIE = 'sessao_parceiro';
const VALIDADE_MIN = 30;
const MAX_TENTATIVAS = 5;
const TIPOS = { parceiro: 'Parceiro', embaixador1: 'Embaixador', embaixador2: 'Embaixador' };

const normalizar = (v) => String(v || '').trim().toLowerCase().slice(0, 200);
// Os códigos ficam na mesma tabela do painel da família, separados pelo prefixo (um não serve para o outro).
const chave = (mail) => `parceiro:${mail}`;
const hashCodigo = (mail, codigo) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${chave(mail)}:${codigo}`).digest('hex');

const acessos = new Map();
function limitar(req, nome, max) {
  const agora = Date.now();
  const k = `${nome}:${req.ip}`;
  const a = acessos.get(k);
  const atual = a && a.ate > agora ? a : { n: 0, ate: agora + 15 * 60 * 1000 };
  atual.n += 1;
  acessos.set(k, atual);
  if (atual.n > max) throw new Erro('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
}

// Pede o código. A resposta é a mesma com ou sem parceiro, para não revelar quem é parceiro.
router.post('/codigo', rota(async (req, res) => {
  limitar(req, 'p-codigo', 10);
  const mail = normalizar(req.body?.email);
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail), 'Digite um e-mail válido.');
  const existe = await one('SELECT 1 FROM parceiros WHERE lower(email) = $1 LIMIT 1', [mail]);
  if (existe) {
    const recentes = await one(`SELECT count(*)::int AS n FROM codigos_acesso WHERE email = $1 AND criado_em > now() - interval '1 hour'`, [chave(mail)]);
    if (recentes.n >= 5) throw new Erro('Já mandamos vários códigos para esse e-mail. Espere um pouco e olhe a caixa de entrada e o spam.', 429);
    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await tx(async (db) => {
      await db.q('UPDATE codigos_acesso SET usado_em = now() WHERE email = $1 AND usado_em IS NULL', [chave(mail)]);
      await db.q(`INSERT INTO codigos_acesso (email, codigo_hash, expira_em) VALUES ($1, $2, now() + interval '${VALIDADE_MIN} minutes')`, [chave(mail), hashCodigo(mail, codigo)]);
    });
    const r = await email.enviar('codigo_acesso', mail, { codigo }, null);
    if (r !== 'enviado') throw new Erro('Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.', 503);
  }
  res.json({ ok: true });
}));

router.post('/entrar', rota(async (req, res) => {
  limitar(req, 'p-entrar', 30);
  const mail = normalizar(req.body?.email);
  const codigo = String(req.body?.codigo || '').replace(/\D/g, '');
  exigir(codigo.length === 6, 'O código tem 6 números.');
  const ok = await tx(async (db) => {
    const c = await db.one(`SELECT * FROM codigos_acesso WHERE email = $1 AND usado_em IS NULL AND expira_em > now()
      ORDER BY criado_em DESC LIMIT 1 FOR UPDATE`, [chave(mail)]);
    if (!c) return 'sem';
    const certo = Buffer.from(c.codigo_hash);
    const dado = Buffer.from(hashCodigo(mail, codigo));
    if (certo.length === dado.length && crypto.timingSafeEqual(certo, dado)) {
      await db.q('UPDATE codigos_acesso SET usado_em = now() WHERE id = $1', [c.id]);
      return 'ok';
    }
    const n = c.tentativas + 1;
    await db.q(`UPDATE codigos_acesso SET tentativas = $1, usado_em = CASE WHEN $1 >= ${MAX_TENTATIVAS} THEN now() END WHERE id = $2`, [n, c.id]);
    return n >= MAX_TENTATIVAS ? 'sem' : 'errado';
  });
  if (ok === 'sem') throw new Erro('Esse código venceu ou já foi usado. Peça um novo.', 401);
  if (ok === 'errado') throw new Erro('Código incorreto. Confira os 6 números do e-mail.', 401);
  const manter = req.body?.manter === true;
  const token = jwt.sign({ parceiro: mail }, process.env.JWT_SECRET, { expiresIn: manter ? '30d' : '12h' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https', path: '/',
    ...(manter ? { maxAge: 30 * 24 * 60 * 60 * 1000 } : {}),
  });
  res.json({ ok: true });
}));

router.post('/sair', (req, res) => { res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); });

function sessao(req) {
  const t = (req.headers.cookie || '').split(';').map((x) => x.trim()).find((x) => x.startsWith(`${COOKIE}=`));
  if (!t) return null;
  try { return jwt.verify(decodeURIComponent(t.slice(COOKIE.length + 1)), process.env.JWT_SECRET).parceiro; } catch { return null; }
}
const iniciais = (nome) => {
  const p = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '—';
  return (p.length > 1 ? [p[0], p[p.length - 1]] : [p[0]]).map((x) => `${x[0].toUpperCase()}.`).join(' ');
};

router.get('/me', rota(async (req, res) => {
  const mail = sessao(req);
  if (!mail) throw new Erro('Entre com o seu e-mail para ver o painel.', 401);
  const p = await one(`SELECT p.*, cu.codigo AS cupom, cu.id AS cupom_id FROM parceiros p LEFT JOIN cupons cu ON cu.parceiro_id = p.id
    WHERE lower(p.email) = $1 ORDER BY p.id LIMIT 1`, [mail]);
  if (!p) throw new Erro('Esse e-mail não está mais cadastrado como parceiro. Fale com a gente.', 401);
  // Funil do link por mês: acessos (cliques no link), leads (e-mail no carrinho com o cupom) e assinantes (assinaturas com o cupom).
  const funil = p.cupom_id ? await many(`
    WITH ev AS (
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date AS mes, 'a' AS t FROM cupom_acessos WHERE cupom_id = $1
      UNION ALL
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date, 'l' FROM leads WHERE upper(cupom_codigo) = upper($2) AND parceiro_id IS NULL
      UNION ALL
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date, 's' FROM assinaturas WHERE cupom_id = $1
    ), meses AS (
      SELECT generate_series(least(coalesce((SELECT min(mes) FROM ev), date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date),
                                   date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date),
                             date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 month')::date AS mes
    )
    SELECT to_char(m.mes, 'YYYY-MM-DD') AS mes,
           count(ev.t) FILTER (WHERE ev.t = 'a')::int AS acessos,
           count(ev.t) FILTER (WHERE ev.t = 'l')::int AS leads,
           count(ev.t) FILTER (WHERE ev.t = 's')::int AS assinantes
    FROM meses m LEFT JOIN ev ON ev.mes = m.mes GROUP BY m.mes ORDER BY m.mes DESC`, [p.cupom_id, p.cupom]) : [];
  const familias = p.cupom_id ? await many(`SELECT s.nome, a.codigo, a.status, a.criado_em,
      (SELECT count(*) FROM cobrancas c WHERE c.assinatura_id = a.id AND c.situacao = 'paga' AND NOT c.historica)::int AS mensalidades
    FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.cupom_id = $1 ORDER BY a.criado_em DESC`, [p.cupom_id]) : [];
  const site = email.siteUrl();
  res.json({
    nome: p.nome, tipo: TIPOS[p.tipo] || 'Parceiro', cupom: p.cupom,
    link: p.cupom ? `${site}/?cupom=${encodeURIComponent(p.cupom)}` : null,
    funil,
    familias: familias.map((f) => ({ assinatura: f.codigo, nome: iniciais(f.nome), status: f.status, desde: f.criado_em, mensalidades: f.mensalidades })),
  });
}));

// Clique no link do parceiro. O mesmo visitante conta uma vez a cada 24h por cupom.
router.post('/acesso', rota(async (req, res) => {
  limitar(req, 'p-acesso', 60);
  const codigo = String(req.body?.cupom || '').trim().toUpperCase().slice(0, 40);
  const visitante = String(req.body?.visitante || '').replace(/[^\w-]/g, '').slice(0, 64) || null;
  if (!codigo) return res.json({ ok: true });
  const c = await one('SELECT id FROM cupons WHERE upper(codigo) = $1 AND parceiro_id IS NOT NULL', [codigo]);
  if (!c) return res.json({ ok: true });
  if (visitante) {
    const ja = await one(`SELECT 1 FROM cupom_acessos WHERE cupom_id = $1 AND visitante = $2 AND criado_em > now() - interval '24 hours'`, [c.id, visitante]);
    if (ja) return res.json({ ok: true });
  }
  await one('INSERT INTO cupom_acessos (cupom_id, visitante) VALUES ($1, $2) RETURNING id', [c.id, visitante]);
  res.json({ ok: true });
}));

module.exports = router;
