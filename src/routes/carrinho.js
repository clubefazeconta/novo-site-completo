// API pública do carrinho, em 4 etapas: e-mail (já cria o lead), minha box (cor do caderno + família),
// meus dados e, por fim, endereço e página segura de pagamento (Asaas ou Mercado Pago). Cartão nunca passa por aqui.
const fs = require('fs');
const path = require('path');
const express = require('express');
const jwt = require('jsonwebtoken');
const { q, one, many, tx } = require('../db');
const { rota, Erro, exigir, texto, soDigitos, cpfValido, data, hojeISO, idade } = require('../lib/util');
const { precosAtuais, promocaoAtiva, cupomValido, calcular } = require('../lib/preco');
const asaas = require('../lib/asaas');
const mp = require('../lib/mercadopago');

const router = express.Router();
const GENEROS = ['feminino', 'masculino', 'nao_informado'];
const IMAGEM_PRODUTO = fs.readFileSync(path.join(__dirname, '../lib/produto-checkout.jpg')).toString('base64');

// Limite simples por IP para as rotas que escrevem ou consultam CPF.
const acessos = new Map();
function limitar(req, max = 40) {
  const agora = Date.now();
  const a = acessos.get(req.ip);
  const atual = a && a.ate > agora ? a : { n: 0, ate: agora + 10 * 60 * 1000 };
  atual.n += 1;
  acessos.set(req.ip, atual);
  if (atual.n > max) throw new Erro('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
}

// Quem está preenchendo: o lead criado em "Bem-vindo" (token) ou o link gerado pela equipe.
async function quem(req) {
  const linkToken = texto(req.get('x-link-carrinho'), 60);
  if (linkToken) {
    const link = await one(`SELECT * FROM links_pagamento WHERE token = $1 AND tipo = 'primeira'`, [linkToken]);
    exigir(link, 'Link não encontrado.');
    if (link.pago_em) throw new Erro('Esse link já foi pago.', 410);
    if (new Date(link.expira_em) < new Date()) throw new Erro('Esse link venceu. Peça um novo para a equipe Faz e Conta.', 410);
    return { leadId: link.lead_id, link };
  }
  try {
    const p = jwt.verify(String(req.get('x-lead-carrinho') || ''), process.env.JWT_SECRET);
    if (p.tipo !== 'lead') throw new Error();
    return { leadId: p.lead, link: null };
  } catch {
    throw new Erro('Digite seu e-mail de novo para continuar.', 401);
  }
}

function membrosDoCorpo(lista) {
  exigir(Array.isArray(lista) && lista.length >= 2, 'Preencha o adulto e a criança.');
  exigir(lista.length <= 12, 'São no máximo 12 membros.');
  return lista.map((m, i) => {
    const titulo = i === 0 ? 'o adulto' : i === 1 ? 'a criança' : `o membro extra ${i - 1}`;
    const nome = texto(m.nome, 120);
    exigir(nome, `Preencha o nome d${titulo.slice(0, 1) === 'o' ? 'o' : 'a'}${titulo.slice(1)}.`);
    const nasc = data(m.nascimento);
    exigir(nasc, `Confira a data de nascimento d${titulo.slice(0, 1) === 'o' ? 'o' : 'a'}${titulo.slice(1)} (dd/mm/aaaa).`);
    exigir(nasc <= hojeISO() && nasc >= '1900-01-01', `A data de nascimento d${titulo.slice(0, 1) === 'o' ? 'o' : 'a'}${titulo.slice(1)} parece errada.`);
    if (i === 0) exigir(idade(nasc) >= 18, 'O adulto precisa ter 18 anos ou mais.');
    exigir(GENEROS.includes(m.genero), `Escolha o gênero d${titulo.slice(0, 1) === 'o' ? 'o' : 'a'}${titulo.slice(1)}.`);
    return { nome, nascimento: nasc, genero: m.genero, tipo: i === 0 ? 'adulto' : i === 1 ? 'crianca' : 'extra', ordem: i };
  });
}

// Desconto do link (cupom escolhido ou avulso) ou cupom digitado no carrinho.
async function descontoPara(link, codigoCupom) {
  if (link) {
    if (link.cupom_id) {
      const c = await one('SELECT * FROM cupons WHERE id = $1', [link.cupom_id]);
      if (c) {
        const desconto = { tipo: c.tipo_desconto, valor: c.valor, aplica_em: c.aplica_em };
        // Desconto a mais dado pela equipe junto com o cupom.
        if (link.desconto_tipo) desconto.extra = { tipo: link.desconto_tipo, valor: link.desconto_valor, aplica_em: link.desconto_aplica_em };
        return { desconto, cupom: c, rotulo: `Cupom ${c.codigo}` };
      }
    }
    if (link.desconto_tipo) {
      return { desconto: { tipo: link.desconto_tipo, valor: link.desconto_valor, aplica_em: link.desconto_aplica_em }, cupom: null, rotulo: 'Desconto especial' };
    }
    return { desconto: null, cupom: null, rotulo: null };
  }
  const c = await cupomValido(codigoCupom);
  if (!c) return { desconto: null, cupom: null, rotulo: null };
  return { desconto: { tipo: c.tipo_desconto, valor: c.valor, aplica_em: c.aplica_em }, cupom: c, rotulo: `Cupom ${c.codigo}` };
}

const descUm = (d) => `${d.tipo === 'percentual' ? `${Number(d.valor)}%` : `R$ ${Number(d.valor).toFixed(2).replace('.', ',')}`}${d.aplica_em === 'todas' ? ', todo mês' : ', só no 1º mês'}`;
const descTexto = (d) => descUm(d) + (d.extra ? ` + desconto especial ${descUm(d.extra)}` : '');

async function resumo(totalMembros, link, codigoCupom) {
  const [precos, promo, desc] = await Promise.all([precosAtuais(), promocaoAtiva(), descontoPara(link, codigoCupom)]);
  const calc = calcular(precos, Math.max(2, totalMembros), promo, desc.desconto);
  return {
    precos, calc, promo, cupom: desc.cupom, desconto: desc.desconto,
    publico: {
      plano: precos.plano, extra: precos.extra, extras: calc.extras, cheio: calc.cheio,
      promocao: promo ? { nome: promo.nome, tipo: promo.tipo, valor_primeira: calc.primeira.promocao, brinde_frase: promo.brinde_frase, brinde_imagem_id: promo.brinde_imagem_id } : null,
      desconto: desc.desconto ? { rotulo: `${desc.rotulo} · ${descTexto(desc.desconto)}`, valor_primeira: calc.primeira.desconto, codigo: desc.cupom?.codigo || null } : null,
      cupom_invalido: !link && codigoCupom && !desc.cupom ? true : undefined,
      primeira: calc.primeira.valor, seguintes: calc.seguintes.valor,
    },
  };
}

// ---------- Leitura ----------
router.get('/config', rota(async (req, res) => {
  const [cores, precos, promo] = await Promise.all([
    many(`SELECT id, nome, hex, foto_id FROM cores_diario WHERE ativa AND foto_id IS NOT NULL ORDER BY ordem, id`),
    precosAtuais(), promocaoAtiva(),
  ]);
  const amb = (await one(`SELECT valor FROM configuracoes WHERE chave = 'asaas_ambiente_cobranca'`))?.valor;
  const whatsapp = soDigitos((await one(`SELECT valor FROM configuracoes WHERE chave = 'atendimento'`))?.valor?.whatsapp || '') || null;
  res.json({
    cores, precos, whatsapp, site_url: require('../lib/email').siteUrl(),
    promocao: promo ? { nome: promo.nome, tipo: promo.tipo, brinde_frase: promo.brinde_frase, brinde_imagem_id: promo.brinde_imagem_id } : null,
    teste: amb !== 'producao',
  });
}));

router.get('/cpf/:cpf', rota(async (req, res) => {
  limitar(req);
  const cpf = soDigitos(req.params.cpf);
  exigir(cpfValido(cpf), 'CPF inválido. Confira os números.');
  const s = await one('SELECT 1 FROM assinantes WHERE cpf = $1', [cpf]);
  res.json({ assinante: !!s });
}));

// Abre o carrinho pelo link gerado na tela de Leads: já preenchido, na etapa do endereço.
router.get('/link/:token', rota(async (req, res) => {
  const link = await one(`SELECT * FROM links_pagamento WHERE token = $1 AND tipo = 'primeira'`, [texto(req.params.token, 60)]);
  exigir(link, 'Link não encontrado.');
  if (link.pago_em) return res.json({ situacao: 'pago' });
  if (new Date(link.expira_em) < new Date()) return res.json({ situacao: 'vencido' });
  const l = await one('SELECT * FROM leads WHERE id = $1', [link.lead_id]);
  exigir(l && !l.convertido_em, 'Esse cadastro já virou assinatura.');
  const membros = await many('SELECT nome, nascimento, genero, tipo FROM membros WHERE lead_id = $1 ORDER BY ordem, id', [l.id]);
  res.json({
    situacao: 'ok',
    lead: { nome: l.nome, cpf: l.cpf, email: l.email, whatsapp: l.whatsapp, cor_diario_id: l.cor_diario_id, endereco: l.endereco, etapa: l.etapa, membros },
  });
}));

router.post('/resumo', rota(async (req, res) => {
  const total = Math.min(12, Math.max(2, parseInt(req.body.total_membros, 10) || 2));
  let link = null;
  if (req.get('x-link-carrinho')) link = (await quem(req)).link;
  res.json((await resumo(total, link, texto(req.body.cupom, 40))).publico);
}));

// ---------- Etapa 1: e-mail (já cria o lead) ----------
const tokenLead = (id) => jwt.sign({ tipo: 'lead', lead: id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const MSG_JA_ASSINANTE = 'Você já tem um cadastro na Faz e Conta. Entre no Painel do Assinante para fazer uma nova assinatura.';

// Lead do token ou do link, se ainda está aberto. Sem token (ou token velho): null.
async function leadAberto(req) {
  let id = null;
  try { id = (await quem(req)).leadId; } catch (e) { if (req.get('x-link-carrinho')) throw e; return null; }
  return one('SELECT * FROM leads WHERE id = $1 AND convertido_em IS NULL', [id]);
}

router.post('/inicio', rota(async (req, res) => {
  limitar(req, 30);
  const email = texto(req.body?.email, 160)?.toLowerCase();
  exigir(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Confira o e-mail.');
  if (await one('SELECT 1 FROM assinantes WHERE lower(email) = $1', [email])) throw new Erro(MSG_JA_ASSINANTE, 409);
  const cupom = texto(req.body.cupom, 40)?.toUpperCase() || null;
  const utm = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const v = texto(req.body.utm?.[k], 200)?.replace(/[\s\p{Cc}]+/gu, ' ');
    if (v) utm[k] = v;
  }
  const utmJson = Object.keys(utm).length ? JSON.stringify(utm) : null;
  const atual = await leadAberto(req);
  // Mesmo carrinho trocando o e-mail: atualiza o lead. Nunca reaproveita um lead só pelo e-mail
  // (quem digita o e-mail de outra pessoa não pode ver nem mexer nos dados dela).
  const l = atual
    ? await one(`UPDATE leads SET email = $1, cupom_codigo = coalesce($2, cupom_codigo), cupom_via = CASE WHEN $2::text IS NOT NULL THEN coalesce(cupom_via, 'link') ELSE cupom_via END,
        utm = coalesce(utm, $4::jsonb), atualizado_em = now() WHERE id = $3 RETURNING id`, [email, cupom, atual.id, utmJson])
    : await one(`INSERT INTO leads (email, cupom_codigo, cupom_via, utm, etapa) VALUES ($1, $2, CASE WHEN $2::text IS NOT NULL THEN 'link' END, $3::jsonb, 'familia') RETURNING id`, [email, cupom, utmJson]);
  res.json({ token: req.get('x-link-carrinho') ? null : tokenLead(l.id) });
}));

// ---------- Etapa 2: minha box (cor do caderno + família) ----------
router.put('/familia', rota(async (req, res) => {
  const l = await leadAberto(req);
  if (!l) throw new Erro('Digite seu e-mail de novo para continuar.', 401);
  const b = req.body || {};
  const membros = membrosDoCorpo(b.membros);
  const cor = parseInt(b.cor_diario_id, 10);
  exigir(cor && await one('SELECT 1 FROM cores_diario WHERE id = $1 AND ativa AND foto_id IS NOT NULL', [cor]), 'Escolha a cor do Caderno Faz e Conta.');
  await tx(async (db) => {
    await db.q(`UPDATE leads SET cor_diario_id = $1, etapa = CASE WHEN etapa = 'familia' THEN 'dados' ELSE etapa END, atualizado_em = now() WHERE id = $2`, [cor, l.id]);
    await db.q('DELETE FROM membros WHERE lead_id = $1', [l.id]);
    for (const m of membros) {
      await db.q('INSERT INTO membros (lead_id, nome, nascimento, genero, tipo, ordem) VALUES ($1,$2,$3,$4,$5,$6)',
        [l.id, m.nome, m.nascimento, m.genero, m.tipo, m.ordem]);
    }
  });
  res.json({ ok: true });
}));

// ---------- Etapa 3: meus dados ----------
router.post('/dados', rota(async (req, res) => {
  limitar(req, 30);
  const l = await leadAberto(req);
  if (!l) throw new Erro('Digite seu e-mail de novo para continuar.', 401);
  const b = req.body || {};
  const nome = texto(b.nome, 120);
  exigir(nome && nome.includes(' '), 'Preencha o nome completo.');
  const cpf = soDigitos(b.cpf);
  exigir(cpfValido(cpf), 'CPF inválido. Confira os números.');
  const whatsapp = soDigitos(b.whatsapp);
  exigir(whatsapp.length >= 10 && whatsapp.length <= 11, 'Confira o WhatsApp, com DDD.');
  if (await one('SELECT 1 FROM assinantes WHERE cpf = $1', [cpf])) throw new Erro(MSG_JA_ASSINANTE, 409);
  const ficou = await tx(async (db) => {
    // O mesmo CPF já tinha um carrinho aberto (outro dia, outro aparelho): junta tudo no lead antigo.
    const outro = await db.one('SELECT id FROM leads WHERE cpf = $1 AND convertido_em IS NULL AND id <> $2', [cpf, l.id]);
    if (!outro) {
      return db.one(`UPDATE leads SET nome = $1, cpf = $2, whatsapp = $3, etapa = CASE WHEN etapa IN ('familia', 'dados') THEN 'endereco' ELSE etapa END,
          temperatura = CASE WHEN temperatura = 'perdido' THEN NULL ELSE temperatura END,
          perdido_em = CASE WHEN temperatura = 'perdido' THEN NULL ELSE perdido_em END, atualizado_em = now()
        WHERE id = $4 RETURNING *`, [nome, cpf, whatsapp, l.id]);
    }
    const r = await db.one(`UPDATE leads SET nome = $1, whatsapp = $2, email = $3, cor_diario_id = coalesce($4, cor_diario_id),
        cupom_codigo = coalesce($5, cupom_codigo), etapa = CASE WHEN etapa IN ('familia', 'dados') THEN 'endereco' ELSE etapa END,
        temperatura = CASE WHEN temperatura = 'perdido' THEN NULL ELSE temperatura END,
        perdido_em = CASE WHEN temperatura = 'perdido' THEN NULL ELSE perdido_em END,
        email_cadastro_enviado_em = coalesce(email_cadastro_enviado_em, $6), atualizado_em = now()
      WHERE id = $7 RETURNING *`, [nome, whatsapp, l.email, l.cor_diario_id, l.cupom_codigo, l.email_cadastro_enviado_em, outro.id]);
    if ((await db.one('SELECT count(*)::int AS n FROM membros WHERE lead_id = $1', [l.id])).n) {
      await db.q('DELETE FROM membros WHERE lead_id = $1', [outro.id]);
      await db.q('UPDATE membros SET lead_id = $1 WHERE lead_id = $2', [outro.id, l.id]);
    }
    await db.q('UPDATE links_pagamento SET lead_id = $1 WHERE lead_id = $2', [outro.id, l.id]);
    await db.q('UPDATE checkouts SET lead_id = $1 WHERE lead_id = $2', [outro.id, l.id]);
    await db.q('DELETE FROM leads WHERE id = $1', [l.id]);
    return r;
  });
  res.json({ token: req.get('x-link-carrinho') ? null : tokenLead(ficou.id), endereco: ficou.endereco });
}));

// ---------- Etapa 4: endereço ----------
function enderecoDoCorpo(b) {
  const cep = soDigitos(b.cep);
  exigir(cep.length === 8, 'Confira o CEP.');
  const e = { cep, rua: texto(b.rua, 160), numero: texto(b.numero, 20), complemento: texto(b.complemento, 120), bairro: texto(b.bairro, 120), cidade: texto(b.cidade, 120), uf: (texto(b.uf, 2) || '').toUpperCase() };
  for (const [k, msg] of [['rua', 'a rua'], ['numero', 'o número'], ['bairro', 'o bairro'], ['cidade', 'a cidade']]) exigir(e[k], `Preencha ${msg}.`);
  exigir(/^[A-Z]{2}$/.test(e.uf), 'Preencha o estado (UF).');
  return e;
}

router.put('/endereco', rota(async (req, res) => {
  const { leadId } = await quem(req);
  const e = enderecoDoCorpo(req.body || {});
  const cupom = texto(req.body.cupom, 40)?.toUpperCase() || null;
  await q(`UPDATE leads SET endereco = $1, etapa = 'pagamento', cupom_codigo = coalesce($2, cupom_codigo), atualizado_em = now()
           WHERE id = $3 AND convertido_em IS NULL`, [JSON.stringify(e), cupom, leadId]);
  res.json({ ok: true });
}));

const baseSite = (req) => process.env.SITE_URL || `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
const provedorCobranca = async () => ((await one(`SELECT valor FROM configuracoes WHERE chave = 'provedor_cobranca'`))?.valor === 'mercadopago' ? 'mercadopago' : 'asaas');
const ambienteCobranca = async () => ((await one(`SELECT valor FROM configuracoes WHERE chave = 'asaas_ambiente_cobranca'`))?.valor === 'producao' ? 'producao' : 'sandbox');

// Cria a página segura de pagamento no Asaas (assinatura mensal no cartão) e devolve o endereço dela.
async function abrirCheckout({ nosso, ambiente, base, voltar, total, valor, cliente, endereco: e }) {
  const ck = await asaas.post('/checkouts', {
    billingTypes: ['CREDIT_CARD'],
    chargeTypes: ['RECURRENT'],
    minutesToExpire: 120,
    externalReference: `checkout-${nosso.id}`,
    callback: { successUrl: `${base}/obrigado?c=${nosso.id}`, cancelUrl: voltar, expiredUrl: voltar },
    items: [{ name: 'Assinatura Faz e Conta', description: `Box mensal · ${total} membros`, quantity: 1, value: valor, imageBase64: IMAGEM_PRODUTO }],
    subscription: { cycle: 'MONTHLY', nextDueDate: hojeISO() },
    customerData: {
      name: cliente.nome, cpfCnpj: cliente.cpf, email: cliente.email, phone: cliente.whatsapp,
      address: e.rua, ...(/^\d+$/.test(e.numero || '') ? { addressNumber: Number(e.numero) } : {}),
      complement: e.complemento || undefined, province: e.bairro, postalCode: e.cep,
    },
  }, asaas.cfg(ambiente));
  await q('UPDATE checkouts SET asaas_checkout_id = $1 WHERE id = $2', [ck.id, nosso.id]);
  return ck.link || (ambiente === 'producao' ? `https://asaas.com/checkoutSession/show?id=${ck.id}` : `https://sandbox.asaas.com/checkoutSession/show?id=${ck.id}`);
}

// Mercado Pago: assinatura "pendente" sem plano; a família digita o cartão na página do MP (init_point).
async function abrirCheckoutMP({ nosso, ambiente, base, total, valor, cliente }) {
  const c = mp.cfg(ambiente);
  let email = cliente.email;
  if (ambiente === 'sandbox') {
    // No teste, o pagador precisa ser um usuário de teste do Mercado Pago.
    email = (await one(`SELECT valor FROM configuracoes WHERE chave = 'mp_email_teste'`))?.valor;
    if (!email) throw new Error('Falta o e-mail do comprador de teste do Mercado Pago (Configurações › Cobrança).');
  }
  // Referência legível no painel do MP: checkout-14-nome-da-familia (sem acento).
  const nome = String(cliente.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const referencia = nome ? `checkout-${nosso.id}-${nome}` : `checkout-${nosso.id}`;
  await q('UPDATE checkouts SET mp_referencia = $1 WHERE id = $2', [referencia, nosso.id]);
  const sub = await mp.post('/preapproval', {
    reason: `Assinatura Faz e Conta · ${total} membros`,
    external_reference: referencia,
    payer_email: email,
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(valor), currency_id: 'BRL' },
    back_url: `${base}/obrigado?c=${nosso.id}`,
    status: 'pending',
  }, c);
  await q('UPDATE checkouts SET mp_assinatura_id = $1 WHERE id = $2', [sub.id, nosso.id]);
  if (!sub.init_point) throw new Error('O Mercado Pago não devolveu a página de pagamento.');
  return sub.init_point;
}

async function falhaCheckout(nosso, err) {
  await q('UPDATE checkouts SET erro = $1 WHERE id = $2', [String(err.message).slice(0, 500), nosso.id]);
  console.error('checkout:', err.message);
  // A família vê uma mensagem simples; o detalhe do Asaas fica guardado no checkout.
  throw new Erro('Não foi possível abrir a página de pagamento agora. Tente de novo em alguns minutos ou fale com a gente pelo WhatsApp.', 502);
}

// ---------- Etapa 4: página segura de pagamento ----------
router.post('/pagar', rota(async (req, res) => {
  limitar(req, 20);
  const { leadId, link } = await quem(req);
  const l = await one('SELECT * FROM leads WHERE id = $1', [leadId]);
  exigir(l && !l.convertido_em, 'Esse cadastro já virou assinatura.');
  exigir(l.nome && l.cpf && l.whatsapp, 'Preencha "Meus dados" para continuar.');
  exigir(l.endereco, 'Preencha o endereço de entrega.');
  const total = (await one('SELECT count(*)::int AS n FROM membros WHERE lead_id = $1', [l.id])).n;
  const r = await resumo(total, link, link ? null : (texto(req.body.cupom, 40) || l.cupom_codigo));
  exigir(r.calc.primeira.valor > 0, 'Valor inválido. Fale com a gente pelo WhatsApp.');
  // Cupom digitado no pagamento (diferente do que veio pelo link): fica registrado no lead.
  if (!link && r.cupom && String(r.cupom.codigo).toUpperCase() !== String(l.cupom_codigo || '').toUpperCase()) {
    await q(`UPDATE leads SET cupom_codigo = $1, cupom_via = 'digitado', atualizado_em = now() WHERE id = $2`, [r.cupom.codigo, l.id]);
  }

  const ambiente = await ambienteCobranca();
  const provedor = await provedorCobranca();
  (provedor === 'mercadopago' ? mp : asaas).cfg(ambiente);
  const nosso = await one(`INSERT INTO checkouts (ambiente, lead_id, link_id, cupom_id, promocao_id, desconto, total_membros, valor_primeira, valor_seguintes, provedor)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
  [ambiente, l.id, link?.id || null, r.cupom?.id || null, r.promo?.id || null, r.desconto ? JSON.stringify(r.desconto) : null,
    total, r.calc.primeira.valor, r.calc.seguintes.valor, provedor]);

  const base = baseSite(req);
  const voltar = link ? `${base}/carrinho/${link.token}` : `${base}/carrinho`;

  try {
    const dados = { nosso, ambiente, base, voltar, total, valor: r.calc.primeira.valor, cliente: l, endereco: l.endereco };
    res.json({ url: provedor === 'mercadopago' ? await abrirCheckoutMP(dados) : await abrirCheckout(dados) });
  } catch (err) {
    await falhaCheckout(nosso, err);
  }
}));

// ---------- Reativação: link gerado na ficha de uma assinatura cancelada ----------
async function linkReativacao(token) {
  const link = await one(`SELECT * FROM links_pagamento WHERE token = $1 AND tipo IN ('reativacao', 'pendente')`, [texto(token, 60)]);
  exigir(link, 'Link não encontrado.');
  const a = await one(`SELECT a.*, s.nome, s.cpf, s.email, s.whatsapp, cd.nome AS cor_nome
    FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id LEFT JOIN cores_diario cd ON cd.id = a.cor_diario_id WHERE a.id = $1`, [link.assinatura_id]);
  exigir(a, 'Assinatura não encontrada.');
  let situacao = 'ok';
  if (link.pago_em) situacao = 'pago';
  else if (link.tipo === 'pendente' && a.provedor === 'asaas') {
    // Asaas: o link vale enquanto a mensalidade dele não foi paga e a assinatura não foi cancelada.
    const c = link.cobranca_id ? await one('SELECT situacao FROM cobrancas WHERE id = $1', [link.cobranca_id]) : null;
    if (a.status === 'cancelada' || !c || c.situacao === 'paga') situacao = 'ativa';
  } else if (a.status !== (link.tipo === 'pendente' ? 'aguardando_pagamento' : 'cancelada')) situacao = 'ativa';
  else if (new Date(link.expira_em) < new Date()) situacao = 'vencido';
  const membros = await many('SELECT nome, nascimento, genero, tipo FROM membros WHERE assinatura_id = $1 ORDER BY ordem, id', [a.id]);
  const r = link.valor_fixo
    ? { calc: { primeira: { valor: Number(link.valor_fixo) }, seguintes: { valor: Number(link.valor_fixo) } }, cupom: null, promo: null, desconto: null, publico: { primeira: Number(link.valor_fixo), seguintes: Number(link.valor_fixo), manter: true } }
    : await resumo(membros.length, link, null);
  return { link, a, membros, r, situacao };
}

router.get('/reativar/:token', rota(async (req, res) => {
  const { link, a, membros, r, situacao } = await linkReativacao(req.params.token);
  if (situacao !== 'ok') return res.json({ situacao });
  res.json({
    situacao, tipo: link.tipo, nome: a.nome, codigo: a.codigo, cor: a.cor_nome,
    membros: membros.map((m) => ({ nome: m.nome, idade: idade(m.nascimento), tipo: m.tipo })),
    endereco: { rua: a.rua, numero: a.numero, complemento: a.complemento, bairro: a.bairro, cidade: a.cidade, uf: a.uf, cep: a.cep },
    valores: r.publico,
  });
}));

router.post('/reativar/:token/pagar', rota(async (req, res) => {
  limitar(req, 20);
  const { link, a, membros, r, situacao } = await linkReativacao(req.params.token);
  if (situacao === 'pago' || situacao === 'ativa') throw new Erro(link.tipo === 'pendente' ? 'Essa mensalidade já foi paga.' : 'Essa assinatura já foi reativada.', 410);
  if (situacao === 'vencido') throw new Erro('Esse link venceu. Peça um novo para a equipe Faz e Conta.', 410);
  exigir(r.calc.primeira.valor > 0, 'Valor inválido. Fale com a gente pelo WhatsApp.');
  // Mensalidade pendente: paga no mesmo provedor e ambiente da assinatura, sempre só no cartão de crédito.
  const ambiente = link.tipo === 'pendente' ? a.asaas_ambiente : await ambienteCobranca();
  const provedor = link.tipo === 'pendente' ? a.provedor : await provedorCobranca();
  (provedor === 'mercadopago' ? mp : asaas).cfg(ambiente);
  const nosso = await one(`INSERT INTO checkouts (ambiente, reativa_assinatura_id, link_id, cupom_id, promocao_id, desconto, total_membros, valor_primeira, valor_seguintes, provedor)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
  [ambiente, a.id, link.id, r.cupom?.id || null, r.promo?.id || null, r.desconto ? JSON.stringify(r.desconto) : null,
    membros.length, r.calc.primeira.valor, r.calc.seguintes.valor, provedor]);
  const base = baseSite(req);
  try {
    const dados = { nosso, ambiente, base, voltar: `${base}/reativar/${link.token}`, total: membros.length, valor: r.calc.primeira.valor, cliente: a, endereco: a };
    res.json({ url: provedor === 'mercadopago' ? await abrirCheckoutMP(dados) : await abrirCheckout(dados) });
  } catch (err) {
    await falhaCheckout(nosso, err);
  }
}));

// Tela de Obrigado: só o primeiro nome (o pagamento é confirmado pelo aviso do Asaas, não por esta página).
router.get('/obrigado/:id', rota(async (req, res) => {
  const ck = await one('SELECT * FROM checkouts WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!ck) return res.json({ nome: null, confirmado: false });
  if (!ck.pago_em) {
    try {
      if (ck.provedor === 'mercadopago') await require('../lib/mp-assinaturas').concluirCheckoutMP(ck);
      else await require('../lib/conversao').verificarCheckout(ck);
    } catch (err) { console.error('obrigado: verificar checkout', err.message); }
  }
  const atual = await one(`SELECT c.pago_em, coalesce(l.nome, s.nome) AS nome FROM checkouts c
    LEFT JOIN leads l ON l.id = c.lead_id
    LEFT JOIN assinaturas a ON a.id = c.reativa_assinatura_id LEFT JOIN assinantes s ON s.id = a.assinante_id
    WHERE c.id = $1`, [ck.id]);
  res.json({ nome: atual.nome.split(' ')[0], confirmado: !!atual.pago_em });
}));

module.exports = router;
module.exports.idade = idade;
