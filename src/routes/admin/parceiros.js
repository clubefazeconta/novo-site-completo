// Parceiros e embaixadores: cadastro, quem usou o cupom e comissões por mês fechado.
const express = require('express');
const { q, one, many } = require('../../db');
const { rota, Erro, exigir, texto, numero, data, paginacao } = require('../../lib/util');

const { funilParceiro } = require('../../lib/funil-parceiro');

const router = express.Router();
const TIPOS = ['parceiro', 'embaixador1', 'embaixador2'];

// Cada cobrança paga de uma família que usou o cupom do parceiro, com a comissão daquela cobrança.
// A regra (percentual e "só a primeira" ou "todas") é a que valia no dia em que a família assinou.
// Cobranças históricas (conciliadas de assinaturas antigas do Asaas) não entram: eram do sistema antigo.
const COBRANCAS_COM_COMISSAO = `
  WITH pagas AS (
    SELECT c.id, c.pago_em, c.valor_pago, c.historica, a.id AS assinatura_id, a.codigo AS assinatura, s.nome AS assinante, s.codigo AS assinante_codigo,
           a.regra_comissao, cu.parceiro_id,
           row_number() OVER (PARTITION BY a.id ORDER BY c.pago_em, c.id) AS ordem
    FROM cobrancas c
    JOIN assinaturas a ON a.id = c.assinatura_id
    JOIN assinantes s ON s.id = a.assinante_id
    JOIN cupons cu ON cu.id = a.cupom_id
    WHERE c.situacao = 'paga' AND cu.parceiro_id = $1
  )
  SELECT *, date_trunc('month', pago_em)::date AS mes,
         CASE WHEN coalesce(regra_comissao->>'regra', 'todas') = 'primeira' AND ordem > 1 THEN 0
              ELSE round(valor_pago * coalesce((regra_comissao->>'percentual')::numeric, 0) / 100, 2) END AS comissao
  FROM pagas
  -- Regra "só a primeira": as mensalidades seguintes não geram comissão e nem entram no relatório.
  WHERE NOT (coalesce(regra_comissao->>'regra', 'todas') = 'primeira' AND ordem > 1) AND NOT historica`;

router.get('/', rota(async (req, res) => {
  const { limite, offset } = req.query.todos ? { limite: 1000, offset: 0 } : paginacao(req);
  const total = (await one('SELECT count(*)::int AS n FROM parceiros')).n;
  const itens = await many(`SELECT p.*, cu.codigo AS cupom,
      (SELECT count(*) FROM assinaturas a WHERE a.cupom_id = cu.id AND a.status <> 'cancelada')::int AS familias_ativas
    FROM parceiros p LEFT JOIN cupons cu ON cu.parceiro_id = p.id
    ORDER BY p.criado_em DESC LIMIT $1 OFFSET $2`, [limite, offset]);
  const hoje = `(now() AT TIME ZONE 'America/Sao_Paulo')::date`;
  for (const p of itens) {
    const r = await one(`SELECT coalesce(sum(comissao), 0) AS v FROM (${COBRANCAS_COM_COMISSAO}) x
                         WHERE mes = date_trunc('month', ${hoje})::date`, [p.id]);
    p.comissao_mes_atual = Number(r.v);
    const ant = await one(`SELECT coalesce(sum(comissao), 0) AS v, count(*)::int AS n,
        (SELECT pago_em FROM comissoes_pagas cp WHERE cp.parceiro_id = $1 AND cp.mes = date_trunc('month', ${hoje} - interval '1 month')::date) AS pago_em
      FROM (${COBRANCAS_COM_COMISSAO}) x WHERE mes = date_trunc('month', ${hoje} - interval '1 month')::date`, [p.id]);
    p.comissao_mes_anterior = Number(ant.v);
    p.status_mes_anterior = ant.n === 0 ? null : ant.pago_em ? 'pago' : 'pendente';
  }
  const mesAtual = (await one(`SELECT date_trunc('month', ${hoje})::date AS m`)).m;
  res.json({ total, itens, mes_atual: String(mesAtual).slice(0, 10) });
}));

