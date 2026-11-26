import { api, h, $$, montarPagina, avisar, dataBR, linkPendente } from '/painel/js/core.js';

const main = montarPagina('hoje', 'Hoje');
const TEMPS = [['', 'Definir'], ['frio', 'Frio'], ['morno', 'Morno'], ['quente', 'Quente'], ['perdido', 'Perdido']];
const PAROU = { familia: 'parou na família', dados: 'parou em meus dados', endereco: 'parou no endereço', pagamento: 'parou no pagamento' };

document.head.insertAdjacentHTML('beforeend', `<style>
.hj-card{text-decoration:none;color:#1E3A5F;background:#FFFFFF;border:1px solid #ECE6D8;border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:6px;position:relative}
.hj-card:hover{border-color:#1E3A5F;color:#1E3A5F}
.hj-info{position:relative;width:15px;height:15px;flex:0 0 auto;border-radius:50%;border:1px solid #B8C0CC;color:#8A95A6;font-size:10px;font-weight:700;font-style:italic;font-family:Georgia,serif;display:flex;align-items:center;justify-content:center;background:#FFFFFF;cursor:help}
.hj-info .hj-tip{display:none;position:absolute;top:22px;left:-10px;width:260px;background:#1E3A5F;color:#FDF9EF;font-family:'Inter',sans-serif;font-style:normal;font-weight:400;font-size:13px;line-height:1.45;padding:10px 12px;border-radius:10px;box-shadow:0 8px 24px rgba(30,58,95,0.25);z-index:5;text-align:left}
.hj-info:hover .hj-tip,.hj-info:focus .hj-tip{display:block}
.hj-lbl{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#4A5D78}
.hj-dot{width:10px;height:10px;border-radius:50%}
.hj-n{font-family:'Fredoka',sans-serif;font-weight:600;font-size:34px;line-height:1.05}
.hj-sub{font-size:12px;color:#6B7A90}
.hj-panel{background:#FFFFFF;border:1px solid #ECE6D8;border-radius:14px;display:flex;flex-direction:column}
.hj-ph{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #F0EBDF}
.hj-ph h2{margin:0;font-family:'Fredoka',sans-serif;font-weight:600;font-size:19px;display:flex;align-items:center;gap:8px}
.hj-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:12px 18px;border-top:1px solid #F0EBDF;font-size:14px}
.hj-ph + .hj-row{border-top:0}
.hj-temp{border:1px dashed #DCD3BF;background:#FFFFFF;color:#6B7A90;border-radius:8px;padding:6px 8px;font-family:inherit;font-size:13px;font-weight:600}
.hj-act{border:0;background:#1E3A5F;color:#FDF9EF;padding:8px 12px;border-radius:8px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;text-decoration:none}
.hj-act:hover{color:#FDF9EF}
.hj-vazio{padding:20px 18px;font-size:14px;color:#6B7A90}
@media (max-width: 860px){.hj-duas{grid-template-columns:minmax(0,1fr)!important}}
</style>`);

