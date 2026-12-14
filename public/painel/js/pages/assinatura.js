import { api, h, $, $$, paginacao, montarPagina, avisar, abrirJanela, confirmar, dinheiro, dataBR, lerForm, params, pessoa, opcoesGenero, idade, ICONE, copiar, hojeISO, debounce, linkPendente } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Ficha da assinatura');
const { id } = params();
const tag = (st, t, fs = 12) => `<span style="${st} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: ${fs}px; white-space: nowrap">${t}</span>`;
const OK = 'background: #E3F2EA; color: #24704B;', PEN = 'background: #FDE3D9; color: #9A3A1E;', OFF = 'background: #EDEBE6; color: #55525F;', AM = 'background: #FFF3CF; color: #7A5A00;', AZ = 'background: #EAF5FC; color: #2A5F8E;';
const STATUS = { ativa: ['Ativa', OK], aguardando_pagamento: ['Aguardando pagamento', PEN], cancelada: ['Cancelada', OFF] };
const ENVIO = { a_preparar: ['A preparar', AZ], em_producao: ['Em produção', AM], embalado: ['Preparada', AM], enviado: ['Enviada', AZ], entregue: ['Entregue', OK], cancelada: ['Cancelada', OFF] };
const FIN = { aguardando: ['Aguardando pagamento', AM], atraso: ['Em atraso', PEN], confirmado: ['Confirmado', OK], recusado: ['Recusado', PEN], estornado: ['Estornado', PEN] };
const COB = {
  prevista: (c) => (String(c.vencimento || '').slice(0, 10) < hojeISO()
    ? '<span style="color: #9A3A1E; font-weight: 600">Vencida, não paga</span>'
    : String(c.vencimento || '').slice(0, 10) === hojeISO()
    ? '<span style="color: #7A5A00; font-weight: 600">Vence hoje</span>'
    : '<span style="color: #6B7A90">Próxima cobrança</span>'),
  paga: () => '<span style="color: #24704B; font-weight: 600">Pago</span>',
  recusada: (c) => {
    // Mercado Pago: mostra se ele ainda está tentando cobrar de novo e quantas tentativas já fez.
    const extra = [];
    if (c.mp_status === 'processed') extra.push('o Mercado Pago não vai tentar de novo');
    if (c.tentativas) extra.push(`${c.tentativas} nova${c.tentativas > 1 ? 's' : ''} tentativa${c.tentativas > 1 ? 's' : ''} feita${c.tentativas > 1 ? 's' : ''}`);
    if (c.ultima_tentativa_em) extra.push(`última em ${ddmm(String(c.ultima_tentativa_em).slice(0, 10))}`);
    if (c.motivo) extra.push(h(c.motivo));
    return `<span style="color: #9A3A1E; font-weight: 600">${c.mp_status === 'recycling' ? 'Recusada · tentando de novo' : 'Recusada'}</span>${extra.length ? `<div style="font-size: 12px; color: #6B7A90; margin-top: 2px; line-height: 1.4">${extra.join(' · ')}</div>` : ''}`;
  },
  vencida_sem_resposta: () => '<span style="color: #7A5A00; font-weight: 600">Vencida sem resposta</span>',
  atrasada: () => '<span style="color: #B4541F; font-weight: 600">Atrasado</span>',
  estornada: () => '<span style="color: #55525F; font-weight: 600">Estornada</span>',
};
const X18 = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICO_COMPARTILHAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"></path></svg>';
const ICO_ABRIR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"></path></svg>';
const COR_PESSOA = { feminino: 'background: #FCE4EC; color: #A23A62;', masculino: 'background: #E1EFFB; color: #2A5F8E;', nao_informado: 'background: #EDEBE6; color: #55525F;' };
const PESSOA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"></path></svg>';
const CAMPO = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
const LBL = 'font-size: 12px; color: #4A5D78';
const BTN_SEC = 'border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; cursor: pointer';
const BTN_PRI = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer';
const campo = (rot, nome, val = '', flex = '1 1 160px', extra = '') => `<div style="flex: ${flex}; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">${rot}<input name="${nome}" value="${h(val ?? '')}" ${extra} style="${CAMPO}; display: block; width: 100%; box-sizing: border-box; margin-top: 4px"></label></div>`;

document.head.insertAdjacentHTML('beforeend', `<style>
.fc-card{background:#FFFFFF;border:1px solid #ECE6D8;border-radius:14px;padding:20px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px}
.fc-h2{margin:0;font-family:'Fredoka',sans-serif;font-weight:600;font-size:19px}
.fc-lnk{border:0;background:transparent;color:#1E3A5F;text-decoration:underline;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:4px 0}
.fc-btn{border:1.5px solid #1E3A5F;background:#FFFFFF;color:#1E3A5F;padding:9px 14px;border-radius:10px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}
.fc-t th{padding:10px 8px;font-weight:600}.fc-t td{padding:11px 8px}
.fc-ico{width:32px;height:32px;border:0;background:transparent;color:#1E3A5F;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle}
.fc-ico:hover{background:#EAF5FC;color:#1E3A5F}
</style>`);

const boxNome = (e) => (e.box_tipo === 'tematica' ? h(e.box_nome) : e.box_numero ? `Box ${e.box_numero}` : e.jornada_numero ? `Box ${e.jornada_numero} a definir` : '—');
const ddmm = (v) => (v ? dataBR(v) : '—');

// Histórico de envios e pagamentos: 10 por página.
const POR_PAGINA = 10;
const PG = { env: 1, pag: 1 };
const fatia = (lista, k) => {
  PG[k] = Math.min(PG[k], Math.max(1, Math.ceil(lista.length / POR_PAGINA)));
  return lista.slice((PG[k] - 1) * POR_PAGINA, PG[k] * POR_PAGINA);
};

