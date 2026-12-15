// Testes dos 14 cenários do documento "Melhorias no painel administrativo".
// Roda o servidor no mesmo processo, com o Asaas simulado (nenhuma chamada real, nenhuma cobrança real).
const REPO = require('path').resolve(__dirname, '..');
process.env.DATABASE_URL = 'postgresql://postgres@localhost:5433/fc_teste?host=/tmp';
process.env.JWT_SECRET = 'teste';
process.env.PORT = '3099';
process.env.ASAAS_API_KEY = 'falsa-so-para-teste';
process.env.RESEND_API_KEY = 'falsa-so-para-teste';
// Resend simulado: nenhum e-mail sai de verdade.
const fetchReal = global.fetch;
const EMAILS = [];
process.env.ADMIN_PASSWORD = 'senha-de-teste';
global.fetch = async (url, op) => (String(url).includes('resend.com')
  ? (EMAILS.push(JSON.parse(op.body)), new Response(JSON.stringify({ id: 'email_teste' }), { status: 200, headers: { 'content-type': 'application/json' } })) : fetchReal(url, op));

// ---------- Asaas simulado ----------
const A = { subs: {}, pays: {}, chamadas: [] };
const asaas = require(`${REPO}/src/lib/asaas`);
const pagina = (arr) => ({ data: arr, hasMore: false, totalCount: arr.length });
asaas.get = async (caminho, params) => {
  A.chamadas.push(['GET', caminho, params]);
  if (caminho === '/payments') {
    const lista = Object.values(A.pays).filter((p) => (!params.subscription || p.subscription === params.subscription) && (!params.customer || p.customer === params.customer));
    return pagina(lista);
  }
  if (caminho === '/subscriptions') return pagina(Object.values(A.subs).filter((s) => !params.customer || s.customer === params.customer));
  let m = caminho.match(/^\/subscriptions\/(.+)$/);
  if (m) return A.subs[decodeURIComponent(m[1])];
  m = caminho.match(/^\/payments\/(.+)$/);
  if (m) return A.pays[decodeURIComponent(m[1])];
  if (caminho === '/customers') return pagina([]);
  throw new Error(`GET não simulado: ${caminho}`);
};
asaas.put = async (caminho, corpo) => { A.chamadas.push(['PUT', caminho, corpo]); return { ok: true }; };
asaas.post = async (caminho, corpo) => { A.chamadas.push(['POST', caminho, corpo]); return { ok: true }; };
asaas.del = async (caminho) => { A.chamadas.push(['DEL', caminho]); const id = caminho.split('/').pop(); delete A.pays[id]; return { deleted: true }; };

const pay = (id, sub, vencimento, status, extra = {}) => {
  A.pays[id] = { id, subscription: sub, customer: A.subs[sub]?.customer || 'cus_cris', dueDate: vencimento, status, value: 127.31, originalValue: 127.31,
    billingType: 'CREDIT_CARD', invoiceUrl: `https://www.asaas.com/i/${id}`, ...extra };
};

