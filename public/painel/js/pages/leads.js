import { api, h, $, $$, montarPagina, avisar, abrirJanela, paginacao, dinheiro, copiar, debounce, cpfFormatado, confirmar } from '/painel/js/core.js';

const main = montarPagina('leads', 'Leads');
const estado = { aba: 'nao', pagina: 1, busca: '' };

const TEMPS = [['', 'Definir'], ['frio', 'Frio'], ['morno', 'Morno'], ['quente', 'Quente'], ['perdido', 'Perdido']];
const ESTILO_TEMP = {
  '': 'border: 1px dashed #DCD3BF; background: #FFFFFF; color: #6B7A90;',
  frio: 'border: 1px solid #BFDDF2; background: #EAF5FC; color: #2A5F8E;',
  morno: 'border: 1px solid #F3DC9A; background: #FBEFC9; color: #6B4E00;',
  quente: 'border: 1px solid #F6B9A5; background: #FDE3D9; color: #9A3A1E;',
  perdido: 'border: 1px solid #DCD3BF; background: #EDEBE6; color: #55525F;',
};
const PAROU = { familia: 'Família', dados: 'Meus dados', endereco: 'Endereço', pagamento: 'Pagamento' };
const TH = 'padding: 12px 8px; font-weight: 600';
const TD = 'padding: 12px 8px';
const BTN_EDITAR = 'border: 0; background: transparent; color: #1E3A5F; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer';
const BTN_LINK = 'border: 0; background: #1E3A5F; color: #FDF9EF; padding: 8px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer';
const CAMPO = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
const LBL = 'font-size: 12px; color: #4A5D78';
const LAPIS = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4z"></path></svg>';
const X14 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const PESSOA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"></path></svg>';
const COR_PESSOA = { feminino: 'background: #FCE4EC; color: #A23A62;', masculino: 'background: #E1EFFB; color: #2A5F8E;', nao_informado: 'background: #EDEBE6; color: #55525F;' };

