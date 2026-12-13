// Área Cobranças: mensalidades a vencer, vencidas, recusadas e confirmadas, para a equipe acompanhar e cobrar à mão.
// Nada é enviado sozinho: o botão do WhatsApp abre a conversa com a mensagem pronta e registra a data do contato.
const express = require('express');
const { one, many } = require('../../db');
const { rota, exigir, texto, hojeISO, paginacao } = require('../../lib/util');

const router = express.Router();

// Situação para a equipe. "prevista" com vencimento passado ainda sem aviso do Asaas também conta como vencida.
const SITUACAO = `CASE WHEN c.situacao = 'paga' THEN 'confirmada'
  WHEN c.situacao = 'recusada' THEN 'recusada'
  WHEN c.situacao = 'estornada' THEN 'estornada'
  WHEN c.situacao IN ('atrasada', 'vencida_sem_resposta') OR (c.situacao = 'prevista' AND c.vencimento < $1::date) THEN 'vencida'
  ELSE 'a_vencer' END`;

// Cartão da assinatura, pelo último pagamento confirmado. Sem informação na API: "não identificado" (não quer dizer que não tenha).
const CARTAO = `(SELECT CASE WHEN a.provedor = 'mercadopago' THEN 'mercadopago'
    WHEN up.forma_pagamento = 'DEBIT_CARD' THEN 'debito'
    WHEN up.forma_pagamento = 'CREDIT_CARD' AND up.cartao IS NOT NULL THEN 'credito'
    ELSE 'nao_identificado' END FROM (SELECT 1) x
  LEFT JOIN LATERAL (SELECT p.forma_pagamento, p.cartao FROM cobrancas p WHERE p.assinatura_id = a.id AND p.situacao = 'paga'
    ORDER BY p.pago_em DESC NULLS LAST, p.id DESC LIMIT 1) up ON true)`;
const CARTAO_DESC = `(SELECT p.cartao FROM cobrancas p WHERE p.assinatura_id = a.id AND p.situacao = 'paga' AND p.cartao IS NOT NULL
    ORDER BY p.pago_em DESC NULLS LAST, p.id DESC LIMIT 1)`;

const BASE = `FROM cobrancas c JOIN assinaturas a ON a.id = c.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
  WHERE NOT c.historica`;
const ABAS = ['vencidas', 'a_vencer', 'recusadas', 'confirmadas', 'sem_cartao', 'todas'];

router.get('/', rota(async (req, res) => {
  const hoje = hojeISO();
  const aba = ABAS.includes(req.query.aba) ? req.query.aba : 'vencidas';
  const params = [hoje];
  let where = BASE;
  // Em aberto só de assinaturas que não foram canceladas; confirmadas e todas mostram o histórico inteiro.
  const filtro = {
    vencidas: `AND a.status <> 'cancelada' AND ${SITUACAO} = 'vencida'`,
    a_vencer: `AND a.status <> 'cancelada' AND ${SITUACAO} = 'a_vencer'`,
    recusadas: `AND a.status <> 'cancelada' AND ${SITUACAO} = 'recusada'`,
    confirmadas: `AND ${SITUACAO} = 'confirmada'`,
    sem_cartao: `AND a.status <> 'cancelada' AND ${SITUACAO} IN ('a_vencer', 'vencida', 'recusada') AND ${CARTAO} IN ('debito', 'nao_identificado')`,
    todas: 'AND $1::date IS NOT NULL',
  }[aba];
  where += ` ${filtro}`;
  const busca = texto(req.query.busca, 100);
  if (busca) {
    params.push(`%${busca}%`, busca.toUpperCase());
    where += ` AND (s.nome ILIKE $2 OR upper(a.codigo) = $3 OR c.asaas_cobranca_id = $3 OR s.email ILIKE $2)`;
  }
  const { limite, offset } = paginacao(req);
  const total = (await one(`SELECT count(*)::int AS n ${where}`, params)).n;
  const ordem = aba === 'confirmadas' ? 'c.pago_em DESC NULLS LAST, c.id DESC' : aba === 'a_vencer' ? 'c.vencimento, c.id' : aba === 'todas' ? 'c.vencimento DESC NULLS LAST, c.id DESC' : 'c.vencimento, c.id';
  const itens = await many(`SELECT c.id, c.vencimento, c.pago_em, coalesce(c.valor_pago, c.valor_cheio) AS valor, c.forma_pagamento, c.link_fatura, c.ultimo_contato_em,
      c.asaas_cobranca_id, c.motivo, c.situacao AS situacao_bruta, ${SITUACAO} AS situacao,
      CASE WHEN c.situacao <> 'paga' AND c.vencimento < $1::date THEN ($1::date - c.vencimento) ELSE 0 END AS dias_atraso,
      a.id AS assinatura_id, a.codigo AS assinatura, a.provedor, a.status AS assinatura_status, s.nome AS assinante, s.whatsapp,
      ${CARTAO} AS cartao_situacao, ${CARTAO_DESC} AS cartao,
      (SELECT e.codigo FROM envios e WHERE e.cobranca_id = c.id LIMIT 1) AS envio
    ${where} ORDER BY ${ordem} LIMIT ${limite} OFFSET ${offset}`, params);

  const k = await one(`SELECT
      coalesce(sum(coalesce(c.valor_pago, c.valor_cheio)) FILTER (WHERE a.status <> 'cancelada' AND ${SITUACAO} = 'vencida'), 0) AS total_atraso,
      count(DISTINCT a.id) FILTER (WHERE a.status <> 'cancelada' AND ${SITUACAO} IN ('vencida', 'recusada'))::int AS inadimplentes,
      count(*) FILTER (WHERE a.status <> 'cancelada' AND ${SITUACAO} = 'a_vencer')::int AS a_vencer,
      count(*) FILTER (WHERE a.status <> 'cancelada' AND ${SITUACAO} = 'vencida')::int AS vencidas,
      count(*) FILTER (WHERE a.status <> 'cancelada' AND ${SITUACAO} = 'recusada')::int AS recusadas,
      count(*) FILTER (WHERE ${SITUACAO} = 'confirmada' AND c.pago_em >= date_trunc('month', $1::date))::int AS confirmadas_mes
    ${BASE}`, [hoje]);
  const semCartao = await one(`SELECT count(*)::int AS n FROM assinaturas a WHERE a.status <> 'cancelada' AND ${CARTAO} IN ('debito', 'nao_identificado')`);
  const w = (await one(`SELECT valor FROM configuracoes WHERE chave = 'atendimento'`))?.valor?.whatsapp || null;
  res.json({
    itens, total, aba,
    resumo: { ...k, total_atraso: Number(k.total_atraso), sem_cartao: semCartao.n },
    atendimento_whatsapp: w,
  });
}));

// A equipe abriu o WhatsApp para cobrar: guarda a data do último contato.
router.post('/:id/contato', rota(async (req, res) => {
  const r = await one('UPDATE cobrancas SET ultimo_contato_em = now(), atualizado_em = now() WHERE id = $1 RETURNING ultimo_contato_em', [req.params.id]);
  exigir(r, 'Cobrança não encontrada.');
  res.json(r);
}));

module.exports = router;
