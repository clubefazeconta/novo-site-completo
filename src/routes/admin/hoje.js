// Tela Hoje: números do topo e listas de ação.
const express = require('express');
const { one, many } = require('../../db');
const { rota } = require('../../lib/util');
const { painelWeb } = require('../../lib/asaas');

const router = express.Router();

router.get('/', rota(async (req, res) => {
  const mes = `date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')`;
  const n = await one(`SELECT
    (SELECT count(*) FROM leads WHERE convertido_em IS NULL AND temperatura IS NULL)::int AS novos_leads,
    (SELECT count(DISTINCT assinante_id) FROM assinaturas WHERE status = 'ativa')::int AS assinantes_ativos,
    (SELECT count(*) FROM assinantes s WHERE s.criado_em >= ${mes} AND EXISTS (SELECT 1 FROM assinaturas a WHERE a.assinante_id = s.id AND a.status = 'ativa'))::int AS assinantes_mes,
    (SELECT count(*) FROM assinaturas WHERE status = 'ativa')::int AS assinaturas_ativas,
    (SELECT count(*) FROM assinaturas WHERE status = 'ativa' AND criado_em >= ${mes})::int AS assinaturas_mes,
    (SELECT count(*) FROM envios WHERE status = 'pagamento_confirmado')::int AS na_fila,
    (SELECT count(*) FROM envios WHERE status = 'pagamento_confirmado' AND prazo <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)::int AS fila_urgente,
    (SELECT count(*) FROM envios WHERE status = 'em_producao')::int AS em_producao,
    (SELECT count(*) FROM lotes WHERE fechado_em IS NULL)::int AS lotes_abertos,
    (SELECT count(*) FROM assinaturas WHERE status = 'aguardando_pagamento')::int AS problemas_pagamento,
    (SELECT count(*) FROM cobrancas WHERE situacao = 'vencida_sem_resposta')::int AS cobrancas_conferir`);
  const leads = await many(`SELECT id, coalesce(nome, email) AS nome, etapa, criado_em FROM leads WHERE convertido_em IS NULL AND temperatura IS NULL ORDER BY criado_em DESC LIMIT 6`);
  const problemas = await many(`SELECT a.id, a.codigo, s.nome, c.vencimento, c.motivo, c.situacao
    FROM assinaturas a JOIN assinantes s ON s.id = a.assinante_id
    LEFT JOIN LATERAL (SELECT vencimento, motivo, situacao FROM cobrancas WHERE assinatura_id = a.id AND situacao IN ('recusada', 'atrasada') ORDER BY vencimento DESC LIMIT 1) c ON true
    WHERE a.status = 'aguardando_pagamento' ORDER BY c.vencimento NULLS LAST LIMIT 6`);
  const conferir = await many(`SELECT a.id, a.codigo, a.asaas_ambiente, s.nome, c.vencimento, c.asaas_cobranca_id, c.link_fatura
    FROM cobrancas c JOIN assinaturas a ON a.id = c.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    WHERE c.situacao = 'vencida_sem_resposta' ORDER BY c.vencimento LIMIT 6`);
  for (const c of conferir) c.asaas_web = painelWeb(c.asaas_ambiente);
  res.json({ ...n, leads, problemas, conferir });
}));

module.exports = router;
