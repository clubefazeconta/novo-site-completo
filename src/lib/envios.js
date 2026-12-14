// Envios: um por mensalidade. O envio nasce quando a mensalidade está prevista (Asaas, próximos 30 dias)
// ou quando o pagamento é confirmado (Mercado Pago e pagamentos que chegam sem previsão).
//
// Dois status independentes:
// - financeiro: vem da cobrança ligada ao envio (aguardando, atraso, confirmado, recusado, estornado).
//   Envio sem cobrança (antigo) conta como confirmado.
// - operacional: o status do envio (a_preparar, em_producao, embalado = "Preparada", enviado, entregue, cancelada).
// Uma box pode ser preparada antes do pagamento, mas só é despachada com o pagamento confirmado.
//
// Regras da box:
// - Temática: a cuja janela contém a data de referência (vencimento enquanto não pagou; data do pagamento depois),
//   uma vez por assinatura. A temática pausa a jornada e não avança a numeração.
// - Jornada: a próxima posição ainda não reservada por outro envio da assinatura.
// - Caderno Faz e Conta novo nos meses 1, 13, 25… de assinatura (contando os temáticos).
// - Prazo de postagem: data de referência + 5 dias úteis.
// Mês pago e jornada só contam quando o pagamento é confirmado (pago_confirmado_em). Tudo é idempotente.
const { tx, q, many } = require('../db');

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

const iso = (d) => (d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null);
const br = (d) => { const [y, m, dd] = iso(d).split('-'); return `${dd}/${m}/${y}`; };
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const DIAS_PREVISTO = 30;

// Status financeiro do envio, a partir da cobrança (alias c). Usado nas consultas do painel.
const FINANCEIRO_SQL = (c = 'c', e = 'e') => `CASE WHEN ${c}.id IS NULL THEN (CASE WHEN ${e}.antigo OR ${e}.pago_confirmado_em IS NOT NULL THEN 'confirmado' ELSE 'aguardando' END)
  WHEN ${c}.situacao = 'paga' THEN 'confirmado'
  WHEN ${c}.situacao = 'prevista' AND ${c}.vencimento < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'atraso'
  WHEN ${c}.situacao = 'prevista' THEN 'aguardando'
  WHEN ${c}.situacao IN ('atrasada', 'vencida_sem_resposta') THEN 'atraso'
  WHEN ${c}.situacao = 'recusada' THEN 'recusado' WHEN ${c}.situacao = 'estornada' THEN 'estornado' ELSE 'aguardando' END`;
// Pode despachar? Só com o pagamento contado (ou envio antigo) e a cobrança ainda paga (sem estorno).
const PAGO_SQL = (e = 'e') => `((${e}.antigo OR ${e}.pago_confirmado_em IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM cobrancas cp WHERE cp.id = ${e}.cobranca_id AND cp.situacao <> 'paga'))`;

// Temática que vale para a data, ainda não usada (nem reservada) por outro envio da assinatura.
async function tematicaPara(db, assinaturaId, data, ignorarEnvioId = 0) {
  return db.one(`SELECT b.* FROM boxes b WHERE b.tipo = 'tematica' AND $1::date BETWEEN b.janela_inicio AND b.janela_fim
      AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.assinatura_id = $2 AND e.box_id = b.id AND e.status <> 'cancelada' AND e.id <> $3)
    ORDER BY b.janela_inicio LIMIT 1`, [data, assinaturaId, ignorarEnvioId]);
}

// Próxima posição da jornada ainda livre: depois da última já contada e de toda posição reservada por outro envio.
async function proximaPosicao(db, a, ignorarEnvioId = 0) {
  const r = await db.one(`SELECT max(jornada_numero) AS m FROM envios WHERE assinatura_id = $1 AND status <> 'cancelada' AND id <> $2`, [a.id, ignorarEnvioId]);
  return Math.max(a.proxima_box_numero, (r.m ?? 0) + 1);
}
const boxDaJornada = async (db, numero) => (await db.one(`SELECT id FROM boxes WHERE tipo = 'jornada' AND numero = $1`, [numero]))?.id || null;

