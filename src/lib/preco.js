// Cálculo da mensalidade: plano + membros extras − promoção − cupom (ou desconto avulso).
// A promoção é aplicada primeiro; o cupom vale sobre o resultado.
const { one } = require('../db');

const r2 = (n) => Math.round(n * 100) / 100;

async function precosAtuais() {
  const rows = (await require('../db').many(`SELECT chave, valor FROM configuracoes WHERE chave IN ('preco_plano', 'valor_membro_extra')`));
  const m = Object.fromEntries(rows.map((r) => [r.chave, Number(r.valor)]));
  return { plano: m.preco_plano || 0, extra: m.valor_membro_extra || 0 };
}

async function promocaoAtiva() {
  return one(`SELECT * FROM promocoes WHERE encerrada_em IS NULL
    AND inicio <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (fim IS NULL OR fim >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
    ORDER BY criado_em DESC LIMIT 1`);
}

async function cupomValido(codigo) {
  if (!codigo) return null;
  return one(`SELECT c.*, p.tipo AS parceiro_tipo FROM cupons c LEFT JOIN parceiros p ON p.id = c.parceiro_id
    WHERE upper(c.codigo) = upper($1) AND c.encerrado_em IS NULL
      AND (c.validade IS NULL OR c.validade >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
      AND (c.limite_usos IS NULL OR (SELECT count(*) FROM assinaturas a WHERE a.cupom_id = c.id) < c.limite_usos)`, [codigo]);
}

function descontoDe(tipo, valor, base) {
  if (!tipo || !valor) return 0;
  return tipo === 'percentual' ? r2(base * valor / 100) : Math.min(base, Number(valor));
}

// totalMembros: quantidade total de membros (2 inclusos).
// desconto: { tipo: 'valor'|'percentual', valor, aplica_em, extra? } — cupom ou desconto avulso; extra = desconto a mais junto com o cupom.
function calcular({ plano, extra }, totalMembros, promocao, desconto) {
  const extras = Math.max(0, totalMembros - 2);
  const cheio = r2(plano + extras * extra);
  const mes = (primeiro) => {
    let v = cheio;
    let promo = 0;
    if (promocao && (primeiro || promocao.aplica_em === 'todas')) {
      if (promocao.tipo === 'membro_gratis') promo = Math.min(extras, promocao.qtd_membros || 0) * extra;
      if (promocao.tipo === 'desconto_valor') promo = Math.min(v, Number(promocao.valor));
      if (promocao.tipo === 'desconto_percentual') promo = r2(v * Number(promocao.valor) / 100);
    }
    v = r2(v - promo);
    let cup = 0;
    if (desconto && desconto.tipo && (primeiro || desconto.aplica_em === 'todas')) cup = descontoDe(desconto.tipo, Number(desconto.valor), v);
    v = r2(v - cup);
    // Desconto a mais (dado pela equipe junto com o cupom): vale sobre o resultado depois do cupom.
    const ex = desconto && desconto.extra;
    let aMais = 0;
    if (ex && (primeiro || ex.aplica_em === 'todas')) aMais = descontoDe(ex.tipo, Number(ex.valor), v);
    v = r2(v - aMais);
    return { valor: v, promocao: r2(promo), desconto: r2(cup + aMais) };
  };
  return { cheio, extras, primeira: mes(true), seguintes: mes(false) };
}

module.exports = { precosAtuais, promocaoAtiva, cupomValido, calcular };
