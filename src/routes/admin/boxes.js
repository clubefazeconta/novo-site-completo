// Boxes da jornada (Box 1, 2, 3…) e temáticas (com janela de pagamento).
const express = require('express');
const { q, one, many } = require('../../db');
const { rota, Erro, exigir, texto, numero, data } = require('../../lib/util');
const { preencherBoxADefinir } = require('../../lib/envios');

const router = express.Router();

const campos = `b.*, (SELECT count(*) FROM envios e WHERE e.box_id = b.id)::int AS envios`;

router.get('/', rota(async (req, res) => {
  const jornada = await many(`SELECT ${campos} FROM boxes b WHERE tipo = 'jornada' ORDER BY numero`);
  const tematicas = await many(`SELECT ${campos} FROM boxes b WHERE tipo = 'tematica' ORDER BY janela_inicio DESC`);

  // Box que alguma família ativa vai receber na próxima cobrança e ainda não foi cadastrada.
  const faltando = await many(`SELECT a.proxima_box_numero AS numero, count(*)::int AS familias, min(c.vencimento) AS primeira_data
    FROM assinaturas a
    LEFT JOIN cobrancas c ON c.assinatura_id = a.id AND c.situacao = 'prevista'
    WHERE a.status <> 'cancelada'
      AND NOT EXISTS (SELECT 1 FROM boxes b WHERE b.tipo = 'jornada' AND b.numero = a.proxima_box_numero)
    GROUP BY a.proxima_box_numero ORDER BY a.proxima_box_numero`);
  const maiorNumero = jornada.length ? jornada[jornada.length - 1].numero : 0;
  res.json({ jornada, tematicas, faltando, proximo_numero: maiorNumero + 1 });
}));

function boxDoCorpo(b) {
  const tipo = b.tipo === 'tematica' ? 'tematica' : 'jornada';
  const capitulo = texto(b.capitulo, 200);
  const atividade = texto(b.atividade, 200);
  exigir(capitulo, 'Informe o capítulo da vida.');
  exigir(atividade, 'Informe a atividade.');
  const checklist = Array.isArray(b.checklist) ? b.checklist.map((i) => texto(i, 120)).filter(Boolean) : [];
  let numeroBox = null, nome = null, ini = null, fim = null;
  if (tipo === 'jornada') {
    numeroBox = parseInt(b.numero, 10);
    exigir(numeroBox > 0, 'Informe o número da box na jornada.');
  } else {
    nome = texto(b.nome, 120);
    exigir(nome, 'Dê um nome para a box temática (ex.: Natal 2026).');
    ini = data(b.janela_inicio);
    fim = data(b.janela_fim);
    exigir(ini && fim && fim > ini, 'Informe a janela de pagamento (início e fim).');
  }
  return [tipo, numeroBox, nome, capitulo, atividade, JSON.stringify(checklist),
    numero(b.comprimento_cm), numero(b.largura_cm), numero(b.altura_cm), numero(b.peso_kg), numero(b.peso_extra_membro_kg) || 0, ini, fim];
}

async function checarJanela(tipo, ini, fim, idAtual) {
  if (tipo !== 'tematica') return null;
  const choque = await one(`SELECT nome FROM boxes WHERE tipo = 'tematica' AND id <> coalesce($3, 0)
    AND daterange(janela_inicio, janela_fim, '[]') && daterange($1::date, $2::date, '[]')`, [ini, fim, idAtual || null]);
  if (choque) throw new Erro(`A janela se sobrepõe à de "${choque.nome}".`);
  const dias = (new Date(fim) - new Date(ini)) / 86400000 + 1;
  return dias < 28 || dias > 31 ? `A janela tem ${dias} dias. Com cerca de 1 mês, cada família cai nela exatamente uma vez.` : null;
}

router.post('/', rota(async (req, res) => {
  const v = boxDoCorpo(req.body);
  const aviso = await checarJanela(v[0], v[11], v[12]);
  const r = await one(`INSERT INTO boxes (tipo, numero, nome, capitulo, atividade, checklist, comprimento_cm, largura_cm, altura_cm, peso_kg, peso_extra_membro_kg, janela_inicio, janela_fim)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`, v);
  await preencherBoxADefinir(r);
  res.json({ ...r, aviso });
}));

router.put('/:id', rota(async (req, res) => {
  // Editar vale para os próximos envios; o histórico de quem já recebeu fica como estava.
  const v = boxDoCorpo(req.body);
  const aviso = await checarJanela(v[0], v[11], v[12], req.params.id);
  const r = await one(`UPDATE boxes SET tipo=$1, numero=$2, nome=$3, capitulo=$4, atividade=$5, checklist=$6, comprimento_cm=$7, largura_cm=$8,
                       altura_cm=$9, peso_kg=$10, peso_extra_membro_kg=$11, janela_inicio=$12, janela_fim=$13, atualizado_em=now() WHERE id=$14 RETURNING *`,
  [...v, req.params.id]);
  exigir(r, 'Box não encontrada.');
  await preencherBoxADefinir(r);
  res.json({ ...r, aviso });
}));

router.delete('/:id', rota(async (req, res) => {
  const n = await one('SELECT count(*)::int AS n FROM envios WHERE box_id = $1', [req.params.id]);
  if (n.n > 0) throw new Erro('Essa box já foi enviada para famílias e não pode ser excluída.');
  await q('DELETE FROM boxes WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
