// Envios: um por mensalidade paga. Nasce quando o pagamento é confirmado e entra na fila de produção.
// - Box: a temática cuja janela contém a data do pagamento (uma vez por assinatura; a jornada pausa),
//   senão a próxima da jornada. Box ainda não cadastrada: entra como "Box a definir".
// - Diário novo nos meses 1, 13, 25… de assinatura (contando os temáticos).
// - Prazo: data do pagamento + 5 dias úteis (segunda a sexta, sem feriados).
// - Só pagamentos com data igual ou depois do cadastro da assinatura no sistema.
const { tx, q } = require('../db');

function maisDiasUteis(iso, dias) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  let n = 0;
  while (n < dias) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) n += 1;
  }
  return d.toISOString().slice(0, 10);
}

// Cria os envios que faltam para as cobranças pagas de uma assinatura. Devolve quantos criou.
async function criarEnvios(assinaturaId) {
  return tx(async (db) => {
    const a = await db.one('SELECT * FROM assinaturas WHERE id = $1 FOR UPDATE', [assinaturaId]);
    if (!a) return 0;
    const pagas = await db.many(`SELECT c.* FROM cobrancas c
      WHERE c.assinatura_id = $1 AND c.situacao = 'paga' AND c.pago_em IS NOT NULL
        AND c.pago_em >= ($2::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date
        AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.cobranca_id = c.id)
      ORDER BY c.pago_em, c.id`, [a.id, a.criado_em]);
    if (!pagas.length) return 0;
    const promo = a.promocao_id ? await db.one('SELECT * FROM promocoes WHERE id = $1', [a.promocao_id]) : null;
    let proxima = a.proxima_box_numero;
    let meses = a.meses_pagos;
    for (const c of pagas) {
      const pagoEm = String(c.pago_em).slice(0, 10);
      const tematica = await db.one(`SELECT b.* FROM boxes b WHERE b.tipo = 'tematica' AND $1::date BETWEEN b.janela_inicio AND b.janela_fim
          AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.assinatura_id = $2 AND e.box_id = b.id)
        ORDER BY b.janela_inicio LIMIT 1`, [pagoEm, a.id]);
      let boxId = null;
      let jornadaNumero = null;
      if (tematica) {
        boxId = tematica.id;
      } else {
        jornadaNumero = proxima;
        const b = await db.one(`SELECT id FROM boxes WHERE tipo = 'jornada' AND numero = $1`, [proxima]);
        boxId = b ? b.id : null;
        proxima += 1;
      }
      meses += 1;
      const levaDiario = meses % 12 === 1;
      const brinde = promo && promo.tipo === 'brinde' && (meses === 1 || promo.aplica_em === 'todas')
        ? { frase: promo.brinde_frase, imagem_id: promo.brinde_imagem_id } : null;
      await db.q(`INSERT INTO envios (assinatura_id, cobranca_id, box_id, jornada_numero, leva_diario, cor_diario_id, status, pago_em, valor_pago, prazo, brinde)
        VALUES ($1,$2,$3,$4,$5,$6,'pagamento_confirmado',$7,$8,$9,$10)`,
      [a.id, c.id, boxId, jornadaNumero, levaDiario, levaDiario ? a.cor_diario_id : null, pagoEm,
        c.valor_pago ?? c.valor_cheio, maisDiasUteis(pagoEm, 5), brinde]);
    }
    await db.q('UPDATE assinaturas SET proxima_box_numero = $1, meses_pagos = $2, atualizado_em = now() WHERE id = $3', [proxima, meses, a.id]);
    return pagas.length;
  });
}

// Box da jornada cadastrada depois do pagamento: os envios "Box a definir" com esse número passam a ter a box.
async function preencherBoxADefinir(box) {
  if (!box || box.tipo !== 'jornada') return;
  await q(`UPDATE envios SET box_id = $1, atualizado_em = now() WHERE box_id IS NULL AND jornada_numero = $2 AND status IN ('pagamento_confirmado', 'em_producao')`, [box.id, box.numero]);
}

module.exports = { criarEnvios, preencherBoxADefinir, maisDiasUteis };