// Livre para mudar sem conversar com ninguém: ainda na fila, fora de lote.
const livre = (e) => e.status === 'a_preparar' && !e.lote_id;

async function marcarOcorrencia(db, envioId, texto) {
  await db.q(`UPDATE envios SET ocorrencia = concat_ws(E'\\n', ocorrencia, $2::text), ocorrencia_em = now(), atualizado_em = now()
    WHERE id = $1 AND (ocorrencia IS NULL OR position($2 in ocorrencia) = 0)`, [envioId, texto]);
}

// Envios previstos ainda não pagos, livres, reorganizados na ordem do vencimento (posições sem buracos).
async function renumerarPendentes(db, a) {
  const pend = await db.many(`SELECT * FROM envios WHERE assinatura_id = $1 AND jornada_numero IS NOT NULL AND pago_confirmado_em IS NULL
      AND status = 'a_preparar' AND lote_id IS NULL ORDER BY vencimento NULLS LAST, id`, [a.id]);
  if (!pend.length) return;
  const fixos = await db.one(`SELECT max(jornada_numero) AS m FROM envios WHERE assinatura_id = $1 AND status <> 'cancelada'
      AND jornada_numero IS NOT NULL AND id <> ALL($2)`, [a.id, pend.map((e) => e.id)]);
  let n = Math.max(a.proxima_box_numero, (fixos.m ?? 0) + 1);
  for (const e of pend) {
    if (e.jornada_numero !== n) {
      await db.q('UPDATE envios SET jornada_numero = $1, box_id = $2, atualizado_em = now() WHERE id = $3', [n, await boxDaJornada(db, n), e.id]);
    }
    n += 1;
  }
}

