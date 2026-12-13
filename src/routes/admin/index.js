// API do painel interno. Login por senha única (ADMIN_PASSWORD), sessão em cookie.
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { rota, Erro } = require('../../lib/util');

const router = express.Router();
const COOKIE = 'sessao_admin';
const tentativas = new Map(); // ip -> { n, ate }

function senhaConfere(digitada) {
  const certa = Buffer.from(String(process.env.ADMIN_PASSWORD || ''));
  const dada = Buffer.from(String(digitada || ''));
  if (!certa.length || certa.length !== dada.length) return false;
  return crypto.timingSafeEqual(certa, dada);
}

router.post('/login', rota(async (req, res) => {
  const ip = req.ip;
  const t = tentativas.get(ip);
  if (t && t.n >= 8 && t.ate > Date.now()) throw new Erro('Muitas tentativas. Espere alguns minutos.', 429);
  if (!senhaConfere(req.body?.senha)) {
    const atual = t && t.ate > Date.now() ? t : { n: 0, ate: Date.now() + 10 * 60 * 1000 };
    atual.n += 1;
    tentativas.set(ip, atual);
    throw new Erro('Senha incorreta.', 401);
  }
  tentativas.delete(ip);
  const token = jwt.sign({ admin: true }, process.env.JWT_SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https',
    maxAge: 30 * 24 * 60 * 60 * 1000, path: '/',
  });
  res.json({ ok: true });
}));

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Daqui pra baixo, tudo exige sessão.
router.use((req, res, next) => {
  try {
    const p = jwt.verify(req.cookies?.[COOKIE] || '', process.env.JWT_SECRET);
    if (!p.admin) throw new Error('sem admin');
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
