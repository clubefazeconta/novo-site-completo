// Leads: quem preencheu "Meus dados" no carrinho. Temperatura, observações e link de pagamento.
const crypto = require('crypto');
const express = require('express');
const { q, one, many, tx } = require('../../db');
const { rota, exigir, texto, numero, data, paginacao, soDigitos, cpfValido } = require('../../lib/util');
const { precosAtuais, promocaoAtiva, calcular } = require('../../lib/preco');

const router = express.Router();
const TEMPERATURAS = ['frio', 'morno', 'quente', 'perdido'];

router.get('/', rota(async (req, res) => {
  const aba = ['nao', 'conv', 'perd'].includes(req.query.aba) ? req.query.aba : 'nao';
  const filtros = {
    nao: `l.convertido_em IS NULL AND (l.temperatura IS NULL OR l.temperatura <> 'perdido')`,
    conv: `l.convertido_em IS NOT NULL`,
    perd: `l.convertido_em IS NULL AND l.temperatura = 'perdido'`,
  };
  const busca = texto(req.query.busca, 100);
  const params = [];
  let where = filtros[aba];
  if (busca) {
    params.push(`%${busca}%`, soDigitos(busca) || '-');
    where += ` AND (l.nome ILIKE $1 OR l.email ILIKE $1 OR l.cpf LIKE '%' || $2 || '%' OR regexp_replace(coalesce(l.whatsapp, ''), '\\D', '', 'g') LIKE '%' || $2 || '%')`;
  }
  const { limite, offset } = paginacao(req);
  const total = (await one(`SELECT count(*)::int AS n FROM leads l WHERE ${where}`, params)).n;
  const itens = await many(`SELECT l.id, coalesce(l.nome, l.email) AS nome, l.whatsapp, l.email, l.etapa, l.temperatura, l.perdido_em, l.observacoes, l.criado_em, l.convertido_em,
      l.email_cadastro_enviado_em,
      (SELECT count(*) FROM membros m WHERE m.lead_id = l.id)::int AS membros,
      a.codigo AS assinatura, a.origem,
      lk.expira_em AS link_expira_em, lk.pago_em AS link_pago_em, ck.recusado_em, ck.recusa_motivo
    FROM leads l
    LEFT JOIN LATERAL (SELECT recusado_em, recusa_motivo FROM checkouts WHERE lead_id = l.id ORDER BY id DESC LIMIT 1) ck ON true
    LEFT JOIN assinaturas a ON a.id = l.assinatura_id
    LEFT JOIN LATERAL (SELECT expira_em, pago_em FROM links_pagamento WHERE lead_id = l.id ORDER BY criado_em DESC LIMIT 1) lk ON true
    WHERE ${where} ORDER BY ${aba === 'conv' ? 'l.convertido_em' : aba === 'perd' ? 'l.perdido_em' : 'l.criado_em'} DESC
    LIMIT ${limite} OFFSET ${offset}`, params);
  const contagens = await one(`SELECT
      count(*) FILTER (WHERE ${filtros.nao})::int AS nao,
      count(*) FILTER (WHERE ${filtros.conv})::int AS conv,
      count(*) FILTER (WHERE ${filtros.perd})::int AS perd
    FROM leads l`);
  res.json({ total, itens, contagens });
}));

router.get('/:id', rota(async (req, res) => {
  const l = await one('SELECT * FROM leads WHERE id = $1', [req.params.id]);
  exigir(l, 'Lead não encontrado.');
  l.membros = await many('SELECT * FROM membros WHERE lead_id = $1 ORDER BY ordem, id', [l.id]);
  res.json(l);
}));

// Excluir lead: só quem nunca pagou (não convertido). Leva junto membros, links e checkouts do lead.
router.delete('/:id', rota(async (req, res) => {
  const r = await one('DELETE FROM leads WHERE id = $1 AND convertido_em IS NULL RETURNING id', [req.params.id]);
  exigir(r, 'Só dá para excluir lead que não pagou.');
  res.json({ ok: true });
}));

router.patch('/:id/temperatura', rota(async (req, res) => {
  const t = req.body.temperatura || null;
  exigir(t === null || TEMPERATURAS.includes(t), 'Temperatura inválida.');
  await q(`UPDATE leads SET temperatura = $1, perdido_em = CASE WHEN $1 = 'perdido' THEN now() ELSE NULL END, atualizado_em = now()
           WHERE id = $2 AND convertido_em IS NULL`, [t, req.params.id]);
  res.json({ ok: true });
}));

function membrosDoCorpo(lista) {
  exigir(Array.isArray(lista) && lista.length >= 2, 'A família precisa de pelo menos 2 membros (adulto e criança).');
  return lista.map((m, i) => {
    const nome = texto(m.nome, 120);
    exigir(nome, 'Preencha o nome de todos os membros.');
    return {
      nome, nascimento: data(m.nascimento),
      genero: ['feminino', 'masculino'].includes(m.genero) ? m.genero : 'nao_informado',
      tipo: i === 0 ? 'adulto' : i === 1 ? 'crianca' : 'extra', ordem: i,
    };
  });
}