// Cria os envios que faltam e confirma os que foram pagos. Devolve { criados, confirmados }.
async function criarEnvios(assinaturaId) {
  return tx(async (db) => {
    const a = await db.one('SELECT * FROM assinaturas WHERE id = $1 FOR UPDATE', [assinaturaId]);
    if (!a) return { criados: 0, confirmados: 0 };
    if (a.status === 'cancelada') await cancelarEnviosFuturos(a.id, db);
    const inicio = (await db.one(`SELECT ($1::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date AS d`, [a.criado_em])).d;
    const limite = new Date(`${hoje()}T12:00:00Z`);
    limite.setUTCDate(limite.getUTCDate() + DIAS_PREVISTO);
    const promo = a.promocao_id ? await db.one('SELECT * FROM promocoes WHERE id = $1', [a.promocao_id]) : null;
    // Meses pagos nunca menos que os envios já pagos (ex.: cadastro de existente com "0 meses" e um envio antigo).
    const jaPagos = (await db.one(`SELECT count(*)::int AS n FROM envios WHERE assinatura_id = $1 AND status <> 'cancelada'
      AND (antigo OR pago_confirmado_em IS NOT NULL)`, [a.id])).n;
    if (jaPagos > a.meses_pagos) a.meses_pagos = jaPagos;
    // Assinante existente: a mensalidade em aberto que venceu pouco antes do cadastro também é desta assinatura
    // (ex.: venceu dia 12 e foi cadastrada dia 14). Vale tudo que vence depois da última mensalidade paga;
    // sem nenhuma paga, até 31 dias antes do cadastro.
    let inicioPrevistas = inicio;
    if (a.origem === 'existente') {
      const r = await db.one(`SELECT least($2::date, coalesce(
          (SELECT max(vencimento) + 1 FROM cobrancas WHERE assinatura_id = $1 AND situacao = 'paga' AND NOT historica),
          $2::date - 31)) AS d`, [a.id, inicio]);
      inicioPrevistas = r.d;
    }

    // 1. Mensalidades sem envio: pagas (depois do cadastro) ou, no Asaas, previstas para os próximos 30 dias.
    const novas = await db.many(`SELECT c.* FROM cobrancas c
      WHERE c.assinatura_id = $1 AND NOT c.historica AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.cobranca_id = c.id)
        AND ((c.situacao = 'paga' AND c.pago_em IS NOT NULL AND (c.pago_em >= $2 OR c.gerar_envio))
          OR ($3 AND c.situacao IN ('prevista', 'atrasada', 'vencida_sem_resposta', 'recusada') AND c.vencimento >= $5 AND c.vencimento <= $4))
      ORDER BY coalesce(c.vencimento, c.pago_em), c.id`,
    [a.id, inicio, a.status !== 'cancelada' && a.provedor === 'asaas', limite.toISOString().slice(0, 10), inicioPrevistas]);
    let criados = 0;
    for (const c of novas) {
      const paga = c.situacao === 'paga';
      // Envio previsto que ficou sem cobrança (ex.: mensalidade paga por link, com nova assinatura no Asaas): passa para este pagamento.
      if (paga) {
        const orfao = await db.one(`SELECT id FROM envios WHERE assinatura_id = $1 AND cobranca_id IS NULL AND NOT antigo
            AND pago_confirmado_em IS NULL AND status <> 'cancelada' ORDER BY vencimento NULLS LAST, id LIMIT 1`, [a.id]);
        if (orfao) {
          await db.q('UPDATE envios SET cobranca_id = $1, atualizado_em = now() WHERE id = $2', [c.id, orfao.id]);
          continue;
        }
      }
      const ref = iso(paga ? c.pago_em : c.vencimento);
      const tematica = await tematicaPara(db, a.id, ref);
      const numero = tematica ? null : await proximaPosicao(db, a);
      const boxId = tematica ? tematica.id : await boxDaJornada(db, numero);
      // Mês desta mensalidade: os já pagos + os previstos antes dela + 1.
      const pend = (await db.one(`SELECT count(*)::int AS n FROM envios WHERE assinatura_id = $1 AND status <> 'cancelada' AND NOT antigo AND pago_confirmado_em IS NULL`, [a.id])).n;
      const mes = a.meses_pagos + pend + 1;
      const levaDiario = mes % 12 === 1;
      const brinde = promo && promo.tipo === 'brinde' && (mes === 1 || promo.aplica_em === 'todas')
        ? { frase: promo.brinde_frase, imagem_id: promo.brinde_imagem_id } : null;
      await db.q(`INSERT INTO envios (assinatura_id, cobranca_id, box_id, jornada_numero, leva_diario, cor_diario_id, status, vencimento,
          pago_em, valor_pago, pago_confirmado_em, prazo, brinde)
        VALUES ($1,$2,$3,$4,$5,$6,'a_preparar',$7,$8,$9,$10,$11,$12)`,
      [a.id, c.id, boxId, numero, levaDiario, levaDiario ? a.cor_diario_id : null, iso(c.vencimento) || ref,
        paga ? ref : null, paga ? (c.valor_pago ?? c.valor_cheio) : null, paga ? new Date() : null, maisDiasUteis(ref, 5), brinde]);
      if (paga) {
        a.meses_pagos += 1;
        if (numero) a.proxima_box_numero = Math.max(a.proxima_box_numero, numero + 1);
      }
      criados += 1;
    }

    // 2. Envios previstos cujo pagamento foi confirmado: conta o mês, revalida temática e caderno, recalcula o prazo.
    const pagos = await db.many(`SELECT e.*, c.pago_em AS c_pago_em, coalesce(c.valor_pago, c.valor_cheio) AS c_valor, b.tipo AS box_tipo, b.nome AS box_nome
      FROM envios e JOIN cobrancas c ON c.id = e.cobranca_id LEFT JOIN boxes b ON b.id = e.box_id
      WHERE e.assinatura_id = $1 AND e.pago_confirmado_em IS NULL AND NOT e.antigo AND NOT c.historica AND e.status <> 'cancelada'
        AND c.situacao = 'paga' AND c.pago_em IS NOT NULL
      ORDER BY coalesce(e.vencimento, c.pago_em), e.id`, [a.id]);
    for (const e of pagos) {
      const pagoEm = iso(e.c_pago_em);
      a.meses_pagos += 1;
      await db.q(`UPDATE envios SET pago_em = $1, valor_pago = $2, pago_confirmado_em = now(),
          prazo = CASE WHEN status IN ('a_preparar', 'em_producao', 'embalado') THEN $3::date ELSE prazo END, atualizado_em = now() WHERE id = $4`,
      [pagoEm, e.c_valor, maisDiasUteis(pagoEm, 5), e.id]);

      // Temática pela data do pagamento.
      const deveria = await tematicaPara(db, a.id, pagoEm, e.id);
      const atualTematica = e.box_tipo === 'tematica' ? e.box_id : null;
      const mudou = (deveria?.id || null) !== atualTematica;
      let numero = e.jornada_numero;
      if (mudou && livre(e)) {
        if (deveria) {
          await db.q('UPDATE envios SET box_id = $1, jornada_numero = NULL, atualizado_em = now() WHERE id = $2', [deveria.id, e.id]);
          numero = null;
        } else {
          numero = await proximaPosicao(db, a, e.id);
          await db.q('UPDATE envios SET box_id = $1, jornada_numero = $2, atualizado_em = now() WHERE id = $3', [await boxDaJornada(db, numero), numero, e.id]);
        }
      } else if (mudou) {
        const prevista = atualTematica ? e.box_nome : `Box ${e.jornada_numero}`;
        const certa = deveria ? deveria.nome : 'a próxima box da jornada';
        await marcarOcorrencia(db, e.id, `Box prevista: ${prevista}. Pelo pagamento em ${br(pagoEm)}, seria ${certa}. Revise antes de despachar.`);
      }
      if (numero) a.proxima_box_numero = Math.max(a.proxima_box_numero, numero + 1);

      // Caderno Faz e Conta: confere o mês de verdade.
      const levaDiario = a.meses_pagos % 12 === 1;
      if (levaDiario !== e.leva_diario) {
        if (livre(e)) {
          await db.q('UPDATE envios SET leva_diario = $1, cor_diario_id = $2, atualizado_em = now() WHERE id = $3', [levaDiario, levaDiario ? a.cor_diario_id : null, e.id]);
        } else {
          await marcarOcorrencia(db, e.id, levaDiario ? 'Pelo mês pago, esta box deveria levar o Caderno Faz e Conta. Revise.' : 'Pelo mês pago, esta box não precisa do Caderno Faz e Conta. Revise.');
        }
      }
    }

    // 3. Estorno de mensalidade já contada: despacho bloqueado (pela situação da cobrança) e ocorrência para a equipe.
    const estornos = await db.many(`SELECT e.id FROM envios e JOIN cobrancas c ON c.id = e.cobranca_id
      WHERE e.assinatura_id = $1 AND c.situacao = 'estornada' AND e.status <> 'cancelada' AND NOT e.estorno_sinalizado`, [a.id]);
    for (const e of estornos) {
      await marcarOcorrencia(db, e.id, 'Pagamento estornado: despacho bloqueado. Revise com a família.');
      await db.q('UPDATE envios SET estorno_sinalizado = true WHERE id = $1', [e.id]);
    }

    await db.q('UPDATE assinaturas SET proxima_box_numero = $1, meses_pagos = $2, atualizado_em = now() WHERE id = $3', [a.proxima_box_numero, a.meses_pagos, a.id]);
    await renumerarPendentes(db, a);
    // Caderno nos previstos ainda livres: mês de cada um = meses pagos + posição na fila (caderno nos meses 1, 13, 25…).
    const prev = await db.many(`SELECT id, leva_diario, status, lote_id FROM envios WHERE assinatura_id = $1 AND NOT antigo AND pago_confirmado_em IS NULL
        AND status <> 'cancelada' ORDER BY vencimento NULLS LAST, id`, [a.id]);
    for (let i = 0; i < prev.length; i++) {
      const leva = (a.meses_pagos + i + 1) % 12 === 1;
      if (leva !== prev[i].leva_diario && livre(prev[i])) {
        await db.q('UPDATE envios SET leva_diario = $1, cor_diario_id = $2, atualizado_em = now() WHERE id = $3', [leva, leva ? a.cor_diario_id : null, prev[i].id]);
      }
    }
    return { criados, confirmados: pagos.length };
  });
}

