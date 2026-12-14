import { api, h, $, $$, montarPagina, avisar, abrirJanela, paginacao, dinheiro, dataBR, copiar, params, hojeISO } from '/painel/js/core.js';

const main = montarPagina('parceiros', 'Parceiros');
const TIPO = { parceiro: 'Parceiro', embaixador1: 'Embaixador 1', embaixador2: 'Embaixador 2' };
const OK = 'background: #E3F2EA; color: #24704B;', PEN = 'background: #FDE3D9; color: #9A3A1E;', OFF = 'background: #EDEBE6; color: #55525F;', AM = 'background: #FBEFC9; color: #6B4E00;', AZ = 'background: #EAF5FC; color: #1E3A5F;';
const tag = (st, t) => `<span style="${st} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">${t}</span>`;
const STATUS_ASS = { ativa: tag(OK, 'Ativa'), aguardando_pagamento: tag(PEN, 'Aguardando pagamento'), cancelada: tag(OFF, 'Cancelada') };
const BTN_ACAO = 'border: 0; background: transparent; color: #1E3A5F; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer';
const BTN_SEC = 'border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer';
const BTN_PRI = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer';
const CAMPO = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
const SECAO = 'background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 20px 24px';
const H2 = "margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 20px";
const THS = 'text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const partes = (iso) => { const [a, m] = String(iso).slice(0, 10).split('-').map(Number); return { a, m }; };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const mesCurto = (iso) => { const { a, m } = partes(iso); return `${cap(MESES[m - 1])}/${String(a).slice(2)}`; };
const mesMin = (iso) => { const { a, m } = partes(iso); return `${MESES[m - 1]}/${String(a).slice(2)}`; };
const periodo = (iso) => { const { a, m } = partes(iso); const ult = new Date(a, m, 0).getDate(); const mm = String(m).padStart(2, '0'); return `01/${mm} a ${ult}/${mm}`; };
const regraTxt = (r) => (r ? `${Number(r.percentual)}% ${r.regra === 'primeira' ? 'da 1ª mensalidade' : 'de cada mensalidade'}` : '');
const regraFam = (r) => (r ? `${r.tipo ? TIPO[r.tipo] + ' · ' : ''}${Number(r.percentual)}% ${r.regra === 'primeira' ? 'da 1ª mensalidade' : 'de cada'}` : '—');
const dmaCurto = (v) => { const d = dataBR(v, true); return d.length === 10 ? d.slice(0, 6) + d.slice(8) : d; };
const navPg = (el, o) => paginacao(el, o);
let pagina = 1;

