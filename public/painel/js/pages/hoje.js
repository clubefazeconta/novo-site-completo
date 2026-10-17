import { api, h, $, $$, montarPagina, avisar, dataBR, dataHoraBR } from '/painel/js/core.js';

const main = montarPagina('hoje', 'Hoje');
const TEMPS = [['', 'Definir'], ['frio', 'Frio'], ['morno', 'Morno'], ['quente', 'Quente'], ['perdido', 'Perdido']];
const PAROU = { endereco: 'parou no endereço', pagamento: 'parou no pagamento' };

const info = (t) => `<span class="info" tabindex="0" aria-label="O que é">i<span class="dica" role="tooltip">${t}</span></span>`;

async function carregar() {
  const d = await api('/hoje');
  let hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  hoje = hoje.charAt(0).toUpperCase() + hoje.slice(1);
  const card = (url, cor, rot, n, sub, borda = '') => `<a href="${url}" class="kpi" style="${borda}"><span class="l"><span class="ponto" style="background:${cor}"></span>${rot}</span><span class="n">${n}</span><span class="s">${sub}</span></a>`;
  main.innerHTML = `<div><h1>Hoje</h1><span class="sub">${hoje}</span></div>
    <div class="kpis">
      ${card('/painel/leads', '#F5CE66', 'Novos leads', d.novos_leads, 'sem temperatura definida', 'border:2px solid #F5CE66')}
      ${card('/painel/assinantes', '#3E9B6B', 'Assinantes ativos', d.assinantes_ativos, `+${d.assinantes_mes} este mês`)}
      ${card('/painel/assinantes?aba=assinaturas', '#3E9B6B', 'Assinaturas ativas', d.assinaturas_ativas, `+${d.assinaturas_mes} este mês`)}
      ${card('/painel/fila', '#8CC9F0', 'Boxes na fila', d.na_fila, `${d.fila_urgente} com prazo até amanhã`)}
      ${card('/painel/fila', '#1E3A5F', 'Boxes em produção', d.em_producao, `em ${d.lotes_abertos} lote(s)`)}
      ${card('/painel/assinantes?aba=assinaturas', '#E0603E', 'Problemas de pagamento', d.problemas_pagamento, 'cobrança recusada', 'border:2px solid #F47C5A')}
      ${card('#conferir', '#C9961A', 'Cobranças para conferir', d.cobrancas_conferir, 'sem resposta do Asaas', 'border:2px solid #F5CE66')}
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px;align-items:start">
      <section class="card" style="padding:0;gap:0"><div class="barra" style="padding:14px 18px;border-bottom:1px solid #F0EBDF"><h2>Novos leads</h2><a href="/painel/leads" class="mini" style="font-weight:600;color:#1E3A5F">Ver todos ›</a></div>
        ${d.leads.map((l) => `<div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:12px 18px;border-top:1px solid #F0EBDF">
          <div style="flex:1 1 180px"><b>${h(l.nome)}</b><div class="mini">${dataHoraBR(l.criado_em)} · ${PAROU[l.etapa]}</div></div>
          <select data-temp="${l.id}" aria-label="Temperatura de ${h(l.nome)}" style="border:1px dashed #DCD3BF;background:#fff;color:#6B7A90;border-radius:8px;padding:6px 8px;font:600 13px Inter,sans-serif">${TEMPS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
          <a class="btn esc pq" href="/painel/leads">Gerar link</a></div>`).join('') || '<p class="vazio">Nenhum lead novo.</p>'}
      </section>
      <div class="grupo" style="gap:18px">
        <section class="card" style="padding:0;gap:0"><div class="barra" style="padding:14px 18px;border-bottom:1px solid #F0EBDF"><h2 style="display:flex;gap:8px;align-items:center">Problemas de pagamento ${info('O Asaas tentou cobrar e o cartão foi recusado. A assinatura fica "Aguardando pagamento". O que fazer: falar com a família e gerar um link da mensalidade pendente.')}</h2></div>
          ${d.problemas.map((p) => `<div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:12px 18px;border-top:1px solid #F0EBDF">
            <div style="flex:1 1 180px"><a href="/painel/assinatura?id=${p.id}"><b>${h(p.nome)} · ${h(p.codigo)}</b></a><div class="mini">${p.vencimento ? `cobrança de ${dataBR(p.vencimento)} recusada` : 'aguardando pagamento'}${p.motivo ? ' · ' + h(p.motivo) : ''}</div></div>
            <span class="tag pen">Aguardando pagamento</span></div>`).join('') || '<p class="vazio">Nenhum problema de pagamento.</p>'}
        </section>
        <section class="card" id="conferir" style="padding:0;gap:0"><div class="barra" style="padding:14px 18px;border-bottom:1px solid #F0EBDF"><h2 style="display:flex;gap:8px;align-items:center">Cobranças para conferir ${info('O Asaas não deu notícia: a cobrança venceu sem "pago" nem "recusado", ou a assinatura ativa não tem próxima cobrança. O que fazer: conferir no Asaas.')}</h2></div>
          ${d.conferir.map((c) => `<div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:12px 18px;border-top:1px solid #F0EBDF">
            <div style="flex:1 1 180px"><a href="/painel/assinatura?id=${c.id}"><b>${h(c.nome)} · ${h(c.codigo)}</b></a><div class="mini">cobrança de ${dataBR(c.vencimento)} venceu sem resposta</div></div>
            <span class="tag am">Vencida sem resposta</span></div>`).join('') || '<p class="vazio">Nada para conferir.</p>'}
        </section>
      </div>
    </div>`;
  $$('[data-temp]').forEach((s) => s.onchange = async () => {
    try { await api(`/leads/${s.dataset.temp}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: s.value || null } }); avisar('Temperatura salva'); carregar(); } catch (e) { avisar(e.message, true); }
  });
}

carregar().catch((e) => avisar(e.message, true));