function parceiroDoCorpo(b) {
  const nome = texto(b.nome, 120);
  exigir(nome, 'Informe o nome.');
  exigir(TIPOS.includes(b.tipo), 'Escolha o tipo.');
  return [nome, texto(b.email, 160), texto(b.documento, 30), texto(b.whatsapp, 30), texto(b.chave_pix, 160), b.tipo];
}
router.post('/', rota(async (req, res) => {
  res.json(await one('INSERT INTO parceiros (nome, email, documento, whatsapp, chave_pix, tipo) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', parceiroDoCorpo(req.body)));
}));
router.put('/:id', rota(async (req, res) => {
  // Mudar o tipo vale só para famílias que assinarem depois (cada assinatura guarda a regra do dia).
  const r = await one('UPDATE parceiros SET nome=$1, email=$2, documento=$3, whatsapp=$4, chave_pix=$5, tipo=$6, atualizado_em=now() WHERE id=$7 RETURNING *',
    [...parceiroDoCorpo(req.body), req.params.id]);
  exigir(r, 'Parceiro não encontrado.');
  res.json(r);
}));
router.delete('/:id', rota(async (req, res) => {
  const usos = await one(`SELECT count(*)::int AS n FROM assinaturas a JOIN cupons c ON c.id = a.cupom_id WHERE c.parceiro_id = $1`, [req.params.id]);
  if (usos.n > 0) throw new Erro('Esse parceiro já trouxe famílias e não pode ser excluído.');
  await q('DELETE FROM parceiros WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

router.get('/:id', rota(async (req, res) => {
  const p = await one(`SELECT p.*, cu.codigo AS cupom, cu.id AS cupom_id FROM parceiros p LEFT JOIN cupons cu ON cu.parceiro_id = p.id WHERE p.id = $1`, [req.params.id]);
  exigir(p, 'Parceiro não encontrado.');
  const meses = await many(`SELECT x.mes, sum(x.comissao) AS valor, count(DISTINCT x.assinatura_id)::int AS familias, count(*)::int AS pagamentos, sum(x.valor_pago) AS pago_familias,
       cp.pago_em, cp.observacao, cp.valor AS valor_pago
     FROM (${COBRANCAS_COM_COMISSAO}) x
     LEFT JOIN comissoes_pagas cp ON cp.parceiro_id = $1 AND cp.mes = x.mes
     GROUP BY x.mes, cp.pago_em, cp.observacao, cp.valor ORDER BY x.mes DESC`, [p.id]);
  const mesAtual = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01';
  for (const m of meses) {
    const iso = String(m.mes).slice(0, 10);
    m.mes = iso;
    m.valor = Number(m.valor);
    m.pago_familias = Number(m.pago_familias);
    m.status = iso === mesAtual ? 'em_andamento' : m.pago_em ? 'pago' : 'pendente';
  }
  const familias = await many(`SELECT a.id, a.codigo, a.status, a.criado_em, a.regra_comissao, s.nome, s.codigo AS assinante_codigo,
       (SELECT count(*) FROM cobrancas c WHERE c.assinatura_id = a.id AND c.situacao = 'paga')::int AS mensalidades_pagas
     FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id WHERE a.cupom_id = $1 ORDER BY a.criado_em DESC`, [p.cupom_id || 0]);
  const regra = await one(`SELECT valor FROM configuracoes WHERE chave = $1`, ['comissao_' + p.tipo]);
  const funil = await funilParceiro(p.cupom_id, p.cupom);
  res.json({ ...p, funil, regra_atual: regra ? (typeof regra.valor === 'string' ? JSON.parse(regra.valor) : regra.valor) : null, meses, familias });
}));

router.get('/:id/meses/:mes', rota(async (req, res) => {
  const mes = data(req.params.mes);
  exigir(mes, 'Mês inválido.');
  res.json(await many(`SELECT * FROM (${COBRANCAS_COM_COMISSAO}) x WHERE mes = date_trunc('month', $2::date)::date ORDER BY pago_em`, [req.params.id, mes]));
}));

router.post('/:id/meses/:mes/pagar', rota(async (req, res) => {
  const mes = data(req.params.mes);
  const pagoEm = data(req.body.pago_em);
  exigir(mes && pagoEm, 'Informe a data do pagamento.');
  let valor = numero(req.body.valor);
  if (valor === null) {
    valor = Number((await one(`SELECT coalesce(sum(comissao), 0) AS v FROM (${COBRANCAS_COM_COMISSAO}) x WHERE mes = date_trunc('month', $2::date)::date`, [req.params.id, mes])).v);
  }
  exigir(valor >= 0, 'Valor inválido.');
  await q(`INSERT INTO comissoes_pagas (parceiro_id, mes, valor, pago_em, observacao) VALUES ($1, date_trunc('month', $2::date)::date, $3, $4, $5)
           ON CONFLICT (parceiro_id, mes) DO UPDATE SET valor = EXCLUDED.valor, pago_em = EXCLUDED.pago_em, observacao = EXCLUDED.observacao`,
  [req.params.id, mes, valor, pagoEm, texto(req.body.observacao, 500)]);
  res.json({ ok: true });
}));

router.delete('/:id/meses/:mes/pagar', rota(async (req, res) => {
  const mes = data(req.params.mes);
  exigir(mes, 'Mês inválido.');
  await q(`DELETE FROM comissoes_pagas WHERE parceiro_id = $1 AND mes = date_trunc('month', $2::date)::date`, [req.params.id, mes]);
  res.json({ ok: true });
}));

module.exports = router;
module.exports.COBRANCAS_COM_COMISSAO = COBRANCAS_COM_COMISSAO;