async function lista() {
  const r = await api(`/parceiros?pagina=${pagina}`);
  const atual = partes(r.mes_atual);
  const anterior = atual.m === 1 ? 12 : atual.m - 1;
  main.style.gap = '20px';
  main.innerHTML = `
    <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between">
      <div style="display: flex; flex-direction: column; gap: 2px">
        <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Parceiros</h1>
        <span style="color: #4A5D78; font-size: 14px">Comissão fechada por mês, pela data em que o pagamento da família foi confirmado</span>
      </div>
      <button type="button" id="novo" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 12px 20px; border-radius: 10px; font-family: inherit; font-size: 15px; font-weight: 600; cursor: pointer">Novo parceiro</button>
    </div>
    <div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
      <table style="width: 100%; min-width: 960px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}; background: #FAF7EF">
          <th style="padding: 12px 14px; font-weight: 600">Parceiro</th><th style="padding: 12px 8px; font-weight: 600">Tipo</th><th style="padding: 12px 8px; font-weight: 600">Cupom</th>
          <th style="padding: 12px 8px; font-weight: 600">Assinaturas ativas</th>
          <th style="padding: 12px 8px; font-weight: 600">${cap(MESES[atual.m - 1])} <span style="text-transform: none; letter-spacing: 0; font-weight: 400">(em andamento)</span></th>
          <th style="padding: 12px 8px; font-weight: 600">${cap(MESES[anterior - 1])}</th>
          <th style="padding: 12px 8px; font-weight: 600; text-align: right">Ações</th></tr></thead>
        <tbody>
          ${r.itens.map((p) => `<tr style="border-top: 1px solid #F0EBDF">
            <td style="padding: 12px 14px; font-weight: 600">${h(p.nome)}</td>
            <td style="padding: 12px 8px">${TIPO[p.tipo]}</td>
            ${p.cupom ? `<td style="padding: 12px 8px; font-family: ui-monospace, monospace">${h(p.cupom)}</td>` : '<td style="padding: 12px 8px; color: #9A3A1E">Sem cupom</td>'}
            <td style="padding: 12px 8px">${p.familias_ativas}</td>
            ${p.cupom ? `<td style="padding: 12px 8px">${dinheiro(p.comissao_mes_atual)} <span style="color: #6B7A90">estimativa</span></td>` : '<td style="padding: 12px 8px; color: #6B7A90">—</td>'}
            ${p.status_mes_anterior ? `<td style="padding: 12px 8px">${p.status_mes_anterior === 'pago' ? tag(OK, 'Pago') : tag(AM, 'Pendente')}</td>` : '<td style="padding: 12px 8px; color: #6B7A90">—</td>'}
            <td style="padding: 8px; text-align: right; white-space: nowrap"><a href="?id=${p.id}" style="${BTN_ACAO}; text-decoration: none; display: inline-block">Ver</a><button type="button" data-ed="${p.id}" style="${BTN_ACAO}">Editar</button></td></tr>`).join('')
            || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="7" style="padding: 28px; text-align: center; color: #6B7A90">Nenhum parceiro cadastrado.</td></tr>'}
        </tbody>
      </table>
    </div>
    <nav id="pg"></nav>`;
  navPg($('#pg'), { pagina, total: r.total, ir: (p) => { pagina = p; lista(); } });
  $('#novo').onclick = () => janela({}, lista);
  $$('[data-ed]').forEach((b) => b.onclick = () => janela(r.itens.find((p) => p.id == b.dataset.ed), lista));
}

async function janela(p, depois) {
  const cfg = await api('/config/comissoes').catch(() => ({}));
  let tipo = p.tipo || 'parceiro';
  const fld = (id, rot, nome, flex, extra = '') => `<div style="flex: ${flex}; min-width: 0; display: flex; flex-direction: column; gap: 6px"><label for="${id}" style="font-size: 14px; font-weight: 600">${rot}</label><input id="${id}" name="${nome}" value="${h(p[nome] || '')}" ${extra} style="${CAMPO}"></div>`;
  const j = abrirJanela({
    titulo: p.id ? 'Editar parceiro' : 'Novo parceiro',
    conteudo: `
      ${fld('p-nome', 'Nome', 'nome', '1 1 auto')}
      <div style="display: flex; flex-wrap: wrap; gap: 14px">${fld('p-email', 'E-mail', 'email', '1 1 220px', 'type="email"')}${fld('p-whats', 'WhatsApp', 'whatsapp', '1 1 180px', 'type="tel"')}</div>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">${fld('p-doc', 'CPF ou CNPJ', 'documento', '1 1 200px')}${fld('p-pix', 'Chave Pix', 'chave_pix', '1 1 200px')}</div>
      <div style="display: flex; flex-direction: column; gap: 8px">
        <span id="p-tipo" style="font-size: 14px; font-weight: 600">Tipo de parceria</span>
        <div role="group" aria-labelledby="p-tipo" id="tipos" style="display: flex; flex-wrap: wrap; gap: 8px"></div>
        <span style="font-size: 12px; color: #6B7A90">Percentuais definidos em Configurações › Comissões${p.id ? '. Mudar o tipo vale só para famílias novas.' : ''}</span>
      </div>
      ${p.id ? '' : '<div style="background: #EAF5FC; border-radius: 10px; padding: 12px 14px; font-size: 13px; line-height: 1.5">Depois de criar, cadastre o cupom dele em <b>Configurações › Cupons</b>, escolhendo este parceiro como dono.</div>'}`,
    rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">${p.id ? 'Salvar alterações' : 'Criar parceiro'}</button>`,
  });
  j.el.querySelector('.modal')?.style.setProperty('max-width', '600px');
  const desenhar = () => {
    $('#tipos', j.el).innerHTML = Object.entries(TIPO).map(([v, n]) => `<button type="button" data-t="${v}" aria-pressed="${tipo === v}" style="${tipo === v ? 'border: 2px solid #1E3A5F; background: #EAF5FC; color: #1E3A5F;' : 'border: 1.5px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F;'} flex: 1 1 150px; text-align: left; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 14px; cursor: pointer; display: flex; flex-direction: column; gap: 2px"><b style="font-weight: 600">${n}</b><span style="font-size: 12px; opacity: 0.8">${regraTxt(cfg[v]) || '&nbsp;'}</span></button>`).join('');
    $$('[data-t]', j.el).forEach((b) => b.onclick = () => { tipo = b.dataset.t; desenhar(); });
  };
  desenhar();
  $('#salvar', j.el).onclick = async () => {
    const d = { tipo };
    $$('input[name]', j.el).forEach((el) => { d[el.name] = el.value; });
    try { await api(p.id ? `/parceiros/${p.id}` : '/parceiros', { metodo: p.id ? 'PUT' : 'POST', corpo: d }); j.fechar(); avisar('Parceiro salvo'); depois(); } catch (e) { avisar(e.message, true); }
  };
}

