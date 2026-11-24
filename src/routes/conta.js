// Painel do assinante (/minha-conta). Entrada por código de 6 números enviado ao e-mail da assinatura.
// Sessão em cookie (sessao_conta), guardando só o e-mail. Mostra a box do mês, a próxima e os dados.
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { one, many, tx } = require('../db');
const { rota, Erro, exigir, hojeISO } = require('../lib/util');
const { maisDiasUteis } = require('../lib/envios');
const email = require('../lib/email');
const pesquisa = require('../lib/pesquisa');

const router = express.Router();
const COOKIE = 'sessao_conta';
const VALIDADE_MIN = 30;
const MAX_TENTATIVAS = 5;

const normalizar = (v) => String(v || '').trim().toLowerCase().slice(0, 200);
const hashCodigo = (mail, codigo) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${mail}:${codigo}`).digest('hex');

// Limite simples por IP (pedir código e tentar entrar).
const acessos = new Map();
function limitar(req, chave, max) {
  const agora = Date.now();
  const k = `${chave}:${req.ip}`;
  const a = acessos.get(k);
  const atual = a && a.ate > agora ? a : { n: 0, ate: agora + 15 * 60 * 1000 };
  atual.n += 1;
  acessos.set(k, atual);
  if (atual.n > max) throw new Erro('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
}

// Pede o código. A resposta é a mesma com ou sem assinatura, para não revelar quem é assinante.
router.post('/codigo', rota(async (req, res) => {
  limitar(req, 'codigo', 10);
  const mail = normalizar(req.body?.email);
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail), 'Digite um e-mail válido.');
  const existe = await one('SELECT 1 FROM assinantes WHERE lower(email) = $1 LIMIT 1', [mail]);
  if (existe) {
    const recentes = await one(`SELECT count(*)::int AS n FROM codigos_acesso WHERE lower(email) = $1 AND criado_em > now() - interval '1 hour'`, [mail]);
    if (recentes.n >= 5) throw new Erro('Já mandamos vários códigos para esse e-mail. Espere um pouco e olhe a caixa de entrada e o spam.', 429);
    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await tx(async (db) => {
      await db.q('UPDATE codigos_acesso SET usado_em = now() WHERE lower(email) = $1 AND usado_em IS NULL', [mail]);
      await db.q(`INSERT INTO codigos_acesso (email, codigo_hash, expira_em) VALUES ($1, $2, now() + interval '${VALIDADE_MIN} minutes')`, [mail, hashCodigo(mail, codigo)]);
    });
    const r = await email.enviar('codigo_acesso', mail, { codigo }, null);
    if (r !== 'enviado') throw new Erro('Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos ou fale com a gente no WhatsApp.', 503);
  }
  res.json({ ok: true });
}));

router.post('/entrar', rota(async (req, res) => {
  limitar(req, 'entrar', 30);
  const mail = normalizar(req.body?.email);
  const codigo = String(req.body?.codigo || '').replace(/\D/g, '');
  exigir(codigo.length === 6, 'O código tem 6 números.');
  const ok = await tx(async (db) => {
    const c = await db.one(`SELECT * FROM codigos_acesso WHERE lower(email) = $1 AND usado_em IS NULL AND expira_em > now()
      ORDER BY criado_em DESC LIMIT 1 FOR UPDATE`, [mail]);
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
  // "Manter logado": 30 dias. Sem marcar: vale até fechar o navegador (e no máximo 12 horas).
  const manter = req.body?.manter === true;
  const token = jwt.sign({ conta: mail }, process.env.JWT_SECRET, { expiresIn: manter ? '30d' : '12h' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https', path: '/',
    ...(manter ? { maxAge: 30 * 24 * 60 * 60 * 1000 } : {}),
  });
  res.json({ ok: true });
}));

router.post('/sair', (req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Daqui pra baixo, exige sessão.
router.use((req, res, next) => {
  try {
    const p = jwt.verify(req.cookies?.[COOKIE] || '', process.env.JWT_SECRET);
    if (!p.conta) throw new Error('sem conta');
    req.conta = p.conta;
    next();
  } catch {
    res.status(401).json({ erro: 'Entre de novo para ver sua conta.' });
  }
});

// Data do próximo pagamento pelo dia de cobrança (depois de hoje).
function proximaPorDia(dia, hoje) {
  if (!dia) return null;
  const [y, m] = hoje.split('-').map(Number);
  const montar = (ano, mes) => {
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
  };
  const este = montar(y, m);
  if (este > hoje) return este;
  return m === 12 ? montar(y + 1, 1) : montar(y, m + 1);
}

const mascararCpf = (c) => (c ? `•••.•••.•••-${String(c).slice(-2)}` : '');
function mascararWhats(w) {
  const s = String(w || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (s.length < 10) return '';
  return `(${s.slice(0, 2)}) ${s.length === 11 ? `${s[2]}••••` : '••••'}-••${s.slice(-2)}`;
}

router.get('/me', rota(async (req, res) => {
  const assinantes = await many('SELECT id, codigo, nome, cpf, email, whatsapp FROM assinantes WHERE lower(email) = $1 ORDER BY id', [req.conta]);
  if (!assinantes.length) {
    res.clearCookie(COOKIE, { path: '/' });
    throw new Erro('Não encontramos assinatura com esse e-mail.', 401);
  }
  const ids = assinantes.map((s) => s.id);
  const hoje = hojeISO();
  const assinaturas = await many(`SELECT a.id, a.codigo, a.assinante_id, a.status, a.dia_pagamento, a.valor_mensal, a.criado_em, a.cancelada_em,
      a.cep, a.rua, a.numero, a.complemento, a.bairro, a.cidade, a.uf, cd.nome AS cor_nome, cd.hex AS cor_hex,
      (SELECT min(c.pago_em) FROM cobrancas c WHERE c.assinatura_id = a.id AND c.situacao = 'paga') AS primeiro_pagamento
    FROM assinaturas a LEFT JOIN cores_diario cd ON cd.id = a.cor_diario_id
    WHERE a.assinante_id = ANY($1) AND a.status <> 'aguardando_pagamento'
    ORDER BY (a.status = 'cancelada'), a.id`, [ids]);
  const aIds = assinaturas.map((a) => a.id);
  const membros = await many(`SELECT assinatura_id, nome, nascimento, genero FROM membros WHERE assinatura_id = ANY($1) ORDER BY ordem, id`, [aIds]);
  const envios = await many(`SELECT e.id, e.assinatura_id, e.codigo, e.status, e.pago_em, e.valor_pago, e.logistica, e.rastreio,
      e.enviado_em, e.previsao_entrega, e.entregue_em, e.antigo, e.embalado_em, l.criado_em AS producao_em,
      b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome, e.jornada_numero,
      (SELECT count(*) FROM respostas_pesquisa r WHERE r.envio_id = e.id)::int AS respostas
    FROM envios e LEFT JOIN lotes l ON l.id = e.lote_id LEFT JOIN boxes b ON b.id = e.box_id
    WHERE e.assinatura_id = ANY($1) ORDER BY e.pago_em DESC NULLS LAST, e.id DESC`, [aIds]);
  const previstas = await many(`SELECT DISTINCT ON (assinatura_id) assinatura_id, vencimento, valor_cheio, desconto
    FROM cobrancas WHERE assinatura_id = ANY($1) AND situacao = 'prevista' AND vencimento >= $2
    ORDER BY assinatura_id, vencimento`, [aIds, hoje]);
  const at = (await one(`SELECT valor FROM configuracoes WHERE chave = 'atendimento'`))?.valor || {};

  const diaSP = (ts) => (ts ? new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : null);
  res.json({
    whatsapp: at.whatsapp || '',
    assinantes: assinantes.map((s) => ({ id: s.id, codigo: s.codigo, nome: s.nome, email: s.email, cpf: mascararCpf(s.cpf), whatsapp: mascararWhats(s.whatsapp) })),
    assinaturas: assinaturas.map((a) => {
      const prev = previstas.find((p) => p.assinatura_id === a.id);
      let proxima = null;
      if (a.status === 'ativa') {
        const pagamento = prev?.vencimento || proximaPorDia(a.dia_pagamento, hoje);
        const valor = prev?.valor_cheio != null ? Number(prev.valor_cheio) - Number(prev.desconto || 0) : Number(a.valor_mensal);
        proxima = pagamento ? { pagamento, envio_ate: maisDiasUteis(pagamento, 5), valor } : null;
      }
      return {
        id: a.id, codigo: a.codigo, assinante_id: a.assinante_id, status: a.status, dia_pagamento: a.dia_pagamento,
        desde: a.primeiro_pagamento || diaSP(a.criado_em), cancelada_em: diaSP(a.cancelada_em),
        endereco: { cep: a.cep, rua: a.rua, numero: a.numero, complemento: a.complemento, bairro: a.bairro, cidade: a.cidade, uf: a.uf },
        cor: a.cor_nome ? { nome: a.cor_nome, hex: a.cor_hex } : null,
        membros: membros.filter((m) => m.assinatura_id === a.id).map(({ nome, nascimento, genero }) => ({ nome, nascimento, genero })),
        proxima,
        envios: envios.filter((e) => e.assinatura_id === a.id).map((e) => ({
          codigo: e.codigo, status: e.status, pago_em: e.pago_em, valor: e.valor_pago != null ? Number(e.valor_pago) : null,
          producao_em: diaSP(e.producao_em), embalado_em: diaSP(e.embalado_em), enviado_em: e.enviado_em,
          previsao_entrega: e.previsao_entrega, entregue_em: e.entregue_em, antigo: e.antigo,
          logistica: e.logistica, rastreio: e.logistica === 'melhor_envio' ? e.rastreio : null,
          pesquisa: pesquisa.situacao(e, a.dia_pagamento, e.respostas > 0), pesquisa_prazo: e.antigo ? null : pesquisa.prazo(e.entregue_em, a.dia_pagamento),
          pesquisa_link: pesquisa.situacao(e, a.dia_pagamento, e.respostas > 0) === 'aberta' ? `/pesquisa/${pesquisa.token(e.id)}` : null,
          box: e.box_tipo === 'tematica' ? e.box_nome : e.box_numero ? `Box ${e.box_numero}` : e.jornada_numero ? `Box ${e.jornada_numero}` : null,
        })),
      };
    }),
  });
}));

module.exports = router;