router.put('/:id', rota(async (req, res) => {
  const b = req.body;
  // Lead que só deixou o e-mail no carrinho ainda não tem nome nem CPF.
  const nome = texto(b.nome, 120);
  const cpf = soDigitos(b.cpf) || null;
  exigir(!cpf || cpfValido(cpf), 'CPF inválido.');
  const email = texto(b.email, 160);
  exigir(email && /.+@.+\..+/.test(email), 'E-mail inválido.');
  const t = b.temperatura || null;
  exigir(t === null || TEMPERATURAS.includes(t), 'Temperatura inválida.');
  const membros = b.membros?.length ? membrosDoCorpo(b.membros) : null;
  await tx(async (db) => {
    const atual = await db.one('SELECT temperatura FROM leads WHERE id = $1', [req.params.id]);
    exigir(atual, 'Lead não encontrado.');
    await db.q(`UPDATE leads SET nome=$1, cpf=$2, email=$3, whatsapp=$4, cor_diario_id=$5, observacoes=$6, temperatura=$7,
                perdido_em = CASE WHEN $7 = 'perdido' THEN coalesce(perdido_em, now()) ELSE NULL END, atualizado_em=now() WHERE id=$8`,
    [nome, cpf, email, texto(b.whatsapp, 30), b.cor_diario_id || null, texto(b.observacoes, 2000), t, req.params.id]);
    if (membros) {
      await db.q('DELETE FROM membros WHERE lead_id = $1', [req.params.id]);
      for (const m of membros) {
        await db.q('INSERT INTO membros (lead_id, nome, nascimento, genero, tipo, ordem) VALUES ($1,$2,$3,$4,$5,$6)',
          [req.params.id, m.nome, m.nascimento, m.genero, m.tipo, m.ordem]);
      }
    }
  });
  res.json({ ok: true });
}));

// Prévia de valores para a janela "Gerar link".
async function previa(leadId, b) {
  const totalMembros = (await one('SELECT count(*)::int AS n FROM membros WHERE lead_id = $1', [leadId])).n;
  let desconto = null;
  if (b.desconto === 'cupom' && b.cupom_id) {
    const c = await one('SELECT * FROM cupons WHERE id = $1', [b.cupom_id]);
    if (c) desconto = { tipo: c.tipo_desconto, valor: c.valor, aplica_em: c.aplica_em, cupom_id: c.id };
    // Desconto a mais junto com o cupom (opcional).
    const v = numero(b.valor);
    if (desconto && v > 0) {
      const tipo = b.tipo === 'valor' ? 'valor' : 'percentual';
      if (tipo === 'percentual') exigir(v <= 100, 'O desconto em % vai até 100.');
      desconto.extra = { tipo, valor: v, aplica_em: b.aplica_em === 'todas' ? 'todas' : 'primeiro_mes' };
    }
  } else if (b.desconto === 'avulso') {
    const v = numero(b.valor);
    exigir(v > 0, 'Informe o valor do desconto.');
    const tipo = b.tipo === 'valor' ? 'valor' : 'percentual';
    if (tipo === 'percentual') exigir(v <= 100, 'O desconto em % vai até 100.');
    desconto = { tipo, valor: v, aplica_em: b.aplica_em === 'todas' ? 'todas' : 'primeiro_mes' };
  }
  const calc = calcular(await precosAtuais(), Math.max(2, totalMembros), await promocaoAtiva(), desconto);
  return { calc, desconto };
}

router.post('/:id/previa', rota(async (req, res) => {
  res.json((await previa(req.params.id, req.body)).calc);
}));

router.post('/:id/link', rota(async (req, res) => {
  const lead = await one('SELECT * FROM leads WHERE id = $1 AND convertido_em IS NULL', [req.params.id]);
  exigir(lead, 'Lead não encontrado ou já convertido.');
  const { calc, desconto } = await previa(lead.id, req.body);
  const token = 'L-' + crypto.randomBytes(6).toString('base64url');
  // Com cupom, os campos de desconto guardam o desconto a mais (se houver); sem cupom, o desconto avulso.
  const avulso = desconto && (desconto.cupom_id ? desconto.extra : desconto);
  await q(`INSERT INTO links_pagamento (token, tipo, lead_id, cupom_id, desconto_tipo, desconto_valor, desconto_aplica_em, expira_em)
           VALUES ($1, 'primeira', $2, $3, $4, $5, $6, now() + interval '7 days')`,
  [token, lead.id, desconto?.cupom_id || null, avulso ? avulso.tipo : null, avulso ? avulso.valor : null, avulso ? avulso.aplica_em : null]);
  const base = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  const url = `${base}/carrinho/${token}`;
  const primeiroNome = String(lead.nome || '').split(' ')[0];
  res.json({ url, calc, mensagem: `Oi${primeiroNome ? `, ${primeiroNome}` : ''}! Seu link para finalizar a assinatura da Faz e Conta: ${url}` });
}));

module.exports = router;