async function carregar() {
  const a = await api(`/assinaturas/${id}`);
  const cancelada = a.status === 'cancelada';
  const cep = String(a.cep || '').replace(/^(\d{5})(\d{3})$/, '$1-$2');
  main.style.gap = '18px';
  main.style.paddingTop = '24px';
  main.innerHTML = `
    <a href="/painel/assinantes?aba=assinaturas" style="font-size: 13px; font-weight: 500">‹ Assinantes</a>
    <section style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 18px 20px; display: flex; flex-wrap: wrap; gap: 14px 24px; align-items: center; justify-content: space-between">
      <div style="display: flex; flex-direction: column; gap: 4px">
        <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 28px">${h(a.codigo)}</h1>
          <span style="${STATUS[a.status][1]} padding: 3px 10px; border-radius: 6px; font-weight: 600; font-size: 13px">${STATUS[a.status][0]}</span>
        </div>
        <span style="font-size: 14px; color: #4A5D78"><a href="/painel/assinante?id=${a.assinante_id}" style="font-weight: 600">${h(a.nome)} · ${h(a.assinante_codigo)}</a> · desde ${dataBR(a.desde || a.criado_em, true)}${a.origem === 'existente' ? ` <span style="color: #6B7A90">(cadastrada aqui em ${dataBR(a.criado_em)})</span>` : ''}${a.dia_pagamento ? ` · pagamento todo dia ${a.dia_pagamento}` : ''} · ${dinheiro(a.valor_mensal)}/mês</span>
        ${cancelada ? `<span style="font-size: 13px; color: #4A5D78; margin-top: 4px"><b style="color: #9A3A1E">Cancelada em ${dataBR(a.cancelada_em, true)}</b>${a.motivo_cancelamento ? ` · motivo: ${h(a.motivo_cancelamento)}` : ''}</span>` : ''}
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">
        ${cancelada ? (a.provedor === 'mercadopago' ? '<button type="button" class="fc-btn" id="link-reat">Gerar link de reativação</button>' : `<button type="button" class="fc-btn" id="reativar">Reativar</button>${a.asaas_assinatura_id?.startsWith('sub_') ? '<button type="button" class="fc-btn" id="link-reat">Gerar link de reativação</button>' : ''}`) : '<button type="button" class="fc-btn" id="link">Gerar link de pagamento</button><button type="button" class="fc-btn" id="cancelar" style="border-color: #C24E2E; color: #9A3A1E">Cancelar assinatura</button>'}
      </div>
      ${cancelada ? `<span style="font-size: 12px; color: #6B7A90; flex: 1 1 100%; margin-top: -4px; padding-top: 10px; border-top: 1px solid #F0EBDF; line-height: 1.5">${a.provedor === 'mercadopago' ? 'No Mercado Pago, assinatura cancelada não volta: para a família voltar, gere o <b>link de reativação</b> e ela paga de novo. ' : a.asaas_assinatura_id?.startsWith('sub_') ? '<b>Reativar</b> volta a cobrar no cartão que a família já cadastrou. O <b>link de reativação</b> é para ela pagar de novo, com outro cartão ou outro valor. ' : ''}A jornada e o ciclo do caderno continuam de onde pararam.</span>` : ''}
    </section>

    <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
      <div style="flex: 1 1 640px; min-width: 0; display: flex; flex-direction: column; gap: 18px">
        <section class="fc-card">
          <h2 class="fc-h2">Histórico de envios</h2>
          <div style="overflow-x: auto">
            <table class="fc-t" style="width: 100%; min-width: 760px; border-collapse: collapse; font-size: 14px">
              <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF"><th>Envio</th><th>Box</th><th>Vencimento</th><th>Pagamento</th><th>Envio</th><th>Rastreio</th><th>Status</th><th>Pesquisa</th></tr></thead>
              <tbody>
                ${fatia(a.envios, 'env').map((e) => `<tr style="border-top: 1px solid #F0EBDF"><td style="font-weight: 600">${h(e.codigo)}${e.antigo ? `<br><button type="button" class="fc-lnk" data-ed-antigo="${e.id}" style="font-size: 12px; font-weight: 500">Editar</button>` : ''}</td><td>${boxNome(e)}${e.atividade ? ` · ${h(e.atividade)}` : ''}${e.leva_diario && !e.antigo ? ' <span style="font-size: 12px; color: #4A5D78">+ caderno</span>' : ''}${e.ocorrencia ? `<div style="font-size: 12px; color: #9A3A1E; margin-top: 3px">⚠ ${h(e.ocorrencia)}</div>` : ''}</td>
                  <td>${ddmm(e.vencimento)}</td><td>${e.antigo || e.financeiro === 'confirmado' ? ddmm(e.pago_em) : tag(FIN[e.financeiro][1], FIN[e.financeiro][0])}</td><td>${ddmm(e.enviado_em)}</td>
                  <td${!e.rastreio && e.logistica !== 'propria' ? ' style="color: #6B7A90"' : ''}>${e.logistica === 'propria' ? `<span>${h(e.entregador || 'Motoboy')}</span>` : e.rastreio ? `<a href="https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(e.rastreio)}" target="_blank" rel="noopener">${h(e.rastreio)}</a>` : '—'}</td>
                  <td>${tag((ENVIO[e.status] || ['', OFF])[1], (ENVIO[e.status] || [e.status])[0])}</td>
                  <td${e.respostas ? '' : ' style="color: #6B7A90"'}>${e.respostas ? `<button type="button" class="fc-lnk" data-resp="${e.id}" data-cod="${h(e.codigo)}" data-box="${boxNome(e)}">Ver resposta</button>` : e.status === 'entregue' ? 'Não respondeu' : '—'}</td></tr>`).join('') || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="8" style="padding: 24px; text-align: center; color: #6B7A90">Nenhum envio ainda.</td></tr>'}
              </tbody>
            </table>
          </div>
          <nav id="pg-env"></nav>
        </section>
        <section class="fc-card">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap"><h2 class="fc-h2">Pagamentos</h2>${a.provedor === 'mercadopago' ? (a.mp_assinatura_id ? '<button type="button" class="fc-lnk" id="puxar">Atualizar do Mercado Pago</button>' : '') : a.asaas_assinatura_id?.startsWith('sub_') ? '<span style="display: flex; gap: 16px"><button type="button" class="fc-lnk" id="conciliar">Conciliar histórico</button><button type="button" class="fc-lnk" id="puxar">Atualizar do Asaas</button></span>' : ''}</div>
          <div style="overflow-x: auto">
            <table class="fc-t" style="width: 100%; min-width: 560px; border-collapse: collapse; font-size: 14px">
              <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF"><th>Vencimento</th><th>Pago em</th><th>Cobrança no ${a.provedor === 'mercadopago' ? 'Mercado Pago' : 'Asaas'}</th><th>Valor</th><th>Desconto</th><th>Situação</th><th>Envio</th><th style="text-align: right"></th></tr></thead>
              <tbody>
                ${fatia(a.cobrancas, 'pag').map((c) => `<tr style="border-top: 1px solid #F0EBDF"><td>${c.vencimento ? ddmm(c.vencimento) : '—'}</td><td${c.pago_em ? '' : ' style="color: #6B7A90"'}>${c.pago_em ? ddmm(c.pago_em) : '—'}</td><td style="font-family: ui-monospace, monospace; font-size: 12px; color: #4A5D78">${h(c.asaas_cobranca_id || c.mp_cobranca_id || '—')}</td><td>${dinheiro(c.valor_pago ?? c.valor_cheio)}</td>
                  <td>${Number(c.desconto) ? (c.cupom ? `${h(c.cupom)} −${dinheiro(c.desconto)}` : `−${dinheiro(c.desconto)}`) : '—'}</td><td>${COB[c.situacao](c)}${c.historica ? '<div style="font-size: 11.5px; color: #6B7A90">assinatura antiga</div>' : ''}</td><td>${h(c.envio || '—')}</td>
                  <td style="text-align: right; white-space: nowrap">${c.situacao === 'paga' && !c.envio && !c.historica ? `<button type="button" class="fc-lnk" data-gerar-envio="${c.id}" data-pago="${ddmm(c.pago_em)}" style="font-size: 13px; margin-right: 6px">Criar envio</button>` : ''}${!c.historica && ['recusada', 'atrasada', 'vencida_sem_resposta'].includes(c.situacao) || (c.situacao === 'prevista' && String(c.vencimento).slice(0, 10) <= hojeISO()) ? `<button type="button" class="fc-ico" data-pendente="1" title="Link de pagamento (só cartão de crédito) para mandar à família" aria-label="Gerar link de pagamento">${ICO_COMPARTILHAR}</button>` : ''}${c.asaas_cobranca_id?.startsWith('pay_') ? `<a class="fc-ico" href="${a.asaas_web}/payment/show/${encodeURIComponent(c.asaas_cobranca_id)}" target="_blank" rel="noopener" title="Ver a cobrança no Asaas" aria-label="Ver a cobrança no Asaas">${ICO_ABRIR}</a>` : ''}</td></tr>`).join('') || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="8" style="padding: 24px; text-align: center; color: #6B7A90">${a.asaas_assinatura_id?.startsWith('sub_') ? 'Nenhuma cobrança ainda. Clique em "Atualizar do Asaas" para puxar.' : 'Sem o código da assinatura no Asaas (sub_…), não dá para puxar as cobranças.'}</td></tr>`}
              </tbody>
            </table>
          </div>
          <nav id="pg-pag"></nav>
        </section>
      </div>

      <div style="flex: 1 1 340px; min-width: 0; display: flex; flex-direction: column; gap: 18px">
        ${a.provedor === 'mercadopago' ? `<section class="fc-card">
          <h2 class="fc-h2">Mercado Pago${a.asaas_ambiente === 'sandbox' ? ' <span style="font-size: 13px; font-weight: 500; color: #6B7A90">(teste)</span>' : ''}</h2>
          ${a.mp_assinatura_id ? `<dl style="margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; font-size: 14px; align-items: center">
            <dt style="color: #6B7A90">Assinatura</dt><dd style="margin: 0; font-family: ui-monospace, monospace; font-size: 13px; overflow-wrap: anywhere">${h(a.mp_assinatura_id)}</dd>
            <dt style="color: #6B7A90">Status</dt><dd style="margin: 0" id="sit-asaas"><span style="color: #6B7A90">conferindo…</span></dd>
            <dt id="prox-dt" hidden style="color: #6B7A90">Próxima cobrança</dt><dd id="prox-dd" hidden style="margin: 0"></dd>
          </dl>` : '<span style="font-size: 14px; color: #6B7A90">Sem o código da assinatura no Mercado Pago.</span>'}
        </section>` : `<section class="fc-card">
          <div style="display: flex; justify-content: space-between; align-items: center"><h2 class="fc-h2">Asaas</h2>${a.asaas_assinatura_id?.startsWith('sub_') ? `<a href="${a.asaas_web}/subscription/show/${encodeURIComponent(a.asaas_assinatura_id)}" target="_blank" rel="noopener" class="fc-lnk" style="text-decoration: underline">Abrir no Asaas</a>` : ''}</div>
          ${a.asaas_assinatura_id?.startsWith('sub_') ? `<dl style="margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; font-size: 14px; align-items: center">
            <dt style="color: #6B7A90">Assinatura</dt><dd style="margin: 0; font-family: ui-monospace, monospace; font-size: 13px; overflow-wrap: anywhere">${h(a.asaas_assinatura_id)}</dd>
            <dt style="color: #6B7A90">Status</dt><dd style="margin: 0" id="sit-asaas"><span style="color: #6B7A90">conferindo…</span></dd>
            <dt id="prox-dt" hidden style="color: #6B7A90">Próxima cobrança</dt><dd id="prox-dd" hidden style="margin: 0"></dd>
          </dl>` : '<span style="font-size: 14px; color: #6B7A90">Não vinculada a uma assinatura do Asaas.</span>'}
          ${a.origem === 'existente' ? '<span style="font-size: 12px; color: #6B7A90">Cadastrada como assinante existente.</span>' : ''}
        </section>`}
        <section class="fc-card">
          <div style="display: flex; justify-content: space-between; align-items: center"><h2 class="fc-h2">Membros</h2>${cancelada ? '' : '<button type="button" class="fc-lnk" id="addm">+ Adicionar</button>'}</div>
          <ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px">
            ${a.membros.map((m) => `<li style="display: flex; justify-content: space-between; gap: 8px; align-items: center"><span style="display: inline-flex; align-items: center; gap: 10px"><span aria-hidden="true" style="${COR_PESSOA[m.genero] || COR_PESSOA.nao_informado} width: 28px; height: 28px; flex: 0 0 auto; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center">${PESSOA}</span><span><b>${h(m.nome)}</b>${m.nascimento ? ` · ${idade(m.nascimento)} ${idade(m.nascimento) === 1 ? 'ano' : 'anos'} <span style="color: #6B7A90; font-weight: 400">· ${String(m.nascimento).slice(8, 10)}/${String(m.nascimento).slice(5, 7)}</span>` : ''}${m.tipo === 'extra' ? ' <span style="font-size: 12px; color: #6B7A90">· extra</span>' : ''}</span></span>
              <span style="display: inline-flex; gap: 12px; align-items: center"><button type="button" class="fc-lnk" data-edm="${m.id}">Editar</button>${m.tipo === 'extra' && !cancelada ? `<button type="button" class="fc-lnk" data-rmm="${m.id}" style="color: #9A3A1E">Remover</button>` : ''}</span></li>`).join('')}
          </ul>
          <span style="font-size: 12px; color: #6B7A90">Membro extra: +${dinheiro(a.valor_membro_extra ?? 15)} a partir da próxima cobrança. Remover reduz também a partir da próxima.</span>
        </section>
        <section class="fc-card">
          <div style="display: flex; justify-content: space-between; align-items: center"><h2 class="fc-h2">Endereço</h2><button type="button" class="fc-lnk" id="ende">Editar</button></div>
          <span style="font-size: 14px; line-height: 1.55">${a.rua ? `${h(a.rua)}, ${h(a.numero)}${a.complemento ? ', ' + h(a.complemento) : ''}<br>${h(a.bairro)} · ${h(a.cidade)}/${h(a.uf)} · ${h(cep)}` : '<span style="color: #6B7A90">Sem endereço</span>'}</span>
          <span style="font-size: 12px; color: #6B7A90">A mudança vale para envios que ainda não foram despachados.</span>
        </section>
        <section class="fc-card">
          <div style="display: flex; justify-content: space-between; align-items: center"><h2 class="fc-h2">Cor do caderno</h2><button type="button" class="fc-lnk" id="cor">Trocar</button></div>
          <div style="display: flex; gap: 10px; align-items: center; font-size: 14px">${a.cor_hex ? `<span aria-hidden="true" style="width: 22px; height: 22px; border-radius: 6px; background: ${h(a.cor_hex)}"></span>` : ''}${h(a.cor_nome || 'Não escolhida')} · próximo Caderno Faz e Conta no mês ${Math.floor((a.meses_pagos || 0) / 12) * 12 + 13}</div>
          <span style="font-size: 12px; color: #6B7A90">A cor pode ser trocada até o próximo Caderno Faz e Conta. Jornada: próxima é a Box ${a.proxima_box_numero}.</span>
        </section>
        <section class="fc-card">
          <h2 class="fc-h2">Cupom</h2>
          <span style="font-size: 14px">${a.cupom ? `<b style="font-family: ui-monospace, monospace">${h(a.cupom)}</b> · ${a.parceiro ? h(a.parceiro) : 'interno'} · ${a.cupom_tipo === 'percentual' ? Number(a.cupom_valor) + '%' : dinheiro(a.cupom_valor)} ${a.cupom_aplica_em === 'todas' ? 'em todas' : 'no 1º mês'}` : '<span style="color: #6B7A90">Sem cupom</span>'}</span>
        </section>
        <section class="fc-card">
          <h2 class="fc-h2">Observações</h2>
          <textarea id="obs" aria-label="Observações" rows="4" placeholder="Anotações internas sobre a família" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F; resize: vertical">${h(a.observacoes || '')}</textarea>
          <span id="obs-st" style="font-size: 12px; color: #6B7A90; min-height: 15px"></span>
        </section>
      </div>
    </div>`;

  $$('[data-copiar]').forEach((b) => b.onclick = () => copiar(b.dataset.copiar, 'Link copiado'));
  $$('[data-pendente]').forEach((b) => b.onclick = () => linkPendente(id, a.nome));
  $('#conciliar')?.addEventListener('click', () => conciliar(a));
  const paginar = (el, k, total, sufixo) => { if (total > POR_PAGINA) paginacao(el, { pagina: PG[k], total, porPagina: POR_PAGINA, sufixo, ir: (n) => { PG[k] = n; carregar(); } }); };
  paginar($('#pg-env'), 'env', a.envios.length, 'mais recentes primeiro');
  paginar($('#pg-pag'), 'pag', a.cobrancas.length, 'mais recentes primeiro');
  $('#puxar')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Puxando…';
    try { const r = await api(`/assinaturas/${id}/puxar-cobrancas`, { metodo: 'POST' }); avisar(`${r.total} cobrança${r.total === 1 ? '' : 's'} lida${r.total === 1 ? '' : 's'} do ${r.provedor === 'mercadopago' ? 'Mercado Pago' : 'Asaas'}${r.ambiente === 'sandbox' ? ' (teste)' : ''}`); carregar(); }
    catch (err) { avisar(err.message, true); e.target.disabled = false; e.target.textContent = a.provedor === 'mercadopago' ? 'Atualizar do Mercado Pago' : 'Atualizar do Asaas'; }
  });
  const obs = $('#obs');
  let ultimo = obs.value;
  const salvarObs = async () => {
    if (obs.value === ultimo) return;
    try { await api(`/assinaturas/${id}/observacoes`, { metodo: 'PUT', corpo: { observacoes: obs.value } }); ultimo = obs.value; $('#obs-st').textContent = 'Salvo'; } catch (e) { avisar(e.message, true); }
  };
  obs.addEventListener('blur', salvarObs);
  obs.addEventListener('input', () => { $('#obs-st').textContent = ''; });
  $('#link')?.addEventListener('click', () => linkPendente(a.id, `${a.nome || ''} · ${a.codigo}`));
  const noMp = a.provedor === 'mercadopago' && !!a.mp_assinatura_id;
  const noAsaas = a.provedor !== 'mercadopago' && !!a.asaas_assinatura_id?.startsWith('sub_');
  if (noAsaas || noMp) {
    const SIT_ASAAS = { ativa: ['Ativa', 'background: #E3F2EA; color: #24704B;'], inativa: ['Inativa', 'background: #FDE3D9; color: #9A3A1E;'], excluida: ['Excluída', 'background: #EDEBE6; color: #55525F;'],
      cancelada: ['Cancelada', 'background: #FDE3D9; color: #9A3A1E;'], pausada: ['Pausada', 'background: #FBEFC9; color: #6B4E00;'], pendente: ['Pendente', 'background: #FBEFC9; color: #6B4E00;'] };
    api(`/assinaturas/${id}/${noMp ? 'mp' : 'asaas'}-situacao`).then((r) => {
      const [t, cor] = SIT_ASAAS[r.situacao] || [r.situacao || '—', 'background: #EDEBE6; color: #55525F;'];
      const el = $('#sit-asaas'); if (!el) return;
      el.innerHTML = `<span style="${cor} padding: 2px 9px; border-radius: 6px; font-weight: 600; font-size: 13px">${h(t)}</span>`;
      if (r.situacao === 'ativa' && r.proximo_vencimento) { $('#prox-dt').hidden = false; const d = $('#prox-dd'); d.hidden = false; d.textContent = dataBR(r.proximo_vencimento, true); }
    }).catch(() => { const el = $('#sit-asaas'); if (el) el.innerHTML = '<span style="color: #6B7A90">não foi possível conferir</span>'; });
  }
  $('#cancelar')?.addEventListener('click', () => {
    const pagos = a.envios.filter((e) => e.status !== 'entregue' && e.status !== 'enviado').map((e) => e.codigo);
    const j = abrirJanela({
      titulo: `Cancelar ${a.codigo}?`,
      conteudo: `<p style="margin: 0; font-size: 14px; line-height: 1.55">${noMp ? 'A assinatura também é <b>cancelada no Mercado Pago</b> e para de cobrar. Lá ela não volta: para reativar depois, use o link de reativação.' : noAsaas ? 'A assinatura também fica <b>inativa no Asaas</b>: para de gerar cobranças, e as cobranças pendentes ou atrasadas dela são excluídas lá. Dá para reativar depois.' : 'Esta assinatura não está vinculada a uma assinatura do Asaas. Se houver cobrança lá, cancele também no Asaas.'}${pagos.length ? ` A box ${pagos.join(', ')}, que já foi paga, continua sendo produzida e enviada.` : ''}</p>
        <div style="display: flex; flex-direction: column; gap: 4px"><label for="c-mot" style="${LBL}">Motivo (opcional)</label><input id="c-mot" name="motivo" style="${CAMPO}"></div>
        <label style="display: flex; gap: 10px; align-items: center; font-size: 14px; cursor: pointer"><input type="checkbox" name="avisar" checked style="width: 18px; height: 18px; margin: 0; accent-color: #1E3A5F">Avisar a família por e-mail (Assinatura cancelada)</label>`,
      rodape: `<button type="button" data-fechar style="${BTN_SEC}">Voltar</button><button type="button" id="ok" style="border: 0; background: #C24E2E; color: #FFFFFF; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Cancelar assinatura</button>`,
    });
    j.el.querySelector('.modal')?.style.setProperty('max-width', '480px');
    $('#ok', j.el).onclick = async () => { try { const r = await api(`/assinaturas/${id}/cancelar`, { metodo: 'POST', corpo: lerForm(j.el) }); j.fechar(); avisar((noMp ? 'Assinatura cancelada aqui e no Mercado Pago' : noAsaas ? 'Assinatura cancelada aqui e inativada no Asaas' : 'Assinatura cancelada') + (r.email === 'enviado' ? ' · e-mail enviado' : '')); carregar(); } catch (e) { avisar(e.message, true); } };
  });
  $('#link-reat')?.addEventListener('click', () => linkReativacao(a));
  $('#reativar')?.addEventListener('click', async () => {
    if (noAsaas) {
      const j = abrirJanela({
        titulo: `Reativar ${a.codigo}?`,
        conteudo: `<p style="margin: 0; font-size: 14px; line-height: 1.55">A assinatura volta a ficar <b>ativa no Asaas</b>, com o valor de ${dinheiro(a.valor_mensal)}, e a próxima cobrança vai no cartão que a família já cadastrou. A jornada e o ciclo do caderno continuam de onde pararam. Se o cartão não passar, gere o link de reativação.</p>
          <div style="display: flex; flex-direction: column; gap: 4px"><label for="r-data" style="${LBL}">Data da próxima cobrança</label><input id="r-data" name="proxima_cobranca" type="date" min="${hojeISO()}" value="${hojeISO()}" style="${CAMPO}"></div>`,
        rodape: `<button type="button" data-fechar style="${BTN_SEC}">Voltar</button><button type="button" id="ok" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Reativar</button>`,
      });
      j.el.querySelector('.modal')?.style.setProperty('max-width', '480px');
      $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));
      $('#ok', j.el).onclick = async () => { try { await api(`/assinaturas/${id}/reativar`, { metodo: 'POST', corpo: lerForm(j.el) }); j.fechar(); avisar('Assinatura reativada aqui e no Asaas'); carregar(); } catch (e) { avisar(e.message, true); } };
      return;
    }
    if (!(await confirmar(`Reativar ${a.codigo}?`, 'A jornada e o ciclo do caderno continuam de onde pararam.', 'Reativar'))) return;
    try { await api(`/assinaturas/${id}/reativar`, { metodo: 'POST' }); avisar('Assinatura reativada'); carregar(); } catch (e) { avisar(e.message, true); }
  });
  const janelaMembro = (m) => {
    const extra = Number(a.valor_membro_extra ?? 15);
    const j = abrirJanela({
      titulo: m ? 'Editar membro' : 'Adicionar membro',
      conteudo: `<div style="display: flex; flex-direction: column; gap: 4px"><label for="m-nome" style="${LBL}">Nome</label><input id="m-nome" name="nome" value="${h(m?.nome || '')}" style="${CAMPO}"></div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap">
          <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label for="m-nasc" style="${LBL}">Data de nascimento</label><input id="m-nasc" type="date" name="nascimento" value="${h(m?.nascimento ? String(m.nascimento).slice(0, 10) : '')}" style="${CAMPO}"></div>
          <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label for="m-gen" style="${LBL}">Gênero</label><select id="m-gen" name="genero" style="${CAMPO}">${opcoesGenero(m?.genero)}</select></div>
        </div>
        ${m ? '' : `<div style="background: #FFF3CF; color: #7A5A00; border-radius: 10px; padding: 10px 12px; font-size: 13px">A mensalidade passa de ${dinheiro(a.valor_mensal)} para ${dinheiro(Number(a.valor_mensal) + extra)} a partir da próxima cobrança.</div>`}`,
      rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="ok" style="${BTN_PRI}">${m ? 'Salvar' : 'Adicionar'}</button>`,
    });
    j.el.querySelector('.modal')?.style.setProperty('max-width', '480px');
    $('#ok', j.el).onclick = async () => {
      try {
        await api(m ? `/assinaturas/${id}/membros/${m.id}` : `/assinaturas/${id}/membros`, { metodo: m ? 'PUT' : 'POST', corpo: lerForm(j.el) });
        j.fechar(); avisar('Membro salvo'); carregar();
      } catch (e) { avisar(e.message, true); }
    };
  };
  $('#addm')?.addEventListener('click', () => janelaMembro());
  $$('[data-edm]').forEach((b) => b.onclick = () => janelaMembro(a.membros.find((m) => m.id == b.dataset.edm)));
  $$('[data-rmm]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Remover membro?', 'A mensalidade diminui a partir da próxima cobrança.', 'Remover', true))) return;
    try { await api(`/assinaturas/${id}/membros/${b.dataset.rmm}`, { metodo: 'DELETE' }); carregar(); } catch (e) { avisar(e.message, true); }
  });
  $('#ende').onclick = () => {
    const j = abrirJanela({
      titulo: 'Endereço',
      conteudo: `<div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('CEP', 'cep', a.cep, '0 1 140px', 'inputmode="numeric"')}${campo('Rua', 'rua', a.rua, '1 1 260px')}</div>
        <div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('Número', 'numero', a.numero, '0 1 110px')}${campo('Complemento', 'complemento', a.complemento, '1 1 200px')}</div>
        <div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('Bairro', 'bairro', a.bairro, '1 1 180px')}${campo('Cidade', 'cidade', a.cidade, '1 1 180px')}${campo('UF', 'uf', a.uf, '0 1 80px', 'maxlength="2"')}</div>
        <span style="font-size: 12px; color: #6B7A90">A mudança vale para envios que ainda não foram despachados.</span>`,
      rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="ok" style="${BTN_PRI}">Salvar</button>`,
    });
    $('#ok', j.el).onclick = async () => { try { await api(`/assinaturas/${id}/endereco`, { metodo: 'PUT', corpo: lerForm(j.el) }); j.fechar(); avisar('Endereço salvo'); carregar(); } catch (e) { avisar(e.message, true); } };
  };
  $('#cor').onclick = async () => {
    const cores = await api('/config/cores');
    const j = abrirJanela({
      titulo: 'Cor do caderno',
      conteudo: `<div role="radiogroup" aria-label="Cor" style="display: flex; flex-wrap: wrap; gap: 8px">${cores.map((c) => `<label style="display: flex; align-items: center; gap: 8px; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-size: 14px; cursor: pointer"><input type="radio" name="cor_diario_id" value="${c.id}"${a.cor_diario_id == c.id ? ' checked' : ''} style="accent-color: #1E3A5F"><span aria-hidden="true" style="width: 18px; height: 18px; border-radius: 5px; background: ${h(c.hex)}"></span>${h(c.nome)}</label>`).join('')}</div>
        <span style="font-size: 12px; color: #6B7A90">Vale para o próximo Caderno Faz e Conta.</span>`,
      rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="ok" style="${BTN_PRI}">Salvar</button>`,
    });
    $('#ok', j.el).onclick = async () => { const v = $('[name=cor_diario_id]:checked', j.el)?.value; if (!v) return avisar('Escolha uma cor.', true); await api(`/assinaturas/${id}/cor`, { metodo: 'PUT', corpo: { cor_diario_id: v } }); j.fechar(); avisar('Cor salva'); carregar(); };
  };
  $$('[data-resp]').forEach((b) => b.onclick = async () => {
    const rs = await api(`/envios/${b.dataset.resp}/respostas`);
    const j = abrirJanela({
      titulo: `Pesquisa · ${b.dataset.box} (${b.dataset.cod})`,
      conteudo: `<div style="font-size: 14px; display: flex; flex-direction: column; gap: 10px">${rs.map((r) => {
        let v;
        if (r.foto_id) v = `<div style="margin-top: 6px"><img src="/arquivos/${r.foto_id}" alt="Foto enviada" style="max-width: 220px; border-radius: 10px"></div>`;
        else if (r.tipo === 'nota') v = `<br><b style="color: #C9961A; font-size: 18px">${'★'.repeat(Number(r.resposta) || 0)}${'☆'.repeat(5 - (Number(r.resposta) || 0))}</b> ${h(r.resposta)}`;
        else v = `<br>${h(Array.isArray(r.resposta) ? r.resposta.join(', ') : r.resposta === true ? 'Sim' : r.resposta === false ? 'Não' : `"${r.resposta}"`)}`;
        return `<div><span style="color: #4A5D78">${h(r.pergunta_texto)}</span>${v}</div>`;
      }).join('') || '<span style="color: #6B7A90">Sem respostas.</span>'}</div>`,
    });
    j.el.querySelector('.modal')?.style.setProperty('max-width', '520px');
  });
}

// Link de reativação: a família paga de novo pela página segura do Asaas e a mesma assinatura volta a ficar ativa.
async function linkReativacao(a) {
  const cuponsR = await api('/config/cupons?pagina=1');
  const cupons = cuponsR.itens.filter((c) => c.status === 'ativo');
  let modo = 'nenhum';
  let unidade = 'percentual';
  const DESC = [['nenhum', 'Preço atual, sem desconto'], ['cupom', 'Cupom cadastrado'], ['avulso', 'Desconto avulso'], ['manter', `Manter valor anterior (${dinheiro(a.valor_mensal)})`]];
  const CAMPO_L = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
  const j = abrirJanela({
    titulo: `Reativar ${a.codigo}`,
    subtitulo: `${h(a.nome)} · ${a.membros.length} membros`,
    conteudo: `<p style="margin: 0; font-size: 14px; line-height: 1.55; color: #4A5D78">A família paga de novo pela página segura do Asaas e a assinatura volta a ficar ativa, com a jornada e o caderno de onde pararam. Confira membros, endereço e cor do caderno antes de gerar.</p>
      <div style="display: flex; flex-direction: column; gap: 8px">
        <span id="rv-desc" style="font-size: 14px; font-weight: 600">Valor</span>
        <div role="radiogroup" aria-labelledby="rv-desc" id="descs" style="display: flex; flex-wrap: wrap; gap: 8px"></div>
      </div>
      <div data-v="cupom" hidden style="display: flex; flex-direction: column; gap: 6px">
        <label for="rv-cupom" style="font-size: 14px; font-weight: 600">Cupom</label>
        <select id="rv-cupom" name="cupom_id" style="${CAMPO_L}">${cupons.map((c) => `<option value="${c.id}">${h(c.codigo)} · ${c.tipo_desconto === 'percentual' ? Number(c.valor) + '%' : dinheiro(c.valor)} ${c.aplica_em === 'todas' ? 'em todas' : 'no 1º mês'}</option>`).join('') || '<option value="">Nenhum cupom ativo</option>'}</select>
      </div>
      <div data-v="avulso" hidden style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end">
          <div style="display: flex; flex-direction: column; gap: 6px; flex: 1 1 160px"><label for="rv-valor" style="font-size: 14px; font-weight: 600">Valor do desconto</label><input id="rv-valor" name="valor" inputmode="decimal" style="${CAMPO_L}"></div>
          <div role="group" aria-label="Unidade" id="unid" style="display: flex; background: #FAF7EF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
        </div>
        <div role="radiogroup" aria-label="Vale para" style="display: flex; flex-wrap: wrap; gap: 16px; font-size: 14px"><label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="aplica_em" value="primeiro_mes" checked style="width: 18px; height: 18px; accent-color: #1E3A5F">Só o primeiro mês</label><label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="aplica_em" value="todas" style="width: 18px; height: 18px; accent-color: #1E3A5F">Todas as mensalidades</label></div>
      </div>
      <div id="valores" style="background: #FAF7EF; border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; font-size: 14px"></div>
      <div id="pronto" hidden style="display: flex; flex-direction: column; gap: 8px"></div>`,
    rodape: `<button type="button" data-fechar style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer">Fechar</button>
      <button type="button" id="gerar" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Gerar link</button>`,
  });
  $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));
  const corpo = () => {
    const d = { desconto: modo, tipo: unidade };
    $$('[name]', j.el).forEach((el) => { if (el.type === 'radio') { if (el.checked) d[el.name] = el.value; } else d[el.name] = el.value; });
    return d;
  };
  const previa = debounce(async () => {
    try {
      const c = await api(`/assinaturas/${a.id}/reativacao/previa`, { metodo: 'POST', corpo: corpo() });
      $('#valores', j.el).innerHTML = `<div style="display: flex; justify-content: space-between"><span>Primeira mensalidade</span><b>${dinheiro(c.primeira.valor)}</b></div>
        <div style="display: flex; justify-content: space-between; color: #4A5D78"><span>Depois, todo mês</span><span>${dinheiro(c.seguintes.valor)}</span></div>
        <div style="display: flex; justify-content: space-between; color: #6B7A90; font-size: 13px"><span>Antes de cancelar pagava</span><span>${dinheiro(c.valor_anterior)}</span></div>`;
    } catch (e) { $('#valores', j.el).innerHTML = `<span style="color: #6B7A90">${h(e.message)}</span>`; }
  }, 250);
  const desenhar = () => {
    $('#descs', j.el).innerHTML = DESC.map(([v, n]) => `<button type="button" role="radio" aria-checked="${modo === v}" data-d="${v}" style="${modo === v ? 'border: 2px solid #1E3A5F; background: #EAF5FC; color: #1E3A5F;' : 'border: 1.5px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F;'} flex: 1 1 180px; border-radius: 10px; padding: 11px 14px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">${n}</button>`).join('');
    $('#unid', j.el).innerHTML = [['percentual', '%'], ['valor', 'R$']].map(([v, n]) => `<button type="button" data-u="${v}" aria-pressed="${unidade === v}" style="border: 0; ${unidade === v ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F;'} padding: 9px 16px; border-radius: 7px; font-family: inherit; font-size: 14px; cursor: pointer">${n}</button>`).join('');
    $$('[data-v]', j.el).forEach((el) => { el.hidden = el.dataset.v !== modo; });
    $$('[data-d]', j.el).forEach((b) => b.onclick = () => { modo = b.dataset.d; desenhar(); previa(); });
    $$('[data-u]', j.el).forEach((b) => b.onclick = () => { unidade = b.dataset.u; desenhar(); previa(); });
  };
  desenhar();
  j.el.addEventListener('input', previa);
  j.el.addEventListener('change', previa);
  previa();
  $('#gerar', j.el).onclick = async () => {
    try {
      const r = await api(`/assinaturas/${a.id}/reativacao/link`, { metodo: 'POST', corpo: corpo() });
      const p = $('#pronto', j.el);
      p.hidden = false;
      p.innerHTML = `<span style="font-size: 14px; font-weight: 600">Link gerado · vale 7 dias</span>
        <div style="display: flex; gap: 8px"><input aria-label="Link de reativação" readonly value="${h(r.url)}" style="flex: 1 1 auto; min-width: 0; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: ui-monospace, monospace; font-size: 13px; color: #1E3A5F; background: #FAF7EF"><button type="button" id="cl" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 10px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar link</button></div>
        <button type="button" id="cw" style="align-self: flex-start; border: 0; background: #1E3A5F; color: #FDF9EF; padding: 10px 16px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar mensagem para o WhatsApp</button>
        <span style="font-size: 12px; color: #6B7A90">Quando a família pagar, a assinatura volta para Ativa sozinha.</span>`;
      $('#cl', j.el).onclick = () => copiar(r.url, 'Link copiado');
      $('#cw', j.el).onclick = () => copiar(r.mensagem, 'Mensagem copiada');
      $('#gerar', j.el).hidden = true;
    } catch (e) { avisar(e.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));

// Conciliar histórico: cobranças de outras assinaturas da mesma família no Asaas e pagamentos sem envio.
// Nada é marcado sozinho: a equipe escolhe o que importar e a qual envio cada pagamento corresponde.
async function conciliar(a) {
  const j = abrirJanela({ titulo: 'Conciliar histórico', subtitulo: 'Lendo as assinaturas desta família no Asaas…', largo: true, conteudo: '<p class="mini">Carregando…</p>' });
  let d;
  try { d = await api(`/assinaturas/${id}/conciliar`); } catch (err) { j.fechar(); return avisar(err.message, true); }
  const opcoesEnvio = (sug) => `<option value="">Sem envio</option>${d.envios.map((e) => `<option value="${e.id}" ${e.id === sug ? 'selected' : ''}>${h(e.codigo)} · ${h(e.box)}${e.pago_em ? ` · pago ${ddmm(e.pago_em)}` : ''}</option>`).join('')}`;
  const ST = { RECEIVED: 'Paga', CONFIRMED: 'Paga', RECEIVED_IN_CASH: 'Paga', PENDING: 'Pendente', OVERDUE: 'Vencida', REFUNDED: 'Estornada' };
  const SEL = 'border: 1.5px solid #DCD3BF; border-radius: 8px; padding: 6px 8px; font: inherit; font-size: 13px; color: #1E3A5F; background: #FFFFFF; max-width: 260px';
  const blocos = d.outras.map((sub) => `<div style="border: 1px solid #ECE6D8; border-radius: 12px; overflow: hidden">
      <div style="background: #FAF7EF; padding: 10px 14px; font-size: 13px; display: flex; flex-wrap: wrap; gap: 6px 14px"><b style="font-family: ui-monospace, monospace">${h(sub.id)}</b><span>${h(sub.status)}</span><span>${dinheiro(sub.valor)}/mês</span><span style="color: #4A5D78">${h(sub.descricao)}</span></div>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px">${sub.cobrancas.map((c) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 8px 10px 8px 14px; width: 28px"><input type="checkbox" data-imp="${h(c.id)}" ${c.ja_importada ? 'disabled' : ''} aria-label="Importar ${h(c.id)}"></td>
        <td style="padding: 8px">${ddmm(c.vencimento)}</td><td style="padding: 8px">${dinheiro(c.valor)}</td>
        <td style="padding: 8px">${ST[c.status] || h(c.status)}${c.pago_em ? ` em ${ddmm(c.pago_em)}` : ''}</td>
        <td style="padding: 8px">${c.ja_importada ? `<span style="color: #6B7A90">já está em ${h(c.ja_importada)}</span>` : c.pago_em ? `<select data-env="${h(c.id)}" style="${SEL}" aria-label="Envio deste pagamento">${opcoesEnvio(c.envio_sugerido)}</select>` : '<span style="color: #6B7A90">não paga</span>'}</td>
      </tr>`).join('') || '<tr><td style="padding: 10px 14px; color: #6B7A90">Sem cobranças.</td></tr>'}</table></div>`).join('');
  const semEnvio = d.sem_envio.map((c) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 8px 10px 8px 14px">${ddmm(c.pago_em)}</td><td style="padding: 8px; font-family: ui-monospace, monospace; font-size: 12px">${h(c.asaas_cobranca_id || '')}</td><td style="padding: 8px">${dinheiro(c.valor)}</td>
      <td style="padding: 8px"><select data-vinc="${c.id}" style="${SEL}" aria-label="Envio deste pagamento">${opcoesEnvio(c.envio_sugerido)}</select></td></tr>`).join('');
  $('.modal-corpo', j.el).innerHTML = `
    <p class="mini" style="margin: 0">Cobranças importadas aqui ficam como histórico: não criam envio, não contam mês pago e não mandam e-mail. A sugestão de envio é pela data do pagamento (até 7 dias de diferença); confira antes.</p>
    <h3 style="margin: 6px 0 0; font-size: 15px">Outras assinaturas desta família no Asaas</h3>
    ${blocos || '<p class="mini" style="margin: 0">Nenhuma outra assinatura deste cliente no Asaas.</p>'}
    <h3 style="margin: 10px 0 0; font-size: 15px">Pagamentos desta assinatura sem envio</h3>
    ${semEnvio ? `<div style="border: 1px solid #ECE6D8; border-radius: 12px; overflow: hidden"><table style="width: 100%; border-collapse: collapse; font-size: 13px">${semEnvio}</table></div>` : '<p class="mini" style="margin: 0">Todos os pagamentos confirmados já têm envio.</p>'}`;
  $('.modal-topo .mini', j.el).textContent = `Cliente ${d.cliente} · assinatura atual ${d.atual}`;
  const rod = document.createElement('div');
  rod.className = 'modal-rodape';
  rod.innerHTML = '<button type="button" class="btn leve" data-fechar>Voltar</button><button type="button" class="btn" id="concluir">Conciliar</button>';
  $('.modal', j.el).appendChild(rod);
  $('[data-fechar]', rod).onclick = j.fechar;
  $('#concluir', rod).onclick = async (ev) => {
    const importar = $$('[data-imp]:checked', j.el).map((x) => ({ asaas_cobranca_id: x.dataset.imp, envio_id: $(`[data-env="${x.dataset.imp}"]`, j.el)?.value || null }));
    const vincular = $$('[data-vinc]', j.el).filter((x) => x.value).map((x) => ({ cobranca_id: x.dataset.vinc, envio_id: x.value }));
    if (!importar.length && !vincular.length) return avisar('Marque as cobranças que quer importar ou escolha o envio de um pagamento.', true);
    ev.target.disabled = true;
    try {
      const r = await api(`/assinaturas/${id}/conciliar`, { metodo: 'POST', corpo: { importar, vincular } });
      j.fechar();
      avisar(`${r.importadas} cobrança${r.importadas === 1 ? '' : 's'} importada${r.importadas === 1 ? '' : 's'} · ${r.ligadas} pagamento${r.ligadas === 1 ? '' : 's'} ligado${r.ligadas === 1 ? '' : 's'} a envio`);
      carregar();
    } catch (err) { avisar(err.message, true); ev.target.disabled = false; }
  };
}

// Corrigir envio antigo (cadastrado à mão): box, datas, rastreio e a mensalidade paga a que corresponde.
document.addEventListener('click', async (ev) => {
  const bt = ev.target.closest('[data-ed-antigo]');
  if (!bt) return;
  const aid = id;
  const [a, boxes] = await Promise.all([api(`/assinaturas/${aid}`), api('/boxes')]);
  const e = a.envios.find((x) => String(x.id) === bt.dataset.edAntigo);
  if (!e) return;
  const d10 = (v) => (v ? String(v).slice(0, 10) : '');
  const opBox = [...boxes.jornada.map((b) => [b.id, `Box ${b.numero}${b.atividade ? ` · ${b.atividade}` : ''}`]), ...boxes.tematicas.map((b) => [b.id, b.nome])];
  const pagas = a.cobrancas.filter((c) => c.situacao === 'paga' && (!c.envio || c.envio === e.codigo));
  const ligada = a.cobrancas.find((c) => c.envio === e.codigo);
  const j = abrirJanela({
    titulo: `Editar envio antigo ${e.codigo}`,
    conteudo: `<div style="display: flex; flex-direction: column; gap: 4px"><label for="ea-box" style="${LBL}">Box</label>
        <select id="ea-box" name="box_id" style="${CAMPO}">${opBox.map(([id, n]) => `<option value="${id}"${e.box_id == id ? ' selected' : ''}>${h(n)}</option>`).join('')}</select></div>
      <div style="display: flex; flex-wrap: wrap; gap: 12px">
        <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label for="ea-pag" style="${LBL}">Data do pagamento</label><input id="ea-pag" type="date" name="pago_em" value="${d10(e.pago_em)}" style="${CAMPO}"></div>
        <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label for="ea-env" style="${LBL}">Data do envio</label><input id="ea-env" type="date" name="enviado_em" value="${d10(e.enviado_em)}" style="${CAMPO}"></div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 4px"><label for="ea-ras" style="${LBL}">Rastreio (opcional)</label><input id="ea-ras" name="rastreio" value="${h(e.rastreio || '')}" style="${CAMPO}"></div>
      <div style="display: flex; flex-direction: column; gap: 4px"><label for="ea-cob" style="${LBL}">Mensalidade paga deste envio</label>
        <select id="ea-cob" name="cobranca_id" style="${CAMPO}"><option value="">Nenhuma (paga fora deste sistema)</option>${pagas.map((c) => `<option value="${c.id}"${ligada && ligada.id === c.id ? ' selected' : ''}>Paga em ${dataBR(c.pago_em || c.vencimento)} · ${dinheiro(c.valor_pago ?? c.valor_cheio)} · ${h(c.asaas_cobranca_id || c.mp_cobranca_id || '')}</option>`).join('')}</select></div>
      <span style="font-size: 12px; color: #6B7A90; line-height: 1.5">Ao salvar, a próxima box da jornada é recalculada pelos envios já pagos, e os envios previstos que ainda estão na fila (fora de lote) são refeitos com a box certa.</span>`,
    rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="ok" style="${BTN_PRI}">Salvar</button>`,
  });
  j.el.querySelector('.modal')?.style.setProperty('max-width', '520px');
  $('#ok', j.el).onclick = async () => {
    try { await api(`/assinaturas/${aid}/envios-antigos/${e.id}`, { metodo: 'PUT', corpo: lerForm(j.el) }); j.fechar(); avisar('Envio corrigido'); carregar(); }
    catch (er) { avisar(er.message, true); }
  };
});

// Mensalidade paga sem envio (ex.: paga antes do cadastro e ainda não enviada): criar o envio dela.
document.addEventListener('click', async (ev) => {
  const bt = ev.target.closest('[data-gerar-envio]');
  if (!bt) return;
  if (!(await confirmar(`Criar envio da mensalidade paga em ${bt.dataset.pago}?`,
    'Use quando essa mensalidade ainda não foi enviada. O envio entra na Fila de produção já com o pagamento confirmado; a box (jornada ou temática pela data) e o caderno seguem as regras de sempre, e os envios previstos depois dela são reorganizados.', 'Criar envio'))) return;
  try {
    const r = await api(`/assinaturas/${id}/cobrancas/${bt.dataset.gerarEnvio}/gerar-envio`, { metodo: 'POST' });
    const e = r.envio;
    avisar(e ? `Envio ${e.codigo} criado · ${e.tipo === 'tematica' ? e.nome : `Box ${e.numero}`}${e.leva_diario ? ' + caderno' : ''}` : 'Envio criado');
    carregar();
  } catch (er) { avisar(er.message, true); }
});
