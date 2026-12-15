// API do painel interno. Login em duas etapas: e-mail autorizado (configuracoes.admin_emails) + senha única (ADMIN_PASSWORD)
// + código de 6 números enviado ao e-mail. Depois do código, aquele computador fica confiável por 30 dias (cookie próprio).
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { one, tx } = require('../../db');
const { rota, Erro } = require('../../lib/util');
const email = require('../../lib/email');

const router = express.Router();
const COOKIE = 'sessao_admin';
const COOKIE_DISP = 'disp_admin';
const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;
const VALIDADE_MIN = 15;
const MAX_TENTATIVAS = 5;
const tentativas = new Map(); // ip -> { n, ate }

function senhaConfere(digitada) {
  const certa = Buffer.from(String(process.env.ADMIN_PASSWORD || ''));
  const dada = Buffer.from(String(digitada || ''));
  if (!certa.length || certa.length !== dada.length) return false;
  return crypto.timingSafeEqual(certa, dada);
}
const normalizar = (v) => String(v || '').trim().toLowerCase().slice(0, 200);
async function emailsAutorizados() {
  const v = (await one(`SELECT valor FROM configuracoes WHERE chave = 'admin_emails'`))?.valor;
  return Array.isArray(v) ? v.map(normalizar) : [];
}
const chaveCodigo = (mail) => `admin:${mail}`;
const hashCodigo = (mail, codigo) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${chaveCodigo(mail)}:${codigo}`).digest('hex');
const opcoesCookie = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https', maxAge: TRINTA_DIAS, path: '/' });

function falhou(ip, msg) {
  const t = tentativas.get(ip);
  const atual = t && t.ate > Date.now() ? t : { n: 0, ate: Date.now() + 15 * 60 * 1000 };
  atual.n += 1;
  tentativas.set(ip, atual);
  throw new Erro(msg, 401);
}

function computadorConfiavel(req, mail) {
  try { return jwt.verify(req.cookies?.[COOKIE_DISP] || '', process.env.JWT_SECRET).disp === mail; } catch { return false; }
}

// Computador confiável: sessão de 30 dias e o código não é pedido de novo por 30 dias.
// Sem confiar: sessão de 12h, que acaba ao fechar o navegador, e o próximo login pede o código.
function abrirSessao(req, res, mail, confiar) {
  if (confiar) {
    res.cookie(COOKIE, jwt.sign({ admin: true, email: mail }, process.env.JWT_SECRET, { expiresIn: '30d' }), opcoesCookie(req));
    res.cookie(COOKIE_DISP, jwt.sign({ disp: mail }, process.env.JWT_SECRET, { expiresIn: '30d' }), opcoesCookie(req));
  } else {
    const { maxAge, ...semValidade } = opcoesCookie(req);
    res.cookie(COOKIE, jwt.sign({ admin: true, email: mail }, process.env.JWT_SECRET, { expiresIn: '12h' }), semValidade);
    res.clearCookie(COOKIE_DISP, { path: '/' });
  }
}

// 1ª etapa: e-mail + senha. Computador confiável entra direto; senão manda o código.
// 2ª etapa: e-mail + senha + código.
router.post('/login', rota(async (req, res) => {
  const ip = req.ip;
  const t = tentativas.get(ip);
  if (t && t.n >= 8 && t.ate > Date.now()) throw new Erro('Muitas tentativas. Espere alguns minutos.', 429);
  const mail = normalizar(req.body?.email);
  const autorizado = (await emailsAutorizados()).includes(mail);
  if (!autorizado || !senhaConfere(req.body?.senha)) falhou(ip, 'E-mail ou senha incorretos.');

  if (computadorConfiavel(req, mail)) {
    tentativas.delete(ip);
    abrirSessao(req, res, mail, true);
    return res.json({ ok: true });
  }

  const codigo = String(req.body?.codigo || '').replace(/\D/g, '');
  if (!codigo) {
    const recentes = await one(`SELECT count(*)::int AS n FROM codigos_acesso WHERE email = $1 AND criado_em > now() - interval '1 hour'`, [chaveCodigo(mail)]);
    if (recentes.n >= 6) throw new Erro('Já mandamos vários códigos para esse e-mail. Espere um pouco e olhe a caixa de entrada e o spam.', 429);
    const novo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await tx(async (db) => {
      await db.q('UPDATE codigos_acesso SET usado_em = now() WHERE email = $1 AND usado_em IS NULL', [chaveCodigo(mail)]);
      await db.q(`INSERT INTO codigos_acesso (email, codigo_hash, expira_em) VALUES ($1, $2, now() + interval '${VALIDADE_MIN} minutes')`, [chaveCodigo(mail), hashCodigo(mail, novo)]);
    });
    const r = await email.enviar('codigo_admin', mail, { codigo: novo }, null);
    if (r !== 'enviado') throw new Erro('Não conseguimos enviar o código agora. Tente de novo em alguns minutos.', 503);
    return res.json({ codigo_enviado: true });
  }

  const ok = await tx(async (db) => {
    const c = await db.one(`SELECT * FROM codigos_acesso WHERE email = $1 AND usado_em IS NULL AND expira_em > now() ORDER BY criado_em DESC LIMIT 1 FOR UPDATE`, [chaveCodigo(mail)]);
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
  if (ok === 'errado') falhou(ip, 'Código incorreto. Confira os 6 números do e-mail.');
  tentativas.delete(ip);
  abrirSessao(req, res, mail, req.body?.confiar === true);
  res.json({ ok: true });
}));

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Daqui pra baixo, tudo exige sessão.
// Sessão só vale para um e-mail que continua autorizado (tirar o e-mail da lista derruba a sessão dele).
router.use(async (req, res, next) => {
  try {
    const p = jwt.verify(req.cookies?.[COOKIE] || '', process.env.JWT_SECRET);
    if (!p.admin || !p.email || !(await emailsAutorizados()).includes(p.email)) throw new Error('sem admin');
    req.admin = p.email;
    next();
  } catch {
    res.status(401).json({ erro: 'Sessão expirada. Entre de novo.' });
  }
});

router.get('/me', rota(async (req, res) => {
  const amb = (await require('../../db').one(`SELECT valor FROM configuracoes WHERE chave = 'asaas_ambiente_cobranca'`))?.valor;
  res.json({ ok: true, asaas_teste: amb !== 'producao' });
}));

router.use('/', require('./config'));
router.use('/boxes', require('./boxes'));
router.use('/parceiros', require('./parceiros'));
router.use('/leads', require('./leads'));
router.use('/', require('./assinantes'));
router.use('/hoje', require('./hoje'));
router.use('/producao', require('./producao'));
router.use('/cobrancas', require('./cobrancas'));

module.exports = router;