const { q, one, many } = require(`${REPO}/src/db`);
const jwt = require(`${REPO}/node_modules/jsonwebtoken`);
const COOKIE = `sessao_admin=${jwt.sign({ admin: true, email: 'contato@clubefazeconta.com.br' }, 'teste')}`;
async function api(metodo, caminho, corpo) {
  const r = await fetch(`http://localhost:3099/api/admin${caminho}`, { method: metodo, headers: { cookie: COOKIE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}

let ok = 0;
let falhas = 0;
function confere(cond, nome, detalhe = '') {
  if (cond) { ok += 1; console.log(`  ✓ ${nome}`); } else { falhas += 1; console.log(`  ✗ ${nome} ${detalhe}`); }
}
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dia = (n) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function preparar() {
  await q(`TRUNCATE envios, cobrancas, membros, assinaturas, assinantes, boxes, lotes, emails_enviados RESTART IDENTITY CASCADE`);
  for (let n = 1; n <= 8; n++) await q(`INSERT INTO boxes (tipo, numero, capitulo, atividade) VALUES ('jornada', $1, 'Cap', $2)`, [n, `Atividade ${n}`]);
  // Temática de Natal: janela em volta de hoje até o fim do mês que vem (cobre o vencimento previsto).
  await q(`INSERT INTO boxes (tipo, nome, capitulo, atividade, janela_inicio, janela_fim) VALUES ('tematica', 'Natal — Guirlanda', 'Natal', 'Guirlanda', $1, $2)`, [dia(1), dia(10)]);
  await q(`INSERT INTO cores_diario (nome, hex, ativa) VALUES ('Rosa', '#E8B4A8', true) ON CONFLICT DO NOTHING`).catch(() => {});
}

async function criarCrislaine() {
  const s = await one(`INSERT INTO assinantes (nome, cpf, email, whatsapp, asaas_cliente_id) VALUES ('Crislaine dos Santos Dombrovski', '52998224725', 'cris@ex.com', '47999998888', 'cus_cris') RETURNING id`);
  const a = await one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, cep, rua, numero, bairro, cidade, uf,
      proxima_box_numero, meses_pagos, origem, asaas_ambiente, criado_em)
    VALUES ($1, 'ativa', 14, 127.31, 'sub_atual', '89205650', 'Rua dos Ipês', '354', 'Boa Vista', 'Joinville', 'SC', 6, 5, 'existente', 'producao', now() - interval '3 days') RETURNING *`, [s.id]);
  await q(`INSERT INTO membros (assinatura_id, nome, nascimento, genero, tipo, ordem) VALUES ($1, 'Crislaine', '1990-05-26', 'feminino', 'adulto', 0), ($1, 'Manuella', '2025-04-21', 'feminino', 'crianca', 1)`, [a.id]);
  // Envios antigos cadastrados à mão (Box 1 a 5), já entregues. Criados hoje (importação), mas com datas reais antigas.
  const antigos = [[2, '2026-08-02'], [1, '2026-07-02'], [3, '2026-09-02'], [4, '2026-10-02'], [5, '2026-11-14']];
  for (const [n, d] of antigos) {
    await q(`INSERT INTO envios (assinatura_id, box_id, status, pago_em, valor_pago, enviado_em, entregue_em, logistica, antigo, pago_confirmado_em)
      VALUES ($1, (SELECT id FROM boxes WHERE tipo='jornada' AND numero=$2), 'entregue', $3, 127.31, $3, $3, 'propria', true, now())`, [a.id, n, d]);
  }
  A.subs.sub_atual = { id: 'sub_atual', customer: 'cus_cris', status: 'ACTIVE', value: 127.31, description: 'Crislaine (2 membros)', nextDueDate: dia(32) };
  A.subs.sub_antiga = { id: 'sub_antiga', customer: 'cus_cris', status: 'INACTIVE', value: 127.30, description: 'Box mensal - Cris e Manu' };
  pay('pay_nov', 'sub_atual', '2026-11-14', 'RECEIVED', { paymentDate: '2026-11-13', clientPaymentDate: '2026-11-13', creditCard: { creditCardNumber: '1234', creditCardBrand: 'MASTERCARD' } });
  pay('pay_dez', 'sub_atual', dia(1), 'PENDING');
  pay('pay_jan', 'sub_atual', dia(32), 'PENDING');
  for (const [id, d] of [['pay_jul', '2026-07-02'], ['pay_ago', '2026-08-02'], ['pay_set', '2026-09-02'], ['pay_out', '2026-10-02']]) {
    pay(id, 'sub_antiga', d, 'RECEIVED', { paymentDate: d, clientPaymentDate: d, value: 127.30 });
  }
  return a;
}

const { puxarCobrancas } = require(`${REPO}/src/lib/cobrancas`);
const envio = (id) => one(`SELECT e.*, b.nome AS box_nome, b.numero AS box_numero FROM envios e LEFT JOIN boxes b ON b.id = e.box_id WHERE e.id = $1`, [id]);
const daCobranca = (asaasId) => one(`SELECT e.*, b.nome AS box_nome, b.numero AS box_numero FROM envios e JOIN cobrancas c ON c.id = e.cobranca_id LEFT JOIN boxes b ON b.id = e.box_id WHERE c.asaas_cobranca_id = $1`, [asaasId]);
const assin = (id) => one('SELECT * FROM assinaturas WHERE id = $1', [id]);
const emails = (chave, ref) => one(`SELECT count(*)::int AS n FROM emails_enviados WHERE chave = $1 AND referencia = $2`, [chave, ref]);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  require(`${REPO}/index.js`);
  await espera(1200);
  await preparar();
  const cris = await criarCrislaine();

  console.log('\n1. Envio criado antes do pagamento');
  await puxarCobrancas(cris.id);
  let dez = await daCobranca('pay_dez');
  confere(dez && dez.status === 'a_preparar' && !dez.pago_em && !dez.pago_confirmado_em, 'envio previsto existe, sem pagamento contado');
  confere(dez && String(dez.vencimento).slice(0, 10) === dia(1), 'tem a data de vencimento da mensalidade');
  confere(!(await daCobranca('pay_jan')), 'mensalidade fora dos 30 dias não gera envio');
  confere(!(await daCobranca('pay_nov')), 'pagamento anterior ao cadastro não gera envio novo');
  let a = await assin(cris.id);
  confere(a.meses_pagos === 5 && a.proxima_box_numero === 6, 'meses pagos e jornada não mudam com pagamento pendente', JSON.stringify([a.meses_pagos, a.proxima_box_numero]));
  confere((await emails('pagamento_confirmado', `envio:${dez.id}`)).n === 0, 'nenhum e-mail de pagamento antes de pagar');

  console.log('\n6/7. Temática de Natal para a Crislaine, Box 6 preservada');
  confere(dez.box_nome === 'Natal — Guirlanda' && dez.jornada_numero === null, 'próximo envio é Natal — Guirlanda', `${dez.box_nome}/${dez.jornada_numero}`);
  confere(!dez.leva_diario, 'não leva outro Caderno Faz e Conta');
  confere(!(await one(`SELECT 1 FROM envios WHERE assinatura_id = $1 AND jornada_numero = 6`, [cris.id])), 'Box 6 não foi criada para dezembro');

  console.log('\n2/3. Preparar antes do pagamento, despacho bloqueado');
  const lote = await api('POST', '/producao/lotes', { envio_ids: [dez.id] });
  confere(lote.id, 'lote criado com envio ainda não pago', lote.erro);
  await q(`UPDATE envios SET status = 'embalado' WHERE id = $1`, [dez.id]);
  const fila = await api('GET', `/producao/lotes/${lote.id}`);
  const noLote = fila.envios?.find((x) => x.id === dez.id);
  confere(noLote && noLote.financeiro === 'aguardando' && noLote.pode_despachar === false, 'no lote aparece "aguardando pagamento" e sem despacho');
  const et = await api('POST', `/producao/envios/${dez.id}/etiqueta`, { logistica: 'propria', entregador: 'João' });
  confere(et.status === 400 || /pagamento/i.test(et.erro || ''), 'gerar etiqueta é recusado sem pagamento', JSON.stringify(et));
  const massa = await api('POST', `/producao/lotes/${lote.id}/etiquetas`, { envio_ids: [dez.id], entregador: 'João' });
  confere(massa.puladas?.some((p) => /pagamento/.test(p.motivo)), 'etiquetas em massa pulam o envio sem pagamento');
  confere((await envio(dez.id)).status === 'embalado', 'continua preparada (não foi despachada)');

  console.log('\n4/5. Pagamento confirmado libera o mesmo envio; reprocessar não duplica');
  A.pays.pay_dez.status = 'RECEIVED';
  A.pays.pay_dez.paymentDate = dia(1);
  A.pays.pay_dez.clientPaymentDate = dia(1);
  for (let i = 0; i < 3; i++) await puxarCobrancas(cris.id);
  const qtd = await one(`SELECT count(*)::int AS n FROM envios e JOIN cobrancas c ON c.id = e.cobranca_id WHERE c.asaas_cobranca_id = 'pay_dez'`);
  confere(qtd.n === 1, 'continua um envio só para a mensalidade');
  dez = await envio(dez.id);
  confere(dez.pago_em && dez.pago_confirmado_em, 'pagamento registrado no mesmo envio');
  a = await assin(cris.id);
  confere(a.meses_pagos === 6, 'mês contado uma vez só', String(a.meses_pagos));
  confere(a.proxima_box_numero === 6, 'jornada continua na Box 6 depois do Natal', String(a.proxima_box_numero));
  await espera(400);
  confere((await emails('pagamento_confirmado', `envio:${dez.id}`)).n === 1, 'um e-mail de pagamento confirmado');
  const et2 = await api('POST', `/producao/envios/${dez.id}/etiqueta`, { logistica: 'propria', entregador: 'João' });
  confere(!et2.erro, 'com pagamento, a etiqueta sai', et2.erro);

  console.log('\n7. Próxima mensalidade (dentro de 30 dias) vira a Box 6');
  A.pays.pay_jan.dueDate = dia(20);
  await puxarCobrancas(cris.id);
  const jan = await daCobranca('pay_jan');
  confere(jan && jan.jornada_numero === 6 && jan.box_numero === 6, 'envio de janeiro reserva a Box 6', jan && `${jan.jornada_numero}`);
  await puxarCobrancas(cris.id);
  confere((await one(`SELECT count(*)::int AS n FROM envios WHERE assinatura_id = $1 AND jornada_numero = 6`, [cris.id])).n === 1, 'duas sincronizações não reservam a Box 6 duas vezes');

  console.log('\n9. Histórico em ordem cronológica');
  const ficha = await api('GET', `/assinaturas/${cris.id}`);
  const datas = ficha.envios.map((e) => String(e.enviado_em || e.pago_em || e.vencimento).slice(0, 10));
  confere(datas.every((d, i) => i === 0 || datas[i - 1] >= d), 'do mais recente para o mais antigo', datas.join(' > '));
  confere(ficha.envios.at(-1).box_numero === 1, 'Box 1 (julho) é a última da lista');

  console.log('\n10. Conciliação de pagamentos antigos');
  const conc = await api('GET', `/assinaturas/${cris.id}/conciliar`);
  const antiga = conc.outras?.find((s) => s.id === 'sub_antiga');
  confere(antiga && antiga.cobrancas.length === 4, 'lista a assinatura antiga e as 4 cobranças');
  confere(antiga && antiga.cobrancas.every((c) => c.envio_sugerido), 'sugere o envio de cada pagamento pela data');
  const novInfo = conc.sem_envio?.find((c) => c.asaas_cobranca_id === 'pay_nov');
  confere(novInfo && novInfo.envio_sugerido, 'pagamento de novembro (antes do cadastro) aparece sem envio, com sugestão');
  const antesEnvios = (await one('SELECT count(*)::int AS n FROM envios WHERE assinatura_id = $1', [cris.id])).n;
  const antesMeses = (await assin(cris.id)).meses_pagos;
  const r10 = await api('POST', `/assinaturas/${cris.id}/conciliar`, {
    importar: antiga.cobrancas.map((c) => ({ asaas_cobranca_id: c.id, envio_id: c.envio_sugerido })),
    vincular: [{ cobranca_id: novInfo.id, envio_id: novInfo.envio_sugerido }],
  });
  confere(r10.importadas === 4 && r10.ligadas === 5, 'importa 4 e liga 5 pagamentos a envios', JSON.stringify(r10));
  await puxarCobrancas(cris.id);
  confere((await one('SELECT count(*)::int AS n FROM envios WHERE assinatura_id = $1', [cris.id])).n === antesEnvios, 'nenhum envio novo criado');
  confere((await assin(cris.id)).meses_pagos === antesMeses, 'meses pagos não mudam');
  confere((await one(`SELECT count(*)::int AS n FROM emails_enviados e JOIN envios v ON 'envio:' || v.id = e.referencia WHERE v.antigo`)).n === 0, 'nenhum e-mail para envios antigos');
  const julho = await one(`SELECT c.asaas_cobranca_id, c.historica FROM envios e JOIN cobrancas c ON c.id = e.cobranca_id JOIN boxes b ON b.id = e.box_id WHERE e.assinatura_id = $1 AND b.numero = 1`, [cris.id]);
  confere(julho && julho.asaas_cobranca_id === 'pay_jul' && julho.historica, 'Box 1 ligada ao pagamento de julho, como histórico');
  const r10b = await api('POST', `/assinaturas/${cris.id}/conciliar`, { importar: [{ asaas_cobranca_id: 'pay_jul', envio_id: null }] });
  confere(r10b.importadas === 0, 'importar de novo não duplica');
  A.pays.pay_outra = { id: 'pay_outra', subscription: 'sub_x', customer: 'cus_outra', dueDate: '2026-06-01', status: 'RECEIVED', value: 10 };
  const r10c = await api('POST', `/assinaturas/${cris.id}/conciliar`, { importar: [{ asaas_cobranca_id: 'pay_outra' }] });
  confere(r10c.erro && /não é deste cliente/.test(r10c.erro), 'recusa cobrança de outro cliente');

  console.log('\n8. Meses pagos e Caderno Faz e Conta numa assinatura nova');
  const s2 = await one(`INSERT INTO assinantes (nome, cpf, email, whatsapp) VALUES ('Ana Nova', '11144477735', 'ana@ex.com', '11988887777') RETURNING id`);
  const a2 = await one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, asaas_ambiente, cor_diario_id, criado_em)
    VALUES ($1, 'ativa', 5, 159, 'sub_ana', 'producao', (SELECT id FROM cores_diario LIMIT 1), now() - interval '1 day') RETURNING *`, [s2.id]);
  A.subs.sub_ana = { id: 'sub_ana', customer: 'cus_ana', status: 'ACTIVE', value: 159 };
  pay('pay_ana1', 'sub_ana', hoje, 'CONFIRMED', { customer: 'cus_ana', paymentDate: hoje, value: 159 });
  pay('pay_ana2', 'sub_ana', dia(25), 'PENDING', { customer: 'cus_ana', value: 159 });
  await puxarCobrancas(a2.id);
  const ana1 = await daCobranca('pay_ana1');
  const ana2 = await daCobranca('pay_ana2');
  confere(ana1 && ana1.leva_diario && ana1.box_numero === 1, 'primeira box (paga) leva o caderno e é a Box 1');
  confere(ana2 && !ana2.leva_diario && ana2.jornada_numero === 2 && !ana2.pago_confirmado_em, 'segunda (prevista) é a Box 2, sem caderno, sem contar mês');
  const a2b = await assin(a2.id);
  confere(a2b.meses_pagos === 1 && a2b.proxima_box_numero === 2, 'meses pagos 1, próxima Box 2', JSON.stringify([a2b.meses_pagos, a2b.proxima_box_numero]));
  // Mês 13: caderno novo.
  const s3 = await one(`INSERT INTO assinantes (nome, cpf, email) VALUES ('Bia Treze', '39053344705', 'bia@ex.com') RETURNING id`);
  const a3 = await one(`INSERT INTO assinaturas (assinante_id, status, valor_mensal, asaas_assinatura_id, asaas_ambiente, proxima_box_numero, meses_pagos, criado_em)
    VALUES ($1, 'ativa', 159, 'sub_bia', 'producao', 13, 12, now() - interval '1 day') RETURNING *`, [s3.id]);
  A.subs.sub_bia = { id: 'sub_bia', customer: 'cus_bia', status: 'ACTIVE', value: 159 };
  pay('pay_bia', 'sub_bia', dia(10), 'PENDING', { customer: 'cus_bia', value: 159 });
  await puxarCobrancas(a3.id);
  confere((await daCobranca('pay_bia'))?.leva_diario === true, 'mês 13 leva caderno novo');

  console.log('\n11. Pagamentos atrasados e recusados na área Cobranças');
  pay('pay_ana2', 'sub_ana', dia(-3), 'OVERDUE', { customer: 'cus_ana', value: 159, originalValue: 159 });
  await puxarCobrancas(a2.id);
  await q(`INSERT INTO cobrancas (assinatura_id, vencimento, valor_cheio, situacao, motivo) VALUES ($1, $2, 159, 'recusada', 'Cartão recusado (teste)')`, [a3.id, dia(-1)]);
  const venc = await api('GET', '/cobrancas?aba=vencidas');
  const linhaAna = venc.itens?.find((c) => c.asaas_cobranca_id === 'pay_ana2');
  confere(linhaAna && linhaAna.dias_atraso === 3, 'vencida aparece com 3 dias de atraso', JSON.stringify(linhaAna));
  confere(venc.resumo.total_atraso >= 159 && venc.resumo.inadimplentes >= 2, 'totais de atraso e inadimplentes', JSON.stringify(venc.resumo));
  const rec = await api('GET', '/cobrancas?aba=recusadas');
  confere(rec.itens?.some((c) => c.situacao === 'recusada'), 'recusada aparece na aba Recusadas');
  const nov = (await api('GET', '/cobrancas?aba=confirmadas&busca=Crislaine')).itens.find((c) => c.asaas_cobranca_id === 'pay_dez');
  confere(nov && nov.cartao_situacao, 'cartão identificado ou não identificado', nov && nov.cartao_situacao);
  const cartaoCris = (await api('GET', '/cobrancas?aba=todas&busca=Crislaine')).itens[0];
  confere(cartaoCris.cartao_situacao === 'nao_identificado', 'Crislaine: último pagamento sem dados de cartão → "não identificado"', cartaoCris.cartao_situacao);
  const ctt = await api('POST', `/cobrancas/${linhaAna.id}/contato`);
  confere(ctt.ultimo_contato_em, 'registra a data do último contato');
  const envAna2 = await daCobranca('pay_ana2');
  const lista = await api('GET', '/producao/envios?aba=preparo&fin=atraso');
  confere(lista.itens?.some((e) => e.id === envAna2.id), 'filtro "Pagamento em atraso" na tela Envios');
  const combo = await api('GET', '/producao/envios?aba=todos&fin=confirmado&op=liberado');
  confere(combo.itens?.every((e) => e.financeiro === 'confirmado' && e.status === 'a_preparar'), 'filtros financeiro e operacional combinados');

  console.log('\n12. Estorno e cancelamento');
  pay('pay_ana1', 'sub_ana', hoje, 'REFUNDED', { customer: 'cus_ana', value: 159 });
  await puxarCobrancas(a2.id);
  await puxarCobrancas(a2.id);
  const ana1b = await envio(ana1.id);
  confere(ana1b.ocorrencia && /estornado/.test(ana1b.ocorrencia) && ana1b.ocorrencia.split('\n').length === 1, 'estorno vira ocorrência (uma vez só)');
  const lt = await api('POST', '/producao/lotes', { envio_ids: [ana1.id] });
  await q(`UPDATE envios SET status = 'embalado' WHERE id = $1`, [ana1.id]);
  const et3 = await api('POST', `/producao/envios/${ana1.id}/etiqueta`, { logistica: 'propria', entregador: 'João' });
  confere(et3.erro && /pagamento/i.test(et3.erro), 'despacho bloqueado depois do estorno', JSON.stringify(et3) + JSON.stringify(lt));
  const canc = await api('POST', `/assinaturas/${a2.id}/cancelar`, { motivo: 'teste', avisar: false });
  confere(canc.ok, 'assinatura cancelada', canc.erro);
  const st = await many(`SELECT e.status, e.pago_confirmado_em FROM envios e WHERE e.assinatura_id = $1 ORDER BY e.id`, [a2.id]);
  confere(st.find((x) => !x.pago_confirmado_em)?.status === 'cancelada', 'envio futuro não pago foi cancelado', JSON.stringify(st));
  confere(st.length === 2, 'histórico preservado (nada apagado)');
  confere(!A.chamadas.some(([m, c]) => m === 'POST' && /payments$/.test(c)), 'nenhuma cobrança criada no Asaas durante os testes');

  console.log('\n13/14. Checkout recorrente e envios sem cobrança');
  confere((await many(`SELECT e.id FROM envios e WHERE e.antigo AND NOT (${require(`${REPO}/src/lib/envios`).PAGO_SQL('e')})`)).length === 0, 'envios antigos (sem cobrança) contam como pagos');
  confere(ana1.pago_confirmado_em && ana1.leva_diario, 'primeiro pagamento (como no checkout) cria o envio já pago, com caderno');

  console.log('\n15. Link de mensalidade vencida no Asaas: só crédito, sem envio duplicado');
  const s5 = await one(`INSERT INTO assinantes (nome, cpf, email, whatsapp) VALUES ('Dora Débito', '15350946056', 'dora@ex.com', '11977776666') RETURNING id`);
  const a5 = await one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, asaas_ambiente, cep, rua, numero, bairro, cidade, uf, proxima_box_numero, meses_pagos, criado_em)
    VALUES ($1, 'ativa', 8, 159, 'sub_dora', 'producao', '01001000', 'Praça da Sé', '1', 'Sé', 'São Paulo', 'SP', 3, 2, now() - interval '40 days') RETURNING *`, [s5.id]);
  await q(`INSERT INTO membros (assinatura_id, nome, nascimento, genero, tipo, ordem) VALUES ($1, 'Dora', '1990-01-01', 'feminino', 'adulto', 0), ($1, 'Lia', '2021-01-01', 'feminino', 'crianca', 1)`, [a5.id]);
  A.subs.sub_dora = { id: 'sub_dora', customer: 'cus_dora', status: 'ACTIVE', value: 159 };
  pay('pay_dora_venc', 'sub_dora', dia(-5), 'OVERDUE', { customer: 'cus_dora', value: 159, originalValue: 159 });
  await puxarCobrancas(a5.id);
  const envDora = await daCobranca('pay_dora_venc');
  confere(envDora && envDora.jornada_numero === 3 && !envDora.pago_confirmado_em, 'mensalidade vencida tem envio previsto (Box 3)');
  const lk = await api('POST', `/assinaturas/${a5.id}/link-pendente`);
  confere(lk.url && /\/reativar\/P-/.test(lk.url) && !/asaas\.com\/i\//.test(lk.url), 'link é a página de pagamento (não a fatura)', lk.url || lk.erro);
  const lk2 = await api('POST', `/assinaturas/${a5.id}/link-pendente`);
  confere(lk2.url === lk.url, 'gerar de novo devolve o mesmo link');
  const token = lk.url.split('/').pop();
  const pub = await (await fetch(`http://localhost:3099/api/carrinho/reativar/${token}`)).json();
  confere(pub.situacao === 'ok' && pub.tipo === 'pendente' && pub.valores.primeira === 159, 'página do link abre com o valor da mensalidade', JSON.stringify(pub).slice(0, 120));
  // Família paga no crédito: o Asaas cria a assinatura nova (sub_dora2) com o primeiro pagamento confirmado.
  const linkRow = await one('SELECT * FROM links_pagamento WHERE token = $1', [token]);
  const ck = await one(`INSERT INTO checkouts (ambiente, reativa_assinatura_id, link_id, total_membros, valor_primeira, valor_seguintes, provedor)
    VALUES ('producao', $1, $2, 2, 159, 159, 'asaas') RETURNING *`, [a5.id, linkRow.id]);
  A.subs.sub_dora2 = { id: 'sub_dora2', customer: 'cus_dora', status: 'ACTIVE', value: 159 };
  pay('pay_dora_novo', 'sub_dora2', hoje, 'CONFIRMED', { customer: 'cus_dora', paymentDate: hoje, value: 159, originalValue: 159, creditCard: { creditCardNumber: '4444', creditCardBrand: 'VISA' } });
  const conv = require(`${REPO}/src/lib/conversao`);
  const aNova = await conv.concluirExt(ck, { provedor: 'asaas', ambiente: 'producao', assinaturaExterna: 'sub_dora2', clienteExterno: 'cus_dora', pagoEm: hoje });
  await puxarCobrancas(aNova.id);
  await puxarCobrancas(aNova.id);
  const a5b = await assin(a5.id);
  confere(a5b.asaas_assinatura_id === 'sub_dora2' && a5b.status === 'ativa', 'assinatura passa para a nova do Asaas e fica ativa');
  confere(a5b.dia_pagamento === Number(hoje.slice(8, 10)), 'dia de pagamento passa a ser o dia do pagamento');
  confere(A.chamadas.some(([m, c, b]) => m === 'DEL' && c === '/payments/pay_dora_venc') && A.chamadas.some(([m, c, b]) => m === 'PUT' && c === '/subscriptions/sub_dora' && b.status === 'INACTIVE'), 'no Asaas: cobrança vencida apagada e assinatura antiga inativada');
  const envsDora = await many(`SELECT e.*, c.asaas_cobranca_id FROM envios e LEFT JOIN cobrancas c ON c.id = e.cobranca_id WHERE e.assinatura_id = $1 AND e.status <> 'cancelada'`, [a5.id]);
  confere(envsDora.length === 1 && envsDora[0].id === envDora.id, 'continua um envio só (o mesmo previsto)', JSON.stringify(envsDora.map((e) => [e.id, e.asaas_cobranca_id])));
  confere(envsDora[0].asaas_cobranca_id === 'pay_dora_novo' && envsDora[0].pago_confirmado_em && envsDora[0].jornada_numero === 3, 'envio ligado ao pagamento novo, confirmado, ainda Box 3');
  confere((await assin(a5.id)).meses_pagos === 3, 'mês contado uma vez');
  confere(!(await one(`SELECT 1 FROM cobrancas WHERE asaas_cobranca_id = 'pay_dora_venc'`)), 'cobrança vencida antiga saiu do sistema');
  const vencDora = (await api('GET', '/cobrancas?aba=vencidas&busca=Dora')).itens;
  confere(vencDora.length === 0, 'Dora não aparece mais em Cobranças vencidas');
  const pub2 = await (await fetch(`http://localhost:3099/api/carrinho/reativar/${token}`)).json();
  confere(pub2.situacao === 'pago', 'link usado não abre de novo');

  console.log('\n16. Existente cadastrada depois de uma mensalidade vencida e não paga');
  const sSil = await one(`INSERT INTO assinantes (nome, cpf, email, whatsapp, asaas_cliente_id) VALUES ('Silmara Teste', '86288366757', 'sil@ex.com', '11988887777', 'cus_sil') RETURNING id`);
  const aSil = await one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, cep, rua, numero, bairro, cidade, uf,
      proxima_box_numero, meses_pagos, origem, asaas_ambiente) VALUES ($1, 'ativa', 12, 139.20, 'sub_sil', '05854060', 'Rua X', '549', 'B', 'São Paulo', 'SP', 2, 1, 'existente', 'producao') RETURNING *`, [sSil.id]);
  await q(`INSERT INTO membros (assinatura_id, nome, tipo, ordem) VALUES ($1, 'Silmara', 'adulto', 0), ($1, 'Miguel', 'crianca', 1)`, [aSil.id]);
  await q(`INSERT INTO envios (assinatura_id, box_id, status, pago_em, enviado_em, entregue_em, logistica, antigo, pago_confirmado_em)
    VALUES ($1, (SELECT id FROM boxes WHERE tipo='jornada' AND numero=1), 'entregue', $2, $2, $2, 'propria', true, now())`, [aSil.id, dia(-28)]);
  A.subs.sub_sil = { id: 'sub_sil', customer: 'cus_sil', status: 'ACTIVE', value: 139.20, nextDueDate: dia(29) };
  pay('pay_sil_nov', 'sub_sil', dia(-32), 'RECEIVED', { customer: 'cus_sil', paymentDate: dia(-28), value: 139.20 });
  pay('pay_sil_dez', 'sub_sil', dia(-2), 'PENDING', { customer: 'cus_sil', value: 139.20 });
  pay('pay_sil_jan', 'sub_sil', dia(29), 'PENDING', { customer: 'cus_sil', value: 139.20 });
  await puxarCobrancas(aSil.id);
  const silDez = await daCobranca('pay_sil_dez');
  const silJan = await daCobranca('pay_sil_jan');
  confere(silDez && silDez.jornada_numero === 2, 'mensalidade vencida 2 dias antes do cadastro ganha a Box 2', JSON.stringify(silDez && [silDez.jornada_numero, silDez.vencimento]));
  confere(silJan && silJan.jornada_numero === 3, 'a do mês seguinte fica com a Box 3', JSON.stringify(silJan && silJan.jornada_numero));
  confere(!(await daCobranca('pay_sil_nov')), 'mensalidade já paga antes do cadastro não gera envio novo');
  const fichaSil = await api('GET', `/assinaturas/${aSil.id}`);
  confere(fichaSil.envios.find((e) => e.id === silDez.id)?.financeiro === 'atraso', 'envio da mensalidade vencida aparece Em atraso');
  confere(String(fichaSil.desde).slice(0, 10) === dia(-28), '"desde" é o primeiro pagamento, não o dia do cadastro', fichaSil.desde);

  console.log('\n17. Corrigir envio antigo: era a temática de Natal, pago na mensalidade de novembro');
  const antigoSil = await one(`SELECT id FROM envios WHERE assinatura_id = $1 AND antigo`, [aSil.id]);
  const natal = await one(`SELECT id FROM boxes WHERE tipo = 'tematica' LIMIT 1`);
  const cobNov = await one(`SELECT id FROM cobrancas WHERE asaas_cobranca_id = 'pay_sil_nov'`);
  const ed = await api('PUT', `/assinaturas/${aSil.id}/envios-antigos/${antigoSil.id}`, { box_id: natal.id, pago_em: dia(-28), enviado_em: dia(-21), cobranca_id: cobNov.id });
  confere(ed.ok, 'envio antigo salvo', ed.erro);
  const silA = await assin(aSil.id);
  confere(silA.proxima_box_numero === 1, 'sem Box da jornada paga, a próxima volta a ser a Box 1', String(silA.proxima_box_numero));
  const dezB = await daCobranca('pay_sil_dez'); const janB = await daCobranca('pay_sil_jan');
  confere(dezB?.jornada_numero === 1 && janB?.jornada_numero === 2, 'previstos refeitos: dezembro Box 1, janeiro Box 2', JSON.stringify([dezB?.jornada_numero, janB?.jornada_numero]));
  const novSil = await daCobranca('pay_sil_nov');
  confere(novSil?.id === antigoSil.id, 'mensalidade de novembro ligada ao envio antigo');
  const dup = await api('PUT', `/assinaturas/${aSil.id}/envios-antigos/${dezB.id}`, { box_id: natal.id });
  confere(dup.erro && /antigos/.test(dup.erro), 'envio que não é antigo não pode ser editado por aqui');

  console.log('\n18. Caderno vai na primeira box enviada (antiga), não na próxima');
  const silM = await assin(aSil.id);
  confere(silM.meses_pagos >= 1, 'meses pagos contam o envio antigo', String(silM.meses_pagos));
  const dezC = await daCobranca('pay_sil_dez');
  confere(dezC && !dezC.leva_diario, 'próxima box não leva caderno de novo');
  await q(`UPDATE assinaturas SET meses_pagos = 0 WHERE id = $1`, [aSil.id]);
  await q(`UPDATE envios SET leva_diario = true WHERE id = $1`, [dezC.id]);
  await api('POST', `/assinaturas/${aSil.id}/atualizar`).catch(() => {});
  await require(`${REPO}/src/lib/envios`).criarEnvios(aSil.id);
  confere(!(await envio(dezC.id)).leva_diario && (await assin(aSil.id)).meses_pagos === 1, 'cadastro com 0 meses e envio antigo é corrigido sozinho');

  console.log('\n19. Existente com mensalidade paga antes do cadastro e ainda não enviada');
  const sDan = await one(`INSERT INTO assinantes (nome, cpf, email, asaas_cliente_id) VALUES ('Danilo Teste', '52345678904', 'dan@ex.com', 'cus_dan') RETURNING id`).catch(async () => one(`INSERT INTO assinantes (nome, email, asaas_cliente_id) VALUES ('Danilo Teste', 'dan@ex.com', 'cus_dan') RETURNING id`));
  const aDan = await one(`INSERT INTO assinaturas (assinante_id, status, dia_pagamento, valor_mensal, asaas_assinatura_id, cep, rua, numero, bairro, cidade, uf,
      proxima_box_numero, meses_pagos, origem, asaas_ambiente) VALUES ($1, 'ativa', 12, 147.90, 'sub_dan', '03043020', 'Rua M', '187', 'Brás', 'São Paulo', 'SP', 1, 0, 'existente', 'producao') RETURNING *`, [sDan.id]);
  A.subs.sub_dan = { id: 'sub_dan', customer: 'cus_dan', status: 'ACTIVE', value: 147.90, nextDueDate: dia(28) };
  pay('pay_dan_dez', 'sub_dan', dia(-3), 'CONFIRMED', { customer: 'cus_dan', paymentDate: dia(-3), value: 147.90 });
  pay('pay_dan_jan', 'sub_dan', dia(28), 'PENDING', { customer: 'cus_dan', value: 147.90 });
  await puxarCobrancas(aDan.id);
  confere(!(await daCobranca('pay_dan_dez')), 'paga antes do cadastro não gera envio sozinha');
  const cDan = await one(`SELECT id FROM cobrancas WHERE asaas_cobranca_id = 'pay_dan_dez'`);
  const gr = await api('POST', `/assinaturas/${aDan.id}/cobrancas/${cDan.id}/gerar-envio`);
  confere(gr.ok && gr.envio, 'envio criado pela ficha', gr.erro);
  const dDez = await daCobranca('pay_dan_dez'); const dJan = await daCobranca('pay_dan_jan');
  confere(dDez.jornada_numero === 1 && dDez.leva_diario && dDez.pago_confirmado_em, 'mensalidade paga: Box 1 + caderno, pagamento confirmado', JSON.stringify([dDez.jornada_numero, dDez.leva_diario]));
  confere(dJan.jornada_numero === 2 && !dJan.leva_diario, 'próxima prevista: Box 2 sem caderno', JSON.stringify([dJan.jornada_numero, dJan.leva_diario]));
  const gr2 = await api('POST', `/assinaturas/${aDan.id}/cobrancas/${cDan.id}/gerar-envio`);
  confere(gr2.erro, 'não cria envio duplicado');

  console.log('\n20. Login do painel: e-mail autorizado + senha + código no e-mail');
  const login = async (corpo, cookie = '') => {
    const r = await fetch('http://localhost:3099/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(corpo) });
    return { status: r.status, cookies: r.headers.getSetCookie?.() || [], ...(await r.json().catch(() => ({}))) };
  };
  const velho = await fetch('http://localhost:3099/api/admin/me', { headers: { cookie: `sessao_admin=${jwt.sign({ admin: true }, 'teste')}` } });
  confere(velho.status === 401, 'sessão antiga (sem e-mail) não vale mais');
  confere((await login({ email: 'estranho@ex.com', senha: 'senha-de-teste' })).status === 401, 'e-mail fora da lista não entra');
  confere((await login({ email: 'contato@clubefazeconta.com.br', senha: 'errada' })).status === 401, 'senha errada não entra');
  const n0 = EMAILS.length;
  const l1 = await login({ email: 'Contato@ClubeFazeConta.com.br', senha: 'senha-de-teste' });
  confere(l1.codigo_enviado && EMAILS.length === n0 + 1 && !l1.cookies.length, 'senha certa manda o código e ainda não abre sessão');
  const cod = (EMAILS.at(-1).text.match(/\b(\d{6})\b/) || [])[1];
  confere((await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste', codigo: '000000' === cod ? '111111' : '000000' })).status === 401, 'código errado não entra');
  const l2 = await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste', codigo: cod, confiar: true });
  const sess = l2.cookies.find((c) => c.startsWith('sessao_admin='))?.split(';')[0];
  const disp = l2.cookies.find((c) => c.startsWith('disp_admin='))?.split(';')[0];
  confere(l2.ok && sess && disp, 'código certo abre a sessão e marca o computador');
  const me = await fetch('http://localhost:3099/api/admin/me', { headers: { cookie: sess } });
  confere(me.status === 200, 'sessão nova funciona');
  const n1 = EMAILS.length;
  const l3 = await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste' }, disp);
  confere(l3.ok && EMAILS.length === n1, 'computador confiável entra só com e-mail e senha');
  const l4 = await login({ email: 'li.moraes.9@gmail.com', senha: 'senha-de-teste' }, disp);
  confere(l4.codigo_enviado, 'confiança do computador é por e-mail');
  const n2 = EMAILS.length;
  await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste' });
  const cod2 = (EMAILS.at(-1).text.match(/\b(\d{6})\b/) || [])[1];
  const l5 = await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste', codigo: cod2, confiar: false });
  confere(EMAILS.length === n2 + 1 && l5.ok && !l5.cookies.some((c) => c.startsWith('disp_admin=e')) && !/Max-Age/i.test(l5.cookies.find((c) => c.startsWith('sessao_admin=')) || ''),
    'sem confiar: sessão só até fechar o navegador e sem marcar o computador');
  const reuso = await login({ email: 'contato@clubefazeconta.com.br', senha: 'senha-de-teste', codigo: cod });
  confere(reuso.status === 401, 'código já usado não vale de novo');

  console.log(`\n${ok} ok · ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