const fone = (v) => { const d = String(v || '').replace(/\D/g, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return v || '—'; };
const dm = (v) => { if (!v) return '—'; const d = new Date(v); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }); };
const dmh = (v) => { const d = new Date(v); return `${dm(v)} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`; };
const isoParaBR = (iso) => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const obsTag = (o) => (o ? `<span style="display: flex; width: fit-content; align-items: center; gap: 4px; margin-top: 4px; font-weight: 500; font-size: 12px; color: #6B4E00; background: #FBEFC9; padding: 2px 8px; border-radius: 6px">${LAPIS}${h(o)}</span>` : '');
const tempSelect = (l) => `<select data-temp="${l.id}" aria-label="Temperatura de ${h(l.nome)}" style="${ESTILO_TEMP[l.temperatura || '']} border-radius: 8px; padding: 6px 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">${TEMPS.map(([v, n]) => `<option value="${v}"${(l.temperatura || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;

function linkStatus(l) {
  if (l.link_pago_em) return `<td style="${TD}"><span style="background: #E3F2EA; color: #24704B; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Pago</span></td>`;
  if (l.link_expira_em) {
    const dias = Math.ceil((new Date(l.link_expira_em) - Date.now()) / 86400000);
    return dias > 0
      ? `<td style="${TD}"><span style="background: #FBEFC9; color: #6B4E00; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Vence em ${dias} dia${dias > 1 ? 's' : ''}</span></td>`
      : `<td style="${TD}"><span style="background: #EDEBE6; color: #55525F; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Link vencido</span></td>`;
  }
  return `<td style="${TD}; color: #6B7A90">${l.email_cadastro_enviado_em ? 'E-mail enviado' : '—'}</td>`;
}

main.style.gap = '20px';
main.innerHTML = `
  <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between">
    <div style="display: flex; flex-direction: column; gap: 2px">
      <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Leads</h1>
      <span style="color: #4A5D78; font-size: 14px">Quem digitou o e-mail no carrinho e ainda não pagou. A temperatura (frio, morno, quente, perdido) é a equipe que marca</span>
    </div>
    <label style="display: flex; align-items: center; gap: 8px; background: #FFFFFF; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 0 12px; min-width: 260px">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>
      <input id="busca" aria-label="Buscar lead" placeholder="Buscar por nome, CPF, e-mail ou WhatsApp" style="flex: 1 1 auto; border: 0; background: transparent; padding: 11px 0; font-family: inherit; font-size: 14px; color: #1E3A5F; outline: none">
    </label>
  </div>
  <div role="tablist" aria-label="Status do lead" id="abas" style="display: flex; gap: 4px; align-self: flex-start; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
  <div id="tabela"></div>
  <nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((e) => { estado.busca = e.target.value; estado.pagina = 1; carregar(); }));

// De onde veio: cupom (pelo link do parceiro ou digitado) e UTMs do primeiro acesso.
const UTM_ROT = { utm_source: 'Origem', utm_medium: 'Meio', utm_campaign: 'Campanha', utm_content: 'Conteúdo', utm_term: 'Termo' };
function origem(l) {
  const partes = [];
  if (l.cupom_codigo) {
    partes.push(`<span style="display: inline-block; background: #FBEFC9; color: #6B4E00; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 12.5px; white-space: nowrap">${h(l.cupom_codigo)}</span>
      <div style="font-size: 12px; color: #4A5D78; margin-top: 3px">${l.cupom_via === 'digitado' ? 'digitado no pagamento' : 'link'}${l.cupom_parceiro ? ` de ${h(l.cupom_parceiro)}` : ''}</div>`);
  }
  const u = l.utm || {};
  const chaves = Object.keys(UTM_ROT).filter((k) => u[k]);
  if (chaves.length) {
    const curto = [u.utm_source, u.utm_medium].filter(Boolean).join(' / ') || u.utm_campaign;
    const tudo = chaves.map((k) => `${UTM_ROT[k]}: ${u[k]}`).join('\n');
    partes.push(`<div title="${h(tudo)}" style="font-size: 12.5px; color: #1E3A5F; margin-top: ${l.cupom_codigo ? '6px' : '0'}"><span style="color: #6B7A90">UTM</span> ${h(curto)}${u.utm_campaign && curto !== u.utm_campaign ? `<div style="font-size: 12px; color: #4A5D78">${h(u.utm_campaign)}</div>` : ''}</div>`);
  }
  return partes.join('') || '<span style="color: #6B7A90">Direto</span>';
}

async function carregar() {
  const r = await api(`/leads?aba=${estado.aba}&pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}`);
  $('#abas').innerHTML = [['nao', 'Não pagos', r.contagens.nao], ['conv', 'Convertidos', r.contagens.conv], ['parc', 'Parceiros', r.contagens.parc], ['perd', 'Perdidos', r.contagens.perd]]
    .map(([id, n, c]) => `<button type="button" role="tab" data-aba="${id}" aria-selected="${estado.aba === id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 16px; border-radius: 7px; cursor: pointer">${n} · ${c}</button>`).join('');
  $$('#abas button').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.pagina = 1; carregar(); });

  const vazio = (n, t) => `<tr style="border-top: 1px solid #F0EBDF"><td colspan="${n}" style="padding: 28px; text-align: center; color: #6B7A90">${t}</td></tr>`;
  const cab = (cols, min) => `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto"><table style="width: 100%; min-width: ${min}px; border-collapse: collapse; font-size: 14px"><thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">${cols.map((c, i) => `<th style="${i === 0 ? 'padding: 12px 14px; font-weight: 600' : TH}${c === 'Ações' ? '; text-align: right' : ''}">${c}</th>`).join('')}</tr></thead><tbody>`;
  let html;
  if (estado.aba === 'nao') {
    html = cab(['Entrou em', 'Nome', 'Origem', 'Temperatura', 'WhatsApp', 'Membros', 'Parou em', 'Link', 'Ações'], 1260) + (r.itens.map((l) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 12px 14px">${dmh(l.criado_em)}</td>
        <td style="${TD}; font-weight: 600">${h(l.nome)} ${obsTag(l.observacoes)}</td>
        <td style="${TD}">${origem(l)}</td>
        <td style="${TD}">${tempSelect(l)}</td>
        <td style="${TD}">${h(fone(l.whatsapp))}</td>
        <td style="${TD}">${l.membros} membros</td>
        <td style="${TD}">${l.recusado_em ? `<span title="${h(l.recusa_motivo ? `Motivo: ${l.recusa_motivo}` : 'O cartão foi recusado na página de pagamento')}" style="display: inline-block; background: #FDE3D9; color: #9A3A1E; padding: 3px 10px; border-radius: 6px; font-size: 13px; font-weight: 600; white-space: nowrap">Cartão recusado</span>${l.recusa_motivo ? `<div style="font-size: 12px; color: #9A3A1E; margin-top: 4px">${h(l.recusa_motivo)}</div>` : ''}` : PAROU[l.etapa]}</td>
        ${linkStatus(l)}
        <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${l.id}" style="${BTN_EDITAR}">Editar</button><button type="button" data-parc="${l.id}" style="${BTN_EDITAR}">É parceiro</button><button type="button" data-link="${l.id}" style="${BTN_LINK}">Gerar link</button></td></tr>`).join('') || vazio(9, 'Nenhum lead aqui.')) + '</tbody></table></div>';
  } else if (estado.aba === 'conv') {
    html = cab(['Entrou em', 'Nome', 'Origem', 'Pagou em', 'Como pagou', 'Assinatura'], 980) + (r.itens.map((l) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px 14px">${dm(l.criado_em)}</td><td style="${TD}; font-weight: 600">${h(l.nome)}</td><td style="${TD}">${origem(l)}</td><td style="${TD}">${dm(l.convertido_em)}</td>
        <td style="${TD}">${l.link_pago_em ? 'Link gerado pela equipe' : l.email_cadastro_enviado_em ? 'E-mail "Recebemos seu cadastro"' : 'Carrinho, na hora'}</td><td style="${TD}">${l.assinatura ? `<a href="/painel/assinantes?aba=assinaturas" style="font-weight: 600">${h(l.assinatura)}</a>` : '—'}</td></tr>`).join('') || vazio(6, 'Nenhum lead convertido ainda.')) + '</tbody></table></div>';
  } else if (estado.aba === 'parc') {
    const TIPO = { parceiro: 'Parceiro', embaixador1: 'Embaixador 1', embaixador2: 'Embaixador 2' };
    const ender = (e) => (e ? [e.cidade, e.uf || e.estado].filter(Boolean).join(' / ') || '—' : 'Sem endereço');
    html = cab(['Entrou em', 'Nome', 'Tipo', 'Cupom', 'Caderno', 'Endereço', 'Membros', 'Ações'], 1040) + (r.itens.map((l) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px 14px">${dm(l.criado_em)}</td><td style="${TD}; font-weight: 600">${h(l.nome)}${obsTag(l.observacoes)}</td>
        <td style="${TD}">${TIPO[l.parceiro_tipo] || '—'}</td><td style="${TD}; font-weight: 600">${h(l.cupom || '—')}</td><td style="${TD}">${h(l.cor || '—')}</td><td style="${TD}">${h(ender(l.endereco))}</td><td style="${TD}">${l.membros} membros</td>
        <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${l.id}" style="${BTN_EDITAR}">Editar</button><a href="/painel/parceiros?id=${l.parceiro_id}" style="${BTN_LINK}; text-decoration: none; display: inline-block">Ver parceiro</a></td></tr>`).join('') || vazio(8, 'Nenhum lead marcado como parceiro.')) + '</tbody></table></div>'
      + '<span style="display: block; margin-top: 10px; font-size: 13px; color: #6B7A90">Parceiros não pagam e não entram na fila de envios. A box deles é enviada por fora. O cadastro (endereço, caderno e membros) fica aqui no lead.</span>';
  } else {
    html = cab(['Entrou em', 'Nome', 'Origem', 'WhatsApp', 'Perdido em', 'Ações'], 1000) + (r.itens.map((l) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px 14px">${dm(l.criado_em)}</td><td style="${TD}; font-weight: 600">${h(l.nome)}${obsTag(l.observacoes)}</td><td style="${TD}">${origem(l)}</td><td style="${TD}">${h(fone(l.whatsapp))}</td><td style="${TD}">${dm(l.perdido_em)}</td>
        <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${l.id}" style="${BTN_EDITAR}">Editar</button><button type="button" data-voltar="${l.id}" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 7px 12px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Voltar para não pagos</button></td></tr>`).join('') || vazio(6, 'Nenhum lead perdido.')) + '</tbody></table></div>'
      + '<span style="display: block; margin-top: 10px; font-size: 13px; color: #6B7A90">Se um lead perdido pagar, ele vai sozinho para Convertidos.</span>';
  }
  $('#tabela').innerHTML = html;
  paginacao($('#pg'), { pagina: estado.pagina, total: r.total, ir: (p) => { estado.pagina = p; carregar(); } });

  $$('[data-temp]').forEach((s) => s.onchange = async () => {
    try { await api(`/leads/${s.dataset.temp}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: s.value || null } }); avisar(s.value === 'perdido' ? 'Lead movido para Perdidos' : 'Temperatura salva'); carregar(); } catch (e) { avisar(e.message, true); }
  });
  $$('[data-voltar]').forEach((b) => b.onclick = async () => { await api(`/leads/${b.dataset.voltar}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: null } }); avisar('Lead voltou para Não pagos'); carregar(); });
  $$('[data-ed]').forEach((b) => b.onclick = () => editar(b.dataset.ed));
  $$('[data-link]').forEach((b) => b.onclick = () => gerarLink(b.dataset.link));
  $$('[data-parc]').forEach((b) => b.onclick = () => virarParceiro(b.dataset.parc));
}