const info = (t) => `<span class="hj-info" tabindex="0" aria-label="O que é">i<span class="hj-tip" role="tooltip">${t}</span></span>`;
const tag = (st, t) => `<span style="${st} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 12px">${t}</span>`;
const diasAtras = (iso) => { const d = Math.floor((Date.now() - new Date(String(iso).slice(0, 10) + 'T12:00:00')) / 86400000); return d <= 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`; };

function quando(v) {
  const d = new Date(v);
  const fuso = { timeZone: 'America/Sao_Paulo' };
  const dia = (x) => x.toLocaleDateString('sv-SE', fuso);
  const hora = d.toLocaleTimeString('pt-BR', { ...fuso, hour: '2-digit', minute: '2-digit' });
  const ontem = new Date(Date.now() - 86400000);
  if (dia(d) === dia(new Date())) return `entrou hoje, ${hora}`;
  if (dia(d) === dia(ontem)) return `ontem, ${hora}`;
  return d.toLocaleDateString('pt-BR', { ...fuso, day: '2-digit', month: '2-digit' });
}

async function carregar() {
  const d = await api('/hoje');
  let hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }).replace('-feira', '');
  hoje = hoje.charAt(0).toUpperCase() + hoje.slice(1);
  const card = (url, cor, rot, n, sub, borda = '') => `<a href="${url}" class="hj-card"${borda ? ` style="border: 2px solid ${borda}"` : ''}><span class="hj-lbl"><span class="hj-dot" style="background: ${cor}"></span>${rot}</span><span class="hj-n">${n}</span><span class="hj-sub">${sub}</span></a>`;
  main.style.gap = '22px';
  main.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 2px">
      <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Hoje</h1>
      <span style="color: #4A5D78; font-size: 14px">${hoje}</span>
    </div>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px">
      ${card('/painel/leads', '#F5CE66', 'Novos leads', d.novos_leads, 'sem temperatura definida', d.novos_leads ? '#F5CE66' : '')}
      ${card('/painel/assinantes', '#3E9B6B', 'Assinantes ativos', d.assinantes_ativos, `+${d.assinantes_mes} este mês`)}
      ${card('/painel/assinantes?aba=assinaturas', '#3E9B6B', 'Assinaturas ativas', d.assinaturas_ativas, `+${d.assinaturas_mes} este mês`)}
      ${card('/painel/fila', '#8CC9F0', 'Boxes na fila', d.na_fila, `${d.fila_urgente} com prazo até amanhã`)}
      ${card('/painel/fila', '#1E3A5F', 'Boxes em produção', d.em_producao, `em ${d.lotes_abertos} lote${d.lotes_abertos === 1 ? '' : 's'}`)}
      ${card('/painel/assinantes?aba=assinaturas', '#E0603E', 'Problemas de pagamento', d.problemas_pagamento, 'cobrança falhou', d.problemas_pagamento ? '#F47C5A' : '')}
      ${card('#conferir', '#C9961A', 'Cobranças para conferir', d.cobrancas_conferir, 'sem resposta do Asaas', d.cobrancas_conferir ? '#F5CE66' : '')}
    </div>
    <div class="hj-duas" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; align-items: start">
      <section class="hj-panel" aria-labelledby="h-leads">
        <div class="hj-ph"><h2 id="h-leads">Novos leads</h2><a href="/painel/leads" style="font-size: 13px; font-weight: 600">Ver todos ›</a></div>
        ${d.leads.map((l) => `<div class="hj-row"><div style="flex: 1 1 180px"><b>${h(l.nome)}</b><div class="hj-sub">${quando(l.criado_em)} · ${PAROU[l.etapa]}</div></div>
          <select class="hj-temp" data-temp="${l.id}" aria-label="Temperatura de ${h(l.nome)}">${TEMPS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
          <a class="hj-act" href="/painel/leads?link=${l.id}">Gerar link</a></div>`).join('') || '<div class="hj-vazio">Nenhum lead novo.</div>'}
      </section>
      <div style="display: flex; flex-direction: column; gap: 18px">
        <section class="hj-panel" aria-labelledby="h-pag">
          <div class="hj-ph"><h2 id="h-pag">Problemas de pagamento${info('O Asaas ou o Mercado Pago tentou cobrar a mensalidade e o cartão foi recusado (vencido, sem limite…). A assinatura fica "Aguardando pagamento". O que fazer: falar com a família e gerar um link ou pedir para trocar o cartão.')}</h2><span class="hj-sub">assinaturas aguardando pagamento</span></div>
          ${d.problemas.map((p) => `<div class="hj-row"><div style="flex: 1 1 180px"><a href="/painel/assinatura?id=${p.id}" style="font-weight: 600">${h(p.nome)} · ${h(p.codigo)}</a><div class="hj-sub">${p.motivo ? h(p.motivo) + ' · ' : ''}${p.vencimento ? `cobrança de ${dataBR(p.vencimento)} ${p.situacao === 'atrasada' ? 'atrasada' : 'falhou'} · ${diasAtras(p.vencimento)}` : 'aguardando pagamento'}</div></div>
            ${tag('background: #FDE3D9; color: #9A3A1E;', 'Aguardando pagamento')}<button type="button" class="hj-act" data-linkpag="${p.id}" data-nome="${h(p.nome)} · ${h(p.codigo)}">Gerar link</button></div>`).join('') || '<div class="hj-vazio">Nenhum problema de pagamento.</div>'}
        </section>
        <section class="hj-panel" id="conferir" aria-labelledby="h-conf">
          <div class="hj-ph"><h2 id="h-conf">Cobranças para conferir${info('O Asaas não deu notícia: a cobrança venceu sem "pago" nem "recusado", ou a assinatura ativa não tem próxima cobrança. O que fazer: conferir no Asaas. Se foi só um aviso atrasado, o sistema resolve sozinho na conferência diária.')}</h2><span class="hj-sub">conferência diária com o Asaas</span></div>
          ${d.conferir.map((c) => `<div class="hj-row"><div style="flex: 1 1 180px"><a href="/painel/assinatura?id=${c.id}" style="font-weight: 600">${h(c.nome)} · ${h(c.codigo)}</a><div class="hj-sub">cobrança de ${dataBR(c.vencimento)} venceu e não foi confirmada nem recusada</div></div>
            ${tag('background: #FBEFC9; color: #6B4E00;', 'Vencida sem resposta')}<a class="hj-act" href="${c.asaas_cobranca_id?.startsWith('pay_') ? `${c.asaas_web}/payment/show/${encodeURIComponent(c.asaas_cobranca_id)}" target="_blank" rel="noopener` : `/painel/assinatura?id=${c.id}`}" style="background: #FFFFFF; color: #1E3A5F; border: 1.5px solid #1E3A5F">Ver no Asaas</a></div>`).join('') || '<div class="hj-row" style="color: #6B7A90">Nada para conferir.</div>'}
          <div class="hj-row" style="background: #FAF7EF; border-radius: 0 0 14px 14px"><span class="hj-sub">Se o Asaas confirmou um pagamento e o aviso não chegou, o sistema cria o envio sozinho na conferência, com a data real do pagamento.</span></div>
        </section>
      </div>
    </div>`;
  $$('[data-temp]').forEach((s) => s.onchange = async () => {
    try { await api(`/leads/${s.dataset.temp}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: s.value || null } }); avisar('Temperatura salva'); carregar(); } catch (e) { avisar(e.message, true); }
  });
  $$('[data-linkpag]').forEach((b) => b.onclick = () => linkPendente(b.dataset.linkpag, b.dataset.nome));
}

carregar().catch((e) => avisar(e.message, true));
