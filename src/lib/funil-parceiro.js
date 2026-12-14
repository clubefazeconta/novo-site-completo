// Funil do link do parceiro por mês (fuso de São Paulo): acessos (cliques no link), leads (e-mail no carrinho com o cupom)
// e assinantes (assinaturas com o cupom). Vai do primeiro mês com movimento até o mês atual, mais recente primeiro.
const { many } = require('../db');

async function funilParceiro(cupomId, cupomCodigo) {
  if (!cupomId) return [];
  const MES = `date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date`;
  return many(`
    WITH ev AS (
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date AS mes, 'a' AS t FROM cupom_acessos WHERE cupom_id = $1
      UNION ALL
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date, 'l' FROM leads WHERE upper(cupom_codigo) = upper($2) AND parceiro_id IS NULL
      UNION ALL
      SELECT date_trunc('month', criado_em AT TIME ZONE 'America/Sao_Paulo')::date, 's' FROM assinaturas WHERE cupom_id = $1
    ), meses AS (
      SELECT generate_series(least(coalesce((SELECT min(mes) FROM ev), ${MES}), ${MES}), ${MES}, interval '1 month')::date AS mes
    )
    SELECT to_char(m.mes, 'YYYY-MM-DD') AS mes,
           count(ev.t) FILTER (WHERE ev.t = 'a')::int AS acessos,
           count(ev.t) FILTER (WHERE ev.t = 'l')::int AS leads,
           count(ev.t) FILTER (WHERE ev.t = 's')::int AS assinantes
    FROM meses m LEFT JOIN ev ON ev.mes = m.mes GROUP BY m.mes ORDER BY m.mes DESC`, [cupomId, cupomCodigo]);
}

module.exports = { funilParceiro };