async function virarParceiro(id) {
  const l = await api(`/leads/${id}`);
  let unidade = 'percentual';
  const sugestao = String(l.nome || '').split(' ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const j = abrirJanela({
    titulo: 'Marcar como parceiro',
    subtitulo: `${h(l.nome || l.email)} · ${h(l.email)}`,
    conteudo: `<span style="font-size: 14px; color: #4A5D78; line-height: 1.5">Cria o parceiro com o nome, e-mail, CPF e WhatsApp do lead, e o cupom dele. Ele sai de Não pagos, não recebe e-mail de carrinho e não entra na fila de envios. Com esse e-mail ele entra no Painel do Parceiro.</span>
      <div style="display: flex; flex-wrap: wrap; gap: 12px">
        <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 4px"><label for="pc-tipo" style="${LBL}">Tipo</label><select id="pc-tipo" name="tipo" style="${CAMPO}"><option value="parceiro">Parceiro</option><option value="embaixador1">Embaixador 1</option><option value="embaixador2">Embaixador 2</option></select></div>
        <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 4px"><label for="pc-cod" style="${LBL}">Código do cupom</label><input id="pc-cod" name="codigo" value="${h(sugestao)}" style="${CAMPO}; text-transform: uppercase"></div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end">
        <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label for="pc-valor" style="${LBL}">Desconto que a família ganha</label><input id="pc-valor" name="valor" inputmode="decimal" style="${CAMPO}"></div>
        <div role="group" aria-label="Unidade" id="pc-unid" style="display: flex; background: #FAF7EF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
      </div>
      <div role="radiogroup" aria-label="Vale para" style="display: flex; flex-wrap: wrap; gap: 16px; font-size: 14px"><label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="aplica_em" value="primeiro_mes" checked style="width: 18px; height: 18px; accent-color: #1E3A5F">Só o primeiro mês</label><label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="aplica_em" value="todas" style="width: 18px; height: 18px; accent-color: #1E3A5F">Todas as mensalidades</label></div>`,
    rodape: `<button type="button" data-fechar style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer">Cancelar</button>
      <button type="button" id="pc-ok" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Marcar como parceiro</button>`,
  });
  $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));
  const unid = () => {
    $('#pc-unid', j.el).innerHTML = [['percentual', '%'], ['valor', 'R$']].map(([v, n]) => `<button type="button" data-u="${v}" aria-pressed="${unidade === v}" style="border: 0; ${unidade === v ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F;'} padding: 9px 16px; border-radius: 7px; font-family: inherit; font-size: 14px; cursor: pointer">${n}</button>`).join('');
    $$('[data-u]', j.el).forEach((b) => b.onclick = () => { unidade = b.dataset.u; unid(); });
  };
  unid();
  $('#pc-ok', j.el).onclick = async () => {
    const d = { tipo_desconto: unidade };
    $$('[name]', j.el).forEach((el) => { if (el.type === 'radio') { if (el.checked) d[el.name] = el.value; } else d[el.name] = el.value; });
    try {
      const r = await api(`/leads/${id}/parceiro`, { metodo: 'POST', corpo: d });
      j.fechar(); avisar('Agora é parceiro'); estado.aba = 'parc'; carregar();
    } catch (e) { avisar(e.message, true); }
  };
}