async function detalhe(id) {
  const p = await api(`/parceiros/${id}`);
  const est = { pm: 1, pf: 1 };
  const regraP = p.regra_atual ? `${TIPO[p.tipo]} · ${regraTxt(p.regra_atual)}` : TIPO[p.tipo];
  main.style.gap = '20px';
  main.innerHTML = `
    <a href="/painel/parceiros" style="align-self: flex-start; color: #4A5D78; padding: 6px 0; font-size: 14px; font-weight: 500; text-decoration: none">‹ Parceiros</a>
    <div style="display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: space-between">
      <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
        <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">${h(p.nome)}</h1>
        <span style="background: #EAF5FC; padding: 3px 10px; border-radius: 6px; font-size: 13px; font-weight: 600">${h(regraP)}</span>
        ${p.cupom ? `<span style="font-family: ui-monospace, monospace; font-size: 13px; background: #FAF7EF; border: 1px solid #ECE6D8; padding: 3px 9px; border-radius: 6px">${h(p.cupom)}</span>` : '<span style="color: #9A3A1E; font-size: 13px; font-weight: 600">Sem cupom</span>'}
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">${p.cupom ? '<button type="button" id="link" title="Link do site com o cupom aplicado. Fica guardado 7 dias no navegador da pessoa." style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 10px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Copiar link do parceiro</button>' : ''}<button type="button" id="ed" style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 10px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Editar parceiro</button></div>
    </div>
    <section style="${SECAO}">
      <dl style="margin: 0; display: flex; flex-wrap: wrap; gap: 16px 40px">
        ${[['E-mail', p.email], ['WhatsApp', p.whatsapp], ['CPF ou CNPJ', p.documento]].map(([l, v]) => `<div style="display: flex; flex-direction: column; gap: 2px"><dt style="font-size: 13px; color: #6B7A90">${l}</dt><dd style="margin: 0; font-weight: 500">${h(v || '—')}</dd></div>`).join('')}
        <div style="display: flex; flex-direction: column; gap: 2px"><dt style="font-size: 13px; color: #6B7A90">Chave Pix</dt><dd style="margin: 0; font-weight: 500; display: flex; gap: 8px; align-items: center">${h(p.chave_pix || '—')}${p.chave_pix ? '<button type="button" id="pix" style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 4px 10px; border-radius: 6px; font-family: inherit; font-size: 12px; cursor: pointer">Copiar</button>' : ''}</dd></div>
      </dl>
    </section>
    <section style="${SECAO}; display: flex; flex-direction: column; gap: 12px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between">
        <h2 style="${H2}">Link do parceiro</h2>
        <label style="display: flex; align-items: center; gap: 8px; font-size: 14px; color: #4A5D78">Mês
          <select id="fmes" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 9px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F; background: #FFFFFF">
            <option value="">Desde o início</option>${p.funil.map((m, i) => `<option value="${m.mes}"${i === 0 ? ' selected' : ''}>${mesCurto(m.mes)}</option>`).join('')}
          </select></label>
      </div>
      <div id="fkpis" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px"></div>
      <div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}"><th style="padding: 10px 8px; font-weight: 600">Mês</th><th style="padding: 10px 8px; font-weight: 600">Acessos</th><th style="padding: 10px 8px; font-weight: 600">Leads</th><th style="padding: 10px 8px; font-weight: 600">Assinantes</th></tr></thead>
        <tbody id="funil"></tbody></table></div>
      <span style="font-size: 13px; color: #6B7A90">Acessos: quem abriu o link do parceiro (a mesma pessoa conta uma vez por dia; contagem desde 13/12/2026). Leads: e-mail no carrinho com o cupom. Assinantes: assinaturas com o cupom. É o mesmo que o parceiro vê no painel dele.</span>
    </section>
    <section style="${SECAO}; display: flex; flex-direction: column; gap: 12px">
      <h2 style="${H2}">Comissões por mês</h2>
      <div style="overflow-x: auto"><table style="width: 100%; min-width: 760px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}"><th style="padding: 10px 8px; font-weight: 600">Mês</th><th style="padding: 10px 8px; font-weight: 600">Pagamentos</th><th style="padding: 10px 8px; font-weight: 600">Pago pelas famílias</th><th style="padding: 10px 8px; font-weight: 600">Comissão</th><th style="padding: 10px 8px; font-weight: 600">Status</th><th style="padding: 10px 8px; font-weight: 600; text-align: right"></th></tr></thead>
        <tbody id="meses"></tbody></table></div>
      <nav id="pg-m" style="border-top: 1px solid #F0EBDF; padding-top: 12px"></nav>
    </section>
    <section style="${SECAO}; display: flex; flex-direction: column; gap: 12px">
      <h2 style="${H2}">Quem usou o cupom</h2>
      <span style="font-size: 13px; color: #6B7A90">Cada família fica com a regra do tipo que o parceiro tinha quando ela assinou. Mudar o tipo vale só para famílias novas.</span>
      <div style="overflow-x: auto"><table style="width: 100%; min-width: 900px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}"><th style="padding: 10px 8px; font-weight: 600">Assinante</th><th style="padding: 10px 8px; font-weight: 600">Assinatura</th><th style="padding: 10px 8px; font-weight: 600">Desde</th><th style="padding: 10px 8px; font-weight: 600">Status</th><th style="padding: 10px 8px; font-weight: 600">Mensalidades pagas</th><th style="padding: 10px 8px; font-weight: 600">Regra de comissão</th></tr></thead>
        <tbody id="fams"></tbody></table></div>
      <nav id="pg-f" style="border-top: 1px solid #F0EBDF; padding-top: 12px"></nav>
    </section>`;

  const LNK_MES = 'border: 0; background: transparent; color: #1E3A5F; padding: 0; font-family: inherit; font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: #B8C0CC; cursor: pointer';
  const desenharMeses = () => {
    const pag = p.meses.slice((est.pm - 1) * 10, est.pm * 10);
    $('#meses').innerHTML = pag.map((m) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 12px 8px"><button type="button" data-mes="${m.mes}" style="${LNK_MES}">${mesCurto(m.mes)}</button></td>
        <td style="padding: 12px 8px">${m.pagamentos}</td><td style="padding: 12px 8px">${dinheiro(m.pago_familias)}</td>
        ${m.status === 'em_andamento' ? `<td style="padding: 12px 8px">${dinheiro(m.valor)} <span style="color: #6B7A90">estimativa</span></td>` : `<td style="padding: 12px 8px; font-weight: 600">${dinheiro(m.pago_em ? m.valor_pago : m.valor)}</td>`}
        <td style="padding: 12px 8px">${m.status === 'em_andamento' ? tag(AZ, 'Em andamento') : m.status === 'pago' ? tag(OK, `Pago em ${dataBR(m.pago_em)}`) : tag(AM, 'Pendente')}</td>
        <td style="padding: 8px; text-align: right; white-space: nowrap">${m.status === 'pendente' ? `<button type="button" data-mes="${m.mes}" style="border: 0; background: #1E3A5F; color: #FDF9EF; padding: 8px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Marcar como pago</button>` : m.status === 'pago' ? `<button type="button" data-desfazer="${m.mes}" style="border: 0; background: transparent; color: #4A5D78; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">Desfazer</button>` : ''}</td></tr>`).join('')
      || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="6" style="padding: 24px; text-align: center; color: #6B7A90">Ainda não há pagamentos com o cupom deste parceiro.</td></tr>';
    navPg($('#pg-m'), { pagina: est.pm, total: p.meses.length, sufixo: 'clique no mês para ver o detalhe · mais recentes primeiro', ir: (n) => { est.pm = n; desenharMeses(); } });
    $$('[data-mes]').forEach((b) => b.onclick = () => abrirMes(p.meses.find((m) => m.mes === b.dataset.mes)));
    $$('[data-desfazer]').forEach((b) => b.onclick = () => desfazer(b.dataset.desfazer));
  };
  const desenharFams = () => {
    const pag = p.familias.slice((est.pf - 1) * 10, est.pf * 10);
    $('#fams').innerHTML = pag.map((f) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 12px 8px">${h(f.nome)} <span style="color: #6B7A90">· ${h(f.assinante_codigo)}</span></td>
        <td style="padding: 12px 8px"><a href="/painel/assinatura?id=${f.id}">${h(f.codigo)}</a></td>
        <td style="padding: 12px 8px">${dmaCurto(f.criado_em)}</td><td style="padding: 12px 8px">${STATUS_ASS[f.status]}</td>
        <td style="padding: 12px 8px">${f.mensalidades_pagas}</td><td style="padding: 12px 8px; font-size: 13px; color: #4A5D78">${h(regraFam(f.regra_comissao))}</td></tr>`).join('')
      || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="6" style="padding: 24px; text-align: center; color: #6B7A90">Ninguém usou o cupom ainda.</td></tr>';
    navPg($('#pg-f'), { pagina: est.pf, total: p.familias.length, ir: (n) => { est.pf = n; desenharFams(); } });
  };
  const desenharFunil = () => {
    const sel = $('#fmes').value;
    const tot = p.funil.reduce((t, m) => ({ acessos: t.acessos + m.acessos, leads: t.leads + m.leads, assinantes: t.assinantes + m.assinantes }), { acessos: 0, leads: 0, assinantes: 0 });
    const m = sel ? p.funil.find((x) => x.mes === sel) : tot;
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
    const kpi = (rot, n, sub) => `<div style="background: #FAF7EF; border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 4px"><span style="font-size: 13px; color: #6B7A90">${rot}</span><b style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 26px">${n}</b><span style="font-size: 12px; color: #6B7A90">${sub}</span></div>`;
    $('#fkpis').innerHTML = kpi('Acessos', m.acessos, 'abriram o link') + kpi('Leads', m.leads, m.acessos ? `${pct(m.leads, m.acessos)} dos acessos` : 'e-mail no carrinho') + kpi('Assinantes', m.assinantes, m.leads ? `${pct(m.assinantes, m.leads)} dos leads` : 'assinaram');
    $('#funil').innerHTML = p.funil.map((x) => `<tr style="border-top: 1px solid #F0EBDF;${x.mes === sel ? ' background: #FBEFC9; font-weight: 600' : ''}"><td style="padding: 10px 8px">${mesCurto(x.mes)}</td><td style="padding: 10px 8px">${x.acessos}</td><td style="padding: 10px 8px">${x.leads}</td><td style="padding: 10px 8px">${x.assinantes}</td></tr>`).join('')
      || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="4" style="padding: 20px; text-align: center; color: #6B7A90">Sem cupom.</td></tr>';
  };
  $('#fmes').onchange = desenharFunil;
  desenharFunil();
  desenharMeses();
  desenharFams();

  const desfazer = async (mes) => {
    try { await api(`/parceiros/${id}/meses/${mes}/pagar`, { metodo: 'DELETE' }); avisar('Pagamento desfeito'); detalhe(id); } catch (e) { avisar(e.message, true); }
  };

  async function abrirMes(m) {
    const itens = await api(`/parceiros/${id}/meses/${m.mes}`);
    let pg = 1;
    const totPago = itens.reduce((s, i) => s + Number(i.valor_pago), 0);
    const totCom = itens.reduce((s, i) => s + Number(i.comissao), 0);
    const j = abrirJanela({
      titulo: `Comissão de ${mesMin(m.mes)}`,
      subtitulo: `${h(p.nome)} · ${h(regraP)} · pagamentos confirmados de ${periodo(m.mes)}`,
      conteudo: `
        <div style="overflow-x: auto; border: 1px solid #ECE6D8; border-radius: 12px">
          <table style="width: 100%; min-width: 620px; border-collapse: collapse; font-size: 14px">
            <thead><tr style="${THS}; background: #FAF7EF"><th style="padding: 10px 12px; font-weight: 600">Assinante</th><th style="padding: 10px 8px; font-weight: 600">Assinatura</th><th style="padding: 10px 8px; font-weight: 600">Pagamento</th><th style="padding: 10px 8px; font-weight: 600">Valor pago</th><th style="padding: 10px 8px; font-weight: 600">Comissão</th></tr></thead>
            <tbody id="mes-itens"></tbody>
            <tbody><tr style="border-top: 2px solid #ECE6D8; background: #FAF7EF"><td style="padding: 11px 12px; font-weight: 600" colspan="3">Total · ${itens.length} pagamento${itens.length === 1 ? '' : 's'}</td><td style="padding: 11px 8px; font-weight: 600">${dinheiro(totPago)}</td><td style="padding: 11px 8px; font-weight: 600">${dinheiro(totCom)}</td></tr></tbody>
          </table>
        </div>
        <div id="mes-pg"></div>
        ${m.status === 'em_andamento' ? '<div style="background: #EAF5FC; border-radius: 10px; padding: 12px 14px; font-size: 13px">Mês em andamento: o valor é uma estimativa e pode mudar até o último dia do mês.</div>' : ''}
        ${m.status === 'pendente' ? `<div style="border-top: 1px solid #F0EBDF; padding-top: 16px; display: flex; flex-direction: column; gap: 12px">
            <h3 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 18px">Registrar pagamento</h3>
            <div style="display: flex; flex-wrap: wrap; gap: 12px">
              <div style="flex: 0 1 200px; display: flex; flex-direction: column; gap: 6px"><label for="pg-data" style="font-size: 14px; font-weight: 600">Data do pagamento</label><input id="pg-data" type="date" value="${hojeISO()}" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F"></div>
              <div style="flex: 1 1 280px; display: flex; flex-direction: column; gap: 6px"><label for="pg-obs" style="font-size: 14px; font-weight: 600">Observação <span style="font-weight: 400; color: #6B7A90">(opcional)</span></label><textarea id="pg-obs" rows="2" placeholder="Ex: Pix enviado pela conta da empresa" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F; resize: vertical"></textarea></div>
            </div>
            <button type="button" id="pagar" style="align-self: flex-end; ${BTN_PRI}">Marcar como pago</button>
          </div>` : ''}
        ${m.status === 'pago' ? `<div style="border-top: 1px solid #F0EBDF; padding-top: 16px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between">
            <div style="display: flex; flex-direction: column; gap: 4px">
              <span style="align-self: flex-start; background: #E3F2EA; color: #24704B; padding: 3px 10px; border-radius: 6px; font-weight: 600; font-size: 13px">Pago em ${dataBR(m.pago_em, true)}</span>
              <span style="font-size: 13px; color: #4A5D78">Obs: ${h(m.observacao || '—')}</span>
            </div>
            <button type="button" id="desf" style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 9px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">Desfazer</button>
          </div>` : ''}`,
    });
    j.el.querySelector('.modal')?.style.setProperty('max-width', '760px');
    const desenhar = () => {
      $('#mes-itens', j.el).innerHTML = itens.slice((pg - 1) * 10, pg * 10).map((i) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 11px 12px">${h(i.assinante)} <span style="color: #6B7A90">· ${h(i.assinante_codigo)}</span></td><td style="padding: 11px 8px">${h(i.assinatura)}</td><td style="padding: 11px 8px">${dataBR(i.pago_em)}</td><td style="padding: 11px 8px">${dinheiro(i.valor_pago)}</td><td style="padding: 11px 8px">${dinheiro(i.comissao)}</td></tr>`).join('');
      const ini = itens.length ? (pg - 1) * 10 + 1 : 0;
      const fim = Math.min(pg * 10, itens.length);
      $('#mes-pg', j.el).innerHTML = `<div style="display: flex; justify-content: space-between; align-items: center; gap: 12px"><span style="font-size: 12px; color: #6B7A90">Mostrando ${ini}–${fim} de ${itens.length} · 10 por página</span>${itens.length > 10 ? `<span style="display: flex; gap: 4px"><button type="button" data-p="-1" ${pg === 1 ? 'disabled' : ''} aria-label="Página anterior" style="width: 34px; height: 34px; border: 1px solid #ECE6D8; background: #FFFFFF; color: ${pg === 1 ? '#B8C0CC' : '#1E3A5F'}; border-radius: 8px; cursor: pointer">‹</button><button type="button" data-p="1" ${fim >= itens.length ? 'disabled' : ''} aria-label="Próxima página" style="width: 34px; height: 34px; border: 1px solid #ECE6D8; background: #FFFFFF; color: ${fim >= itens.length ? '#B8C0CC' : '#1E3A5F'}; border-radius: 8px; cursor: pointer">›</button></span>` : ''}</div>`;
      $$('[data-p]', j.el).forEach((b) => b.onclick = () => { pg += Number(b.dataset.p); desenhar(); });
    };
    desenhar();
    $('#pagar', j.el)?.addEventListener('click', async () => {
      try { await api(`/parceiros/${id}/meses/${m.mes}/pagar`, { metodo: 'POST', corpo: { pago_em: $('#pg-data', j.el).value, observacao: $('#pg-obs', j.el).value } }); j.fechar(); avisar('Pagamento registrado'); detalhe(id); } catch (e) { avisar(e.message, true); }
    });
    $('#desf', j.el)?.addEventListener('click', async () => { j.fechar(); desfazer(m.mes); });
  }

  $('#ed').onclick = () => janela(p, () => detalhe(id));
  $('#link')?.addEventListener('click', () => copiar(`${location.origin}/carrinho?cupom=${encodeURIComponent(p.cupom)}`, 'Link do parceiro copiado'));
  $('#pix')?.addEventListener('click', () => copiar(p.chave_pix, 'Chave Pix copiada'));
}

const { id } = params();
(id ? detalhe(id) : lista()).catch((e) => avisar(e.message, true));