// Assinatura cancelada: envios ainda não pagos e não despachados são cancelados. O histórico fica.
async function cancelarEnviosFuturos(assinaturaId, db = { q }) {
  await db.q(`UPDATE envios SET status = 'cancelada', cancelado_em = now(), lote_id = NULL, atualizado_em = now()
    WHERE assinatura_id = $1 AND status IN ('a_preparar', 'em_producao', 'embalado') AND pago_confirmado_em IS NULL`, [assinaturaId]);
}

// Cancelar um envio na mão (ex.: pagamento estornado ou recusado e a família desistiu).
// Se o mês já tinha sido contado, desconta; se era a última posição da jornada, ela volta a ficar livre.
async function cancelarEnvio(envioId) {
  return tx(async (db) => {
    const e = await db.one('SELECT * FROM envios WHERE id = $1 FOR UPDATE', [envioId]);
    if (!e) throw new (require('./util').Erro)('Envio não encontrado.');
    if (!['a_preparar', 'em_producao', 'embalado'].includes(e.status)) throw new (require('./util').Erro)('Só dá para cancelar um envio que ainda não foi despachado.');
    const a = await db.one('SELECT * FROM assinaturas WHERE id = $1 FOR UPDATE', [e.assinatura_id]);
    await db.q(`UPDATE envios SET status = 'cancelada', cancelado_em = now(), lote_id = NULL, atualizado_em = now() WHERE id = $1`, [e.id]);
    if (e.pago_confirmado_em) {
      const proxima = e.jornada_numero && e.jornada_numero === a.proxima_box_numero - 1 ? e.jornada_numero : a.proxima_box_numero;
      await db.q('UPDATE assinaturas SET meses_pagos = greatest(meses_pagos - 1, 0), proxima_box_numero = $1, atualizado_em = now() WHERE id = $2', [proxima, a.id]);
      a.proxima_box_numero = proxima;
    }
    await renumerarPendentes(db, a);
    return { ok: true };
  });
}