async function editar(id) {
  const [l, cores, precos] = await Promise.all([api(`/leads/${id}`), api('/config/cores'), api('/config/precos')]);
  const membros = l.membros.map((m) => ({ nome: m.nome, nasc: isoParaBR(m.nascimento), genero: m.genero }));
  let editando = null;
  let novo = null;
  const campo = (rot, nome, val, flex, extra = '') => `<div style="flex: ${flex}; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">${rot}</label><input name="${nome}" value="${h(val || '')}" ${extra} style="${CAMPO}"></div>`;
  const j = abrirJanela({
    titulo: 'Editar lead',
    conteudo: `<div style="display: flex; flex-wrap: wrap; gap: 12px">
        ${campo('Nome', 'nome', l.nome, '1 1 240px')}
        ${campo('CPF', 'cpf', cpfFormatado(l.cpf), '1 1 180px', 'inputmode="numeric"')}
        ${campo('WhatsApp', 'whatsapp', l.whatsapp, '1 1 180px')}
        ${campo('E-mail', 'email', l.email, '1 1 240px', 'type="email"')}
        <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">Temperatura</label><select name="temperatura" style="${CAMPO}">${TEMPS.map(([v, n]) => `<option value="${v}"${(l.temperatura || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">Cor do caderno</label><select name="cor_diario_id" style="${CAMPO}"><option value="">—</option>${cores.map((c) => `<option value="${c.id}"${l.cor_diario_id == c.id ? ' selected' : ''}>${h(c.nome)}</option>`).join('')}</select></div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 6px">
        <label for="ed-obs" style="font-size: 14px; font-weight: 600">Observações</label>
        <textarea id="ed-obs" name="observacoes" rows="3" placeholder="Ex: Pediu para chamar depois do dia 20" style="${CAMPO}; resize: vertical">${h(l.observacoes || '')}</textarea>
        <span style="font-size: 12px; color: #6B7A90">Só a equipe vê. Fica só no lead; não passa para a assinatura.</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px">
        <span style="font-size: 14px; font-weight: 600">Membros</span>
        <div id="mem" style="display: flex; flex-direction: column; gap: 8px"></div>
        <button type="button" id="addm" style="align-self: flex-start; border: 1px dashed #DCD3BF; background: #FAF7EF; color: #1E3A5F; padding: 9px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">+ Adicionar membro</button>
        <span style="font-size: 12px; color: #6B7A90">Membros 1 e 2 são obrigatórios. Cada extra soma ${dinheiro(precos.valor_membro_extra)} por mês.</span>
      </div>`,
    rodape: `${l.convertido_em ? '' : '<button type="button" id="excluir" style="margin-right: auto; border: 0; background: transparent; color: #C24E2E; padding: 11px 4px; font-family: inherit; font-size: 14px; font-weight: 600; text-decoration: underline; cursor: pointer">Excluir lead</button>'}<button type="button" data-fechar style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer">Cancelar</button>
      <button type="button" id="salvar" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Salvar</button>`,
  });
  $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));
  const btnExcluir = $('#excluir', j.el);
  if (btnExcluir) btnExcluir.onclick = async () => {
    j.fechar();
    if (!await confirmar('Excluir lead?', `O lead <b>${h(l.nome || l.email)}</b> será apagado de vez, com os membros e os links de pagamento. Não dá para desfazer.`, 'Excluir lead', true)) return editar(id);
    try { await api(`/leads/${id}`, { metodo: 'DELETE' }); avisar('Lead excluído'); carregar(); } catch (e) { avisar(e.message, true); }
  };
  const MINI = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F; background: #FFFFFF; display: block; width: 100%; box-sizing: border-box; margin-top: 4px';
  const desenhar = () => {
    $('#mem', j.el).innerHTML = membros.map((m, i) => (editando === i
      ? `<div data-caixa style="display: flex; flex-direction: column; gap: 10px; border: 1.5px solid #1E3A5F; border-radius: 10px; padding: 12px; background: #FAF7EF">
          <div style="display: flex; flex-wrap: wrap; gap: 10px">
            <div style="flex: 1 1 200px; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">Nome<input data-f="nome" value="${h(m.nome)}" style="${MINI}"></label></div>
            <div style="flex: 1 1 140px; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">Nascimento<input data-f="nasc" value="${h(m.nasc)}" placeholder="dd/mm/aaaa" inputmode="numeric" style="${MINI}"></label></div>
            <div style="flex: 1 1 160px; display: flex; flex-direction: column; gap: 4px"><label style="${LBL}">Gênero<select data-f="genero" style="${MINI}">${[['feminino', 'Feminino'], ['masculino', 'Masculino'], ['nao_informado', 'Prefiro não responder']].map(([v, n]) => `<option value="${v}"${m.genero === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
          </div>
          <div style="display: flex; gap: 8px; justify-content: flex-end"><button type="button" data-cancel style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 8px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">Cancelar</button><button type="button" data-ok style="border: 0; background: #1E3A5F; color: #FDF9EF; padding: 8px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">OK</button></div>
        </div>`
      : `<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 14px; border: 1px solid #ECE6D8; border-radius: 10px; padding: 10px 12px">
          <span aria-hidden="true" style="${COR_PESSOA[m.genero] || COR_PESSOA.nao_informado} width: 28px; height: 28px; flex: 0 0 auto; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center">${PESSOA}</span>
          <span style="flex: 1 1 200px">${h(m.nome || 'Novo membro')} · ${h(m.nasc || '—')}${i >= 2 ? ' · extra' : ''}</span>
          <button type="button" data-edm="${i}" style="border: 0; background: transparent; color: #1E3A5F; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Editar</button>
          ${i >= 2 ? `<button type="button" data-rm="${i}" aria-label="Remover membro" style="width: 32px; height: 32px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center">${X14}</button>` : ''}
        </div>`)).join('');
    $$('[data-edm]', j.el).forEach((b) => b.onclick = () => { editando = Number(b.dataset.edm); desenhar(); });
    $$('[data-rm]', j.el).forEach((b) => b.onclick = () => { membros.splice(Number(b.dataset.rm), 1); editando = null; desenhar(); });
    const ok = $('[data-ok]', j.el);
    if (ok) {
      ok.onclick = () => { $$('[data-f]', $('[data-caixa]', j.el)).forEach((el) => { membros[editando][el.dataset.f] = el.value; }); editando = null; novo = null; desenhar(); };
      $('[data-cancel]', j.el).onclick = () => { if (novo === editando) membros.splice(editando, 1); editando = null; novo = null; desenhar(); };
    }
  };
  desenhar();
  $('#addm', j.el).onclick = () => { if (editando !== null) return; membros.push({ nome: '', nasc: '', genero: 'nao_informado' }); editando = novo = membros.length - 1; desenhar(); };
  $('#salvar', j.el).onclick = async () => {
    if (editando !== null) return avisar('Termine de editar o membro (OK ou Cancelar).', true);
    const d = {};
    $$('[name]', j.el).forEach((el) => { d[el.name] = el.value; });
    d.membros = membros.map((m) => ({ nome: m.nome, nascimento: m.nasc, genero: m.genero }));
    try { await api(`/leads/${id}`, { metodo: 'PUT', corpo: d }); j.fechar(); avisar('Lead salvo'); carregar(); } catch (e) { avisar(e.message, true); }
  };
}

async function gerarLink(id) {
  const [l, cuponsR, cores] = await Promise.all([api(`/leads/${id}`), api('/config/cupons?pagina=1'), api('/config/cores')]);
  const cupons = cuponsR.itens.filter((c) => c.status === 'ativo');
  const cor = cores.find((c) => c.id == l.cor_diario_id);
  let modo = 'nenhum';
  let unidade = 'percentual';
  const DESC = [['nenhum', 'Sem desconto'], ['cupom', 'Cupom cadastrado'], ['avulso', 'Desconto avulso']];
  const j = abrirJanela({
    titulo: 'Link de pagamento',
    subtitulo: `${h(l.nome || l.email)} · ${l.membros.length} membros${cor ? ` · caderno ${h(cor.nome.toLowerCase())}` : ''}`,
    conteudo: `<div style="display: flex; flex-direction: column; gap: 8px">
        <span id="lk-desc" style="font-size: 14px; font-weight: 600">Desconto</span>
        <div role="radiogroup" aria-labelledby="lk-desc" id="descs" style="display: flex; flex-wrap: wrap; gap: 8px"></div>
      </div>
      <div data-v="cupom" hidden style="display: flex; flex-direction: column; gap: 6px">
        <label for="lk-cupom" style="font-size: 14px; font-weight: 600">Cupom</label>
        <select id="lk-cupom" name="cupom_id" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF">${cupons.map((c) => `<option value="${c.id}">${h(c.codigo)} · ${c.tipo_desconto === 'percentual' ? Number(c.valor) + '%' : dinheiro(c.valor)} ${c.aplica_em === 'todas' ? 'em todas' : 'no 1º mês'}</option>`).join('') || '<option value="">Nenhum cupom ativo</option>'}</select>
      </div>
      <div data-v="avulso" hidden style="display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end">
          <div style="display: flex; flex-direction: column; gap: 6px; flex: 1 1 160px"><label for="lk-valor" id="lk-valor-lbl" style="font-size: 14px; font-weight: 600">Valor do desconto</label><input id="lk-valor" name="valor" inputmode="decimal" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F"></div>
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
      const c = await api(`/leads/${id}/previa`, { metodo: 'POST', corpo: corpo() });
      $('#valores', j.el).innerHTML = `<div style="display: flex; justify-content: space-between"><span>Primeira mensalidade</span><b>${dinheiro(c.primeira.valor)}</b></div>
        <div style="display: flex; justify-content: space-between; color: #4A5D78"><span>Depois, todo mês</span><span>${dinheiro(c.seguintes.valor)}</span></div>`;
    } catch (e) { $('#valores', j.el).innerHTML = `<span style="color: #6B7A90">${h(e.message)}</span>`; }
  }, 250);
  const desenhar = () => {
    $('#descs', j.el).innerHTML = DESC.map(([v, n]) => `<button type="button" role="radio" aria-checked="${modo === v}" data-d="${v}" style="${modo === v ? 'border: 2px solid #1E3A5F; background: #EAF5FC; color: #1E3A5F;' : 'border: 1.5px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F;'} flex: 1 1 140px; border-radius: 10px; padding: 11px 14px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">${n}</button>`).join('');
    $('#unid', j.el).innerHTML = [['percentual', '%'], ['valor', 'R$']].map(([v, n]) => `<button type="button" data-u="${v}" aria-pressed="${unidade === v}" style="border: 0; ${unidade === v ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F;'} padding: 9px 16px; border-radius: 7px; font-family: inherit; font-size: 14px; cursor: pointer">${n}</button>`).join('');
    $$('[data-v]', j.el).forEach((el) => { el.hidden = !(el.dataset.v === modo || (el.dataset.v === 'avulso' && modo === 'cupom')); });
    $('#lk-valor-lbl', j.el).textContent = modo === 'cupom' ? 'Desconto a mais (opcional)' : 'Valor do desconto';
    $('#lk-valor', j.el).placeholder = modo === 'cupom' ? 'Deixe vazio para só o cupom' : '';
    $$('[data-d]', j.el).forEach((b) => b.onclick = () => { modo = b.dataset.d; desenhar(); previa(); });
    $$('[data-u]', j.el).forEach((b) => b.onclick = () => { unidade = b.dataset.u; desenhar(); previa(); });
  };
  desenhar();
  j.el.addEventListener('input', previa);
  j.el.addEventListener('change', previa);
  previa();
  $('#gerar', j.el).onclick = async () => {
    try {
      const r = await api(`/leads/${id}/link`, { metodo: 'POST', corpo: corpo() });
      const p = $('#pronto', j.el);
      p.hidden = false;
      p.innerHTML = `<span style="font-size: 14px; font-weight: 600">Link gerado · vale 7 dias</span>
        <div style="display: flex; gap: 8px"><input aria-label="Link de pagamento" readonly value="${h(r.url)}" style="flex: 1 1 auto; min-width: 0; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: ui-monospace, monospace; font-size: 13px; color: #1E3A5F; background: #FAF7EF"><button type="button" id="cl" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 10px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar link</button></div>
        <button type="button" id="cw" style="align-self: flex-start; border: 0; background: #1E3A5F; color: #FDF9EF; padding: 10px 16px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar mensagem para o WhatsApp</button>
        <span style="font-size: 12px; color: #6B7A90">O link abre o carrinho de ${h(String(l.nome || l.email).split(' ')[0])} já preenchido, na etapa onde parou, com o desconto aplicado.</span>`;
      $('#cl', j.el).onclick = () => copiar(r.url, 'Link copiado');
      $('#cw', j.el).onclick = () => copiar(r.mensagem, 'Mensagem copiada');
      $('#gerar', j.el).hidden = true;
      carregar();
    } catch (e) { avisar(e.message, true); }
  };
}

carregar().then(() => {
  const abrir = new URLSearchParams(location.search).get('link');
  if (abrir) { history.replaceState(null, '', location.pathname); gerarLink(abrir); }
}).catch((e) => avisar(e.message, true));
