// Pesquisa de satisfação pública (/pesquisa/:token). O link vem no e-mail "Entregue", no lembrete
// e no botão "Responder" do painel do assinante. Uma resposta por envio, até o dia do próximo pagamento.
const express = require('express');
const { one, many, tx } = require('../db');
const { rota, Erro, exigir } = require('../lib/util');
const pesquisa = require('../lib/pesquisa');

const router = express.Router();
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];

const acessos = new Map();
function limitar(req, max) {
  const agora = Date.now();
  const a = acessos.get(req.ip);
  const atual = a && a.ate > agora ? a : { n: 0, ate: agora + 15 * 60 * 1000 };
  atual.n += 1;
  acessos.set(req.ip, atual);
  if (atual.n > max) throw new Erro('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
}

async function carregar(t) {
  const id = pesquisa.envioDoToken(t);
  exigir(id, 'Link inválido.');
  const e = await one(`SELECT e.id, e.codigo, e.status, e.entregue_em, e.antigo, a.dia_pagamento, s.nome,
      b.tipo AS box_tipo, b.numero AS box_numero, b.nome AS box_nome,
      EXISTS (SELECT 1 FROM respostas_pesquisa r WHERE r.envio_id = e.id) AS respondida
    FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    LEFT JOIN boxes b ON b.id = e.box_id WHERE e.id = $1`, [id]);
  if (!e) throw new Erro('Link inválido.', 404);
  return e;
}

router.get('/:token', rota(async (req, res) => {
  limitar(req, 120);
  const e = await carregar(req.params.token);
  const situacao = pesquisa.situacao(e, e.dia_pagamento, e.respondida);
  res.json({
    nome: String(e.nome || '').trim().split(/\s+/)[0],
    envio: e.codigo,
    box: e.box_tipo === 'tematica' ? e.box_nome : e.box_numero ? `Box ${e.box_numero}` : null,
    prazo: pesquisa.prazo(e.entregue_em, e.dia_pagamento),
    situacao,
    perguntas: situacao === 'aberta'
      ? await many('SELECT id, texto, tipo, opcoes, obrigatoria FROM perguntas_pesquisa WHERE ativa ORDER BY ordem, id')
      : [],
  });
}));

router.post('/:token', rota(async (req, res) => {
  limitar(req, 30);
  const e = await carregar(req.params.token);
  const sit = pesquisa.situacao(e, e.dia_pagamento, e.respondida);
  if (sit === 'respondida') throw new Erro('Essa pesquisa já foi respondida. Obrigado!', 409);
  if (sit !== 'aberta') throw new Erro('O prazo dessa pesquisa terminou.', 410);
  const perguntas = await many('SELECT * FROM perguntas_pesquisa WHERE ativa ORDER BY ordem, id');
  const dadas = req.body?.respostas && typeof req.body.respostas === 'object' ? req.body.respostas : {};

  // Confere cada resposta pelo tipo da pergunta.
  const linhas = [];
  for (const p of perguntas) {
    const v = dadas[p.id];
    let resposta = null;
    let foto = null;
    if (p.tipo === 'nota') {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= 5) resposta = n;
    } else if (p.tipo === 'sim_nao') {
      if (v === true || v === false) resposta = v;
    } else if (p.tipo === 'texto') {
      const s = String(v ?? '').trim().slice(0, 3000);
      if (s) resposta = s;
    } else if (p.tipo === 'unica') {
      if (p.opcoes.includes(v)) resposta = v;
    } else if (p.tipo === 'multipla') {
      const lista = Array.isArray(v) ? p.opcoes.filter((o) => v.includes(o)) : [];
      if (lista.length) resposta = lista;
    } else if (p.tipo === 'foto' && v && v.base64) {
      exigir(TIPOS_IMAGEM.includes(v.tipo_mime), 'Envie a foto em JPG ou PNG.');
      const dados = Buffer.from(String(v.base64), 'base64');
      exigir(dados.length > 0 && dados.length <= 8 * 1024 * 1024, 'A foto precisa ter até 8 MB.');
      foto = { nome: String(v.nome || 'foto').slice(0, 200), tipo: v.tipo_mime, dados };
    }
    if (p.obrigatoria && resposta === null && !foto) throw new Erro(`Responda: "${p.texto}"`);
    if (resposta !== null || foto) linhas.push({ p, resposta, foto });
  }
  exigir(linhas.length, 'Responda pelo menos uma pergunta.');

  await tx(async (db) => {
    const trava = await db.one('SELECT id FROM envios WHERE id = $1 FOR UPDATE', [e.id]);
    exigir(trava, 'Envio não encontrado.');
    const ja = await db.one('SELECT 1 FROM respostas_pesquisa WHERE envio_id = $1 LIMIT 1', [e.id]);
    if (ja) throw new Erro('Essa pesquisa já foi respondida. Obrigado!', 409);
    for (const l of linhas) {
      let fotoId = null;
      if (l.foto) fotoId = (await db.one('INSERT INTO arquivos (nome, tipo_mime, dados) VALUES ($1, $2, $3) RETURNING id', [l.foto.nome, l.foto.tipo, l.foto.dados])).id;
      await db.q(`INSERT INTO respostas_pesquisa (envio_id, pergunta_id, pergunta_texto, tipo, resposta, foto_id) VALUES ($1, $2, $3, $4, $5, $6)`,
        [e.id, l.p.id, l.p.texto, l.p.tipo, l.resposta === null ? null : JSON.stringify(l.resposta), fotoId]);
    }
  });
  res.json({ ok: true });
}));

module.exports = router;