// Box da jornada cadastrada depois: os envios "Box a definir" com esse número passam a ter a box.
async function preencherBoxADefinir(box) {
  if (!box || box.tipo !== 'jornada') return;
  await q(`UPDATE envios SET box_id = $1, atualizado_em = now() WHERE box_id IS NULL AND jornada_numero = $2 AND status IN ('a_preparar', 'em_producao')`, [box.id, box.numero]);
}

// Rotina periódica: relê as cobranças do Asaas das assinaturas ativas e cria/confirma os envios.
// Só leitura no Asaas. Sem depender de alguém abrir a ficha.
async function planejarTodas() {
  const lista = await many(`SELECT id, provedor, asaas_assinatura_id FROM assinaturas WHERE status IN ('ativa', 'aguardando_pagamento')`);
  const { puxarCobrancas, finalizar } = require('./cobrancas');
  let ok = 0;
  for (const a of lista) {
    try {
      if (a.provedor === 'asaas' && String(a.asaas_assinatura_id || '').startsWith('sub_')) await puxarCobrancas(a.id);
      else await finalizar(a.id);
      ok += 1;
    } catch (err) {
      console.error(`planejar envios da assinatura ${a.id}:`, err.message);
    }
  }
  console.log(`envios: ${ok}/${lista.length} assinatura(s) conferida(s)`);
}

module.exports = { criarEnvios, cancelarEnviosFuturos, cancelarEnvio, preencherBoxADefinir, maisDiasUteis, planejarTodas, FINANCEIRO_SQL, PAGO_SQL };
