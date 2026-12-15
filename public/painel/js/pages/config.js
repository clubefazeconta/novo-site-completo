import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, paginacao, dinheiro, dataBR, enviarImagem, copiar , linkCupom } from '/painel/js/core.js';

const main = montarPagina('config', 'Configurações');
const ABAS = [
  ['precos', 'Preços'], ['cores', 'Cores do caderno'], ['promocoes', 'Promoções'], ['cupons', 'Cupons'],
  ['comissoes', 'Comissões'], ['pesquisa', 'Pesquisa'], ['embalagem', 'Embalagem'], ['envios', 'Envios'],  ['emails', 'E-mails'], ['enviados', 'E-mails enviados'], ['cobranca', 'Cobrança'],
];
let aba = new URLSearchParams(location.search).get('aba') || 'precos';
if (!ABAS.some(([id]) => id === aba)) aba = 'precos';

// ---------- estilos do canvas ----------
const SECAO = 'background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 24px; display: flex; flex-direction: column';
const H2 = "margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 21px";
const NOTA = 'font-size: 13px; color: #6B7A90';
const DESC = 'font-size: 14px; color: #4A5D78';
const LBL = 'font-size: 14px; font-weight: 600';
const CAMPO = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
const BTN_NOVO = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 10px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer';
const BTN_SALVAR = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 12px 22px; border-radius: 10px; font-family: inherit; font-size: 15px; font-weight: 600; cursor: pointer';
const BTN_SEC = 'border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer';
const BTN_PRI = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer';
const BTN_ACAO = 'border: 0; background: transparent; color: #1E3A5F; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer';
const BTN_X = 'width: 34px; height: 34px; margin-left: 4px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle';
const X16 = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const X14 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const UPLOAD = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"></path></svg>';
const THS = 'text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF';
const OK = 'background: #E3F2EA; color: #24704B;', AM = 'background: #FBEFC9; color: #6B4E00;', OFF = 'background: #EDEBE6; color: #55525F;';
const tag = (st, t) => `<span style="${st} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">${t}</span>`;
const STATUS = { ativa: tag(OK, 'Ativa'), ativo: tag(OK, 'Ativo'), agendada: tag(AM, 'Agendada'), encerrada: tag(OFF, 'Encerrada'), encerrado: tag(OFF, 'Encerrado') };
const escolha = (on) => (on ? 'border: 2px solid #1E3A5F; background: #EAF5FC; color: #1E3A5F;' : 'border: 1.5px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F;');
const ddmm = (v) => dataBR(v);
const ddmmaa = (v) => { const d = dataBR(v, true); return d.length === 10 ? d.slice(0, 6) + d.slice(8) : d; };
const reais = (v) => dinheiro(v).replace(/,00$/, '');
const decimalBR = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toFixed(2).replace('.', ','));
const fld = (id, rot, attrs = '', ajuda = '', flex = '') => `<div style="${flex ? `flex: ${flex}; min-width: 0; ` : ''}display: flex; flex-direction: column; gap: 6px"><label for="${id}" style="${LBL}">${rot}</label><input id="${id}" ${attrs} style="${CAMPO}">${ajuda ? `<span style="font-size: 12px; color: #6B7A90">${ajuda}</span>` : ''}</div>`;
const valeRadios = (nome, atual) => `<div style="display: flex; flex-direction: column; gap: 8px"><span id="${nome}-l" style="${LBL}">Vale para</span>
  <div role="radiogroup" aria-labelledby="${nome}-l" style="display: flex; flex-wrap: wrap; gap: 16px; font-size: 14px">
    <label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="${nome}" value="primeiro_mes" ${atual !== 'todas' ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #1E3A5F">Só o primeiro mês</label>
    <label style="display: flex; align-items: center; gap: 8px"><input type="radio" name="${nome}" value="todas" ${atual === 'todas' ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #1E3A5F">Todas as mensalidades</label>
  </div></div>`;
const unidadeGrupo = () => `<div role="group" aria-label="Unidade do desconto" data-unid style="display: flex; background: #FAF7EF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>`;
function ligarUnidade(raiz, inicial, aoMudar = () => {}) {
  let u = inicial;
  const el = $('[data-unid]', raiz);
  const desenhar = () => {
    el.innerHTML = [['percentual', '%'], ['valor', 'R$']].map(([v, n]) => `<button type="button" data-u="${v}" aria-pressed="${u === v}" style="border: 0; ${u === v ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F;'} padding: 9px 16px; border-radius: 7px; font-family: inherit; font-size: 14px; cursor: pointer">${n}</button>`).join('');
    $$('[data-u]', el).forEach((b) => b.onclick = () => { u = b.dataset.u; desenhar(); aoMudar(u); });
  };
  desenhar();
  return () => u;
}
const janela = (opts, largura) => { const j = abrirJanela(opts); j.el.querySelector('.modal')?.style.setProperty('max-width', largura); return j; };
const radioVal = (raiz, nome) => $(`[name="${nome}"]:checked`, raiz)?.value;

main.style.gap = '20px';
main.innerHTML = `
  <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Configurações</h1>
  <div role="tablist" aria-label="Seções das configurações" id="abas" style="display: flex; flex-wrap: wrap; gap: 4px; align-self: flex-start; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
  <div id="conteudo" style="display: contents"></div>`;
const conteudo = $('#conteudo');

function render() {
  $('#abas').innerHTML = ABAS.map(([id, n]) => `<button type="button" role="tab" data-aba="${id}" aria-selected="${aba === id}" style="${aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 14px; border-radius: 7px; cursor: pointer">${n}</button>`).join('');
  $$('#abas [data-aba]').forEach((b) => b.onclick = () => { aba = b.dataset.aba; history.replaceState(null, '', `?aba=${aba}`); render(); });
  conteudo.innerHTML = '';
  ({ precos, cores, promocoes, cupons, comissoes, pesquisa, embalagem, envios: remetente, emails, enviados, cobranca })[aba]().catch((e) => avisar(e.message, true));
}

// ---------- Preços ----------
async function precos() {
  const p = await api('/config/precos');
  const caixaR = (id, val) => `<div style="display: flex; align-items: center; background: #FFFFFF; border: 1.5px solid #DCD3BF; border-radius: 10px"><span style="padding-left: 14px; color: #6B7A90">R$</span><input id="${id}" inputmode="decimal" value="${h(decimalBR(val))}" style="flex: 1 1 auto; min-width: 0; border: 0; background: transparent; padding: 12px 10px; font-family: inherit; font-size: 16px; color: #1E3A5F; outline: none"></div>`;
  conteudo.innerHTML = `
    <section style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
      <div style="flex: 2 1 460px; min-width: 0; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 24px; display: flex; flex-direction: column; gap: 20px">
        <h2 style="${H2}">Preços do plano mensal</h2>
        <div style="display: flex; flex-wrap: wrap; gap: 20px">
          <div style="flex: 1 1 200px; display: flex; flex-direction: column; gap: 6px"><label for="preco-plano" style="${LBL}">Plano mensal</label><span style="${NOTA}">Inclui 2 membros</span>${caixaR('preco-plano', p.preco_plano)}</div>
          <div style="flex: 1 1 200px; display: flex; flex-direction: column; gap: 6px"><label for="preco-extra" style="${LBL}">Membro extra</label><span style="${NOTA}">Por membro além dos 2, todo mês</span>${caixaR('preco-extra', p.valor_membro_extra)}</div>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center">
          <button type="button" id="salvar" style="${BTN_SALVAR}">Salvar preços</button>
          <span style="${NOTA}">Vale só para novas assinaturas. Quem já assina mantém o valor</span>
        </div>
      </div>
      <aside style="flex: 1 1 280px; min-width: 0; background: #EAF5FC; border-radius: 14px; padding: 22px; display: flex; flex-direction: column; gap: 10px">
        <h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 18px">Simulação</h2>
        <div id="sim" style="display: flex; flex-direction: column; gap: 10px"></div>
        <span style="${NOTA}; color: #4A5D78">Antes de promoção e cupom</span>
      </aside>
    </section>`;
  const num = (id) => Number(String($(id).value).replace(/\./g, '').replace(',', '.')) || 0;
  const sim = () => {
    const plano = num('#preco-plano');
    const extra = num('#preco-extra');
    $('#sim').innerHTML = [2, 3, 4].map((n) => `<div style="display: flex; justify-content: space-between; font-size: 14px"><span>Família de ${n}</span><strong>${dinheiro(plano + extra * (n - 2))}</strong></div>`).join('');
  };
  sim();
  $('#preco-plano').oninput = sim;
  $('#preco-extra').oninput = sim;
  $('#salvar').onclick = async () => {
    try { await api('/config/precos', { metodo: 'PUT', corpo: { preco_plano: $('#preco-plano').value, valor_membro_extra: $('#preco-extra').value } }); avisar('Preços salvos'); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Cores ----------
async function cores() {
  const lista = await api('/config/cores');
  const cartao = (c) => {
    const foto = !!c.foto_id;
    return `<div style="flex: 1 1 240px; max-width: 320px; min-width: 0; border: 1px ${foto ? 'solid #ECE6D8' : 'dashed #DCD3BF'}; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column${foto ? '' : '; background: #FAF7EF'}">
      ${foto ? `<div style="aspect-ratio: 4 / 3; max-width: 100%; background: ${h(c.hex)}22; overflow: hidden"><img src="/arquivos/${c.foto_id}" alt="Caderno Faz e Conta ${h(c.nome)}" style="width: 100%; height: 100%; object-fit: cover; display: block"></div>`
        : `<div style="aspect-ratio: 4 / 3; max-width: 100%; display: flex; flex-direction: column; gap: 8px; align-items: center; justify-content: center; text-align: center; padding: 12px; box-sizing: border-box; font-size: 13px; color: #6B7A90"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="9" cy="10" r="2"></circle><path d="M21 16l-5-5-8 8"></path></svg><span>Sem foto ainda</span></div>`}
      <div style="padding: 14px; display: flex; flex-direction: column; gap: 12px">
        <div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="width: 22px; height: 22px; border-radius: 50%; background: ${h(c.hex)}; display: block"></span><span style="flex: 1 1 auto; font-weight: 600">${h(c.nome)}</span>
          <label style="display: flex; align-items: center; gap: 6px; font-size: 13px${foto ? '' : '; color: #8A96A8'}"><input type="checkbox" data-disp="${c.id}" ${foto && c.ativa ? 'checked' : ''} ${foto ? '' : 'disabled'} style="width: 18px; height: 18px; accent-color: #1E3A5F">Disponível</label></div>
        ${foto ? '' : '<span style="font-size: 12px; color: #6B7A90">Envie a foto para deixar disponível</span>'}
        <div style="display: flex; gap: 8px; align-items: center">
          <button type="button" data-ed="${c.id}" style="flex: 1 1 auto; ${foto ? 'border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; font-weight: 500;' : 'border: 0; background: #1E3A5F; color: #FDF9EF; font-weight: 600;'} padding: 9px 12px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">${foto ? 'Editar' : 'Editar e enviar foto'}</button>
          ${c.usos ? '' : `<button type="button" data-del="${c.id}" aria-label="Excluir ${h(c.nome)}" title="Excluir" style="${BTN_X}; margin-left: 0">${X16}</button>`}
        </div>
        ${c.usos ? `<span style="font-size: 12px; color: #6B7A90">${c.usos} família${c.usos === 1 ? '' : 's'} com essa cor</span>` : ''}
      </div></div>`;
  };
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 16px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between"><h2 style="${H2}">Cores do caderno</h2><button type="button" id="nova" style="${BTN_NOVO}">Nova cor</button></div>
      <span style="${DESC}">Só as cores disponíveis aparecem no carrinho. A foto aparece quando a família escolhe a cor, para ver como fica o caderno.</span>
      <div style="display: flex; flex-wrap: wrap; gap: 16px">${lista.map(cartao).join('') || `<span style="${NOTA}">Nenhuma cor cadastrada.</span>`}</div>
      ${lista.length ? '<span style="font-size: 13px; color: #6B7A90">O X só aparece em cor que nenhuma família escolheu.</span>' : ''}
    </section>`;
  $('#nova').onclick = () => janelaCor();
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaCor(lista.find((c) => c.id == b.dataset.ed)));
  $$('[data-disp]').forEach((ch) => ch.onchange = async () => {
    const c = lista.find((x) => x.id == ch.dataset.disp);
    try { await api(`/config/cores/${c.id}`, { metodo: 'PUT', corpo: { nome: c.nome, hex: c.hex, foto_id: c.foto_id, ativa: ch.checked } }); avisar(ch.checked ? 'Cor disponível no carrinho' : 'Cor fora do carrinho'); cores(); } catch (e) { avisar(e.message, true); }
  });
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir cor?', 'A cor sai do carrinho e da lista.', 'Excluir', true))) return;
    try { await api(`/config/cores/${b.dataset.del}`, { metodo: 'DELETE' }); cores(); } catch (e) { avisar(e.message, true); }
  });
}
function janelaCor(c = {}) {
  let fotoId = c.foto_id || null;
  const editar = !!c.id;
  const j = janela({
    titulo: editar ? 'Editar cor' : 'Nova cor',
    conteudo: `
      <div style="display: flex; flex-wrap: wrap; gap: 16px">
        ${fld('cor-nome', 'Nome da cor', `value="${h(c.nome || '')}" placeholder="Ex: Verde"`, 'É o nome que a família vê no carrinho', '2 1 220px')}
        <div style="flex: 1 1 140px; min-width: 0; display: flex; flex-direction: column; gap: 6px"><label for="cor-amostra" style="${LBL}">Amostra</label>
          <div style="display: flex; align-items: center; gap: 10px; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 6px 10px"><input id="cor-amostra" type="color" value="${h(c.hex || '#9BCB8A')}" style="width: 36px !important; height: 36px; border: 0; padding: 0; background: transparent; flex: 0 0 36px"><span id="cor-hex" style="font-family: ui-monospace, monospace; font-size: 13px; color: #4A5D78">${h((c.hex || '#9BCB8A').toUpperCase())}</span></div>
          <span style="font-size: 12px; color: #6B7A90">Bolinha de cor no carrinho</span></div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px"><span style="${LBL}">Foto do caderno</span><div id="foto-area"></div></div>
      <div style="display: flex; flex-direction: column; gap: 4px">
        <label id="disp-l" style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500"><input type="checkbox" id="disp" style="width: 18px !important; height: 18px; accent-color: #1E3A5F">Disponível no carrinho</label>
        <span id="disp-ajuda" style="font-size: 12px; color: #6B7A90; padding-left: 26px">Envie a foto para poder deixar disponível</span>
      </div>`,
    rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">${editar ? 'Salvar alterações' : 'Criar cor'}</button>`,
  }, '520px');
  const enviar = async (file) => {
    if (!file) return;
    try { const r = await enviarImagem(file); fotoId = r.id; $('#disp', j.el).checked = true; desenharFoto(); } catch (err) { avisar(err.message, true); }
  };
  const desenharFoto = () => {
    $('#foto-area', j.el).innerHTML = fotoId
      ? `<div style="display: flex; gap: 14px; align-items: center"><div style="width: 140px; aspect-ratio: 4 / 3; max-width: 100%; border-radius: 10px; overflow: hidden; background: #FAF7EF"><img src="/arquivos/${fotoId}" alt="Foto atual" style="width: 100%; height: 100%; object-fit: cover; display: block"></div>
          <div style="display: flex; flex-direction: column; gap: 6px"><label for="cor-foto" style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 9px 14px; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; text-align: center">Trocar foto</label><span style="font-size: 12px; color: #6B7A90">JPG ou PNG</span></div>
          <input id="cor-foto" type="file" accept="image/png,image/jpeg" style="position: absolute; width: 1px !important; height: 1px; opacity: 0"></div>`
      : `<label for="cor-foto" id="soltar" style="position: relative; border: 1.5px dashed #DCD3BF; border-radius: 12px; background: #FAF7EF; padding: 22px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; color: #4A5D78; font-size: 14px; cursor: pointer">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"></path></svg>
          <span><b style="color: #1E3A5F">Escolher foto</b> ou arrastar aqui</span>
          <span style="font-size: 12px; color: #6B7A90">JPG ou PNG · aparece no carrinho quando a família escolhe essa cor</span>
          <input id="cor-foto" type="file" accept="image/png,image/jpeg" style="position: absolute; width: 1px !important; height: 1px; opacity: 0"></label>`;
    $('#cor-foto', j.el).onchange = (e) => enviar(e.target.files[0]);
    const zona = $('#soltar', j.el);
    if (zona) {
      zona.ondragover = (e) => { e.preventDefault(); zona.style.borderColor = '#1E3A5F'; };
      zona.ondragleave = () => { zona.style.borderColor = '#DCD3BF'; };
      zona.ondrop = (e) => { e.preventDefault(); enviar(e.dataTransfer.files[0]); };
    }
    const disp = $('#disp', j.el);
    disp.disabled = !fotoId;
    if (!fotoId) disp.checked = false;
    $('#disp-l', j.el).style.color = fotoId ? '#1E3A5F' : '#8A96A8';
    $('#disp-ajuda', j.el).hidden = !!fotoId;
  };
  $('#disp', j.el).checked = !!(c.foto_id && c.ativa !== false);
  desenharFoto();
  $('#cor-amostra', j.el).oninput = (e) => { $('#cor-hex', j.el).textContent = e.target.value.toUpperCase(); };
  $('#salvar', j.el).onclick = async () => {
    const corpo = { nome: $('#cor-nome', j.el).value, hex: $('#cor-amostra', j.el).value, foto_id: fotoId, ativa: !!fotoId && $('#disp', j.el).checked };
    try { await api(editar ? `/config/cores/${c.id}` : '/config/cores', { metodo: editar ? 'PUT' : 'POST', corpo }); j.fechar(); avisar('Cor salva'); cores(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Promoções ----------
let pgPromo = 1;
function descPromo(p) {
  if (p.tipo === 'membro_gratis') return `${p.qtd_membros} membro${p.qtd_membros > 1 ? 's' : ''} extra${p.qtd_membros > 1 ? 's' : ''} grátis`;
  if (p.tipo === 'desconto_valor') return `${reais(p.valor)} de desconto`;
  if (p.tipo === 'desconto_percentual') return `${Number(p.valor)}% de desconto`;
  return 'Brinde grátis';
}
async function promocoes() {
  const r = await api(`/config/promocoes?pagina=${pgPromo}`);
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 16px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between"><h2 style="${H2}">Promoções</h2><button type="button" id="nova" style="${BTN_NOVO}">Nova promoção</button></div>
      <div style="overflow-x: auto"><table style="width: 100%; min-width: 900px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}"><th style="padding: 10px 12px; font-weight: 600">Nome</th><th style="padding: 10px 8px; font-weight: 600">Tipo</th><th style="padding: 10px 8px; font-weight: 600">Vale para</th><th style="padding: 10px 8px; font-weight: 600">Validade</th><th style="padding: 10px 8px; font-weight: 600">Status</th><th style="padding: 10px 8px; font-weight: 600; text-align: right">Ações</th></tr></thead>
        <tbody>${r.itens.map((p) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px; font-weight: 600">${h(p.nome)}</td><td style="padding: 12px 8px">${descPromo(p)}</td><td style="padding: 12px 8px">${p.aplica_em === 'todas' ? 'Todas as mensalidades' : 'Primeiro mês'}</td>
            <td style="padding: 12px 8px">${ddmm(p.inicio)} a ${p.fim ? ddmm(p.fim) : 'sem fim'}</td><td style="padding: 12px 8px">${STATUS[p.status] || h(p.status)}</td>
            <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${p.id}" style="${BTN_ACAO}">Editar</button>${p.status !== 'encerrada' ? `<button type="button" data-enc="${p.id}" style="${BTN_ACAO}">Encerrar</button>` : ''}${p.usos ? '' : `<button type="button" data-del="${p.id}" aria-label="Excluir promoção" title="Excluir" style="${BTN_X}">${X16}</button>`}</td></tr>`).join('')
          || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="6" style="padding: 24px; text-align: center; color: #6B7A90">Nenhuma promoção.</td></tr>'}</tbody>
      </table></div>
      <nav id="pg" style="border-top: 1px solid #F0EBDF; padding-top: 14px"></nav>
      <span style="${NOTA}">Tipos: membros extras grátis, desconto em R$ ou %, brinde grátis (frase + imagem). Soma com cupom e é aplicada antes dele. O X só aparece em promoção que ninguém usou.</span>
    </section>`;
  paginacao($('#pg'), { pagina: pgPromo, total: r.total, ir: (p) => { pgPromo = p; promocoes(); } });
  $('#nova').onclick = () => janelaPromo();
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaPromo(r.itens.find((p) => p.id == b.dataset.ed)));
  $$('[data-enc]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Encerrar promoção?', 'Ela para de valer para novas assinaturas. Quem já assinou com desconto recorrente continua com ele.', 'Encerrar'))) return;
    await api(`/config/promocoes/${b.dataset.enc}/encerrar`, { metodo: 'POST' }); promocoes();
  });
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir promoção?', 'Ela ainda não foi usada por nenhuma família.', 'Excluir', true))) return;
    try { await api(`/config/promocoes/${b.dataset.del}`, { metodo: 'DELETE' }); promocoes(); } catch (e) { avisar(e.message, true); }
  });
}
function janelaPromo(p = {}) {
  let imgId = p.brinde_imagem_id || null;
  let tipo = p.tipo === 'brinde' ? 'brinde' : p.tipo?.startsWith('desconto') ? 'desconto' : 'membros';
  const editar = !!p.id;
  const TIPOS = [['membros', 'Membros extras grátis', 'x membros sem custo'], ['desconto', 'Desconto', 'em R$ ou %'], ['brinde', 'Brinde grátis', 'frase + imagem']];
  const j = janela({
    titulo: editar ? 'Editar promoção' : 'Nova promoção',
    conteudo: `
      ${fld('promo-nome', 'Nome da promoção', `value="${h(p.nome || '')}" placeholder="Ex: Black Friday"`, 'Uso interno, para vocês acharem na lista')}
      <div style="display: flex; flex-direction: column; gap: 8px"><span id="promo-tipo" style="${LBL}">Tipo</span><div role="group" aria-labelledby="promo-tipo" id="tipos" style="display: flex; flex-wrap: wrap; gap: 8px"></div></div>
      <div data-v="membros" style="display: flex; flex-direction: column; gap: 6px; max-width: 220px"><label for="promo-qtd" style="${LBL}">Quantos membros extras grátis</label><input id="promo-qtd" type="number" min="1" value="${h(p.qtd_membros ?? 1)}" style="${CAMPO}"></div>
      <div data-v="desconto" style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end">
        <div style="display: flex; flex-direction: column; gap: 6px; flex: 1 1 160px; min-width: 0"><label for="promo-valor" style="${LBL}">Valor do desconto</label><input id="promo-valor" inputmode="decimal" value="${h(p.valor ? String(Number(p.valor)).replace('.', ',') : '')}" style="${CAMPO}"></div>
        ${unidadeGrupo()}
      </div>
      <div data-v="brinde" style="display: flex; flex-direction: column; gap: 12px">
        ${fld('promo-frase', 'Frase do brinde', `value="${h(p.brinde_frase || '')}" placeholder="Ex: Ganhe um kit de massinha na primeira box"`, 'Aparece no site e no carrinho')}
        <label for="promo-img" style="position: relative; border: 1.5px dashed #DCD3BF; border-radius: 12px; background: #FAF7EF; padding: 18px; display: flex; align-items: center; gap: 12px; color: #4A5D78; font-size: 14px; cursor: pointer">
          <span id="promo-prev" style="display: contents">${imgId ? `<img src="/arquivos/${imgId}" alt="" style="width: 48px; height: 48px; object-fit: cover; border-radius: 8px">` : UPLOAD}</span>
          <span><b style="color: #1E3A5F">${imgId ? 'Trocar imagem do brinde' : 'Imagem do brinde'}</b> · JPG ou PNG</span>
          <input id="promo-img" type="file" accept="image/png,image/jpeg" style="position: absolute; width: 1px !important; height: 1px; opacity: 0">
        </label>
      </div>
      ${valeRadios('promo-vale', p.aplica_em)}
      <div style="display: flex; flex-wrap: wrap; gap: 12px">
        ${fld('promo-ini', 'Começa em', `type="date" value="${h(String(p.inicio || '').slice(0, 10))}"`, '', '1 1 180px')}
        ${fld('promo-fim', 'Termina em', `type="date" value="${h(String(p.fim || '').slice(0, 10))}"`, 'Deixe vazio para não ter fim', '1 1 180px')}
      </div>
      <span style="font-size: 12px; color: #6B7A90">Soma com cupom e é aplicada antes dele.${editar ? ' Editar vale daqui pra frente; nada muda para quem já assinou.' : ''}</span>`,
    rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">${editar ? 'Salvar alterações' : 'Criar promoção'}</button>`,
  }, '600px');
  const unidade = ligarUnidade(j.el, p.tipo === 'desconto_valor' ? 'valor' : 'percentual');
  const desenhar = () => {
    $('#tipos', j.el).innerHTML = TIPOS.map(([v, n, d]) => `<button type="button" data-t="${v}" aria-pressed="${tipo === v}" style="${escolha(tipo === v)} flex: 1 1 150px; text-align: left; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 14px; cursor: pointer; display: flex; flex-direction: column; gap: 2px"><b style="font-weight: 600">${n}</b><span style="font-size: 12px; opacity: 0.8">${d}</span></button>`).join('');
    $$('[data-t]', j.el).forEach((b) => b.onclick = () => { tipo = b.dataset.t; desenhar(); });
    $$('[data-v]', j.el).forEach((el) => { el.hidden = el.dataset.v !== tipo; });
  };
  desenhar();
  $('#promo-img', j.el).onchange = async (e) => {
    try { const r = await enviarImagem(e.target.files[0]); imgId = r.id; $('#promo-prev', j.el).innerHTML = `<img src="${r.url}" alt="" style="width: 48px; height: 48px; object-fit: cover; border-radius: 8px">`; } catch (err) { avisar(err.message, true); }
  };
  $('#salvar', j.el).onclick = async () => {
    const corpo = {
      nome: $('#promo-nome', j.el).value,
      tipo: tipo === 'membros' ? 'membro_gratis' : tipo === 'brinde' ? 'brinde' : unidade() === 'valor' ? 'desconto_valor' : 'desconto_percentual',
      qtd_membros: $('#promo-qtd', j.el).value,
      valor: $('#promo-valor', j.el).value,
      brinde_frase: $('#promo-frase', j.el).value,
      brinde_imagem_id: imgId,
      aplica_em: radioVal(j.el, 'promo-vale'),
      inicio: $('#promo-ini', j.el).value,
      fim: $('#promo-fim', j.el).value,
    };
    try { await api(editar ? `/config/promocoes/${p.id}` : '/config/promocoes', { metodo: editar ? 'PUT' : 'POST', corpo }); j.fechar(); avisar('Promoção salva'); promocoes(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Cupons ----------
let pgCupom = 1;
const TIPO_PARC = { parceiro: 'Parceiro', embaixador1: 'Embaixador 1', embaixador2: 'Embaixador 2' };
async function cupons() {
  const [r, parceiros] = await Promise.all([api(`/config/cupons?pagina=${pgCupom}`), api('/parceiros?pagina=1&todos=1')]);
  const tipoDe = (id) => parceiros.itens.find((p) => p.id == id)?.tipo;
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 16px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between"><h2 style="${H2}">Cupons</h2><button type="button" id="novo" style="${BTN_NOVO}">Novo cupom</button></div>
      <div style="overflow-x: auto"><table style="width: 100%; min-width: 980px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="${THS}"><th style="padding: 10px 12px; font-weight: 600">Código</th><th style="padding: 10px 8px; font-weight: 600">Dono</th><th style="padding: 10px 8px; font-weight: 600">Desconto</th><th style="padding: 10px 8px; font-weight: 600">Vale para</th><th style="padding: 10px 8px; font-weight: 600">Usos</th><th style="padding: 10px 8px; font-weight: 600">Validade</th><th style="padding: 10px 8px; font-weight: 600">Status</th><th style="padding: 10px 8px; font-weight: 600; text-align: right">Ações</th></tr></thead>
        <tbody>${r.itens.map((c) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px; font-weight: 600; font-family: ui-monospace, monospace">${h(c.codigo)}</td>
            <td style="padding: 12px 8px">${c.parceiro_nome ? `${h(c.parceiro_nome)} <span style="color: #6B7A90">· ${TIPO_PARC[tipoDe(c.parceiro_id)] || 'Parceiro'}</span>` : 'Interno'}</td>
            <td style="padding: 12px 8px">${c.tipo_desconto === 'percentual' ? Number(c.valor) + '%' : reais(c.valor)}</td><td style="padding: 12px 8px">${c.aplica_em === 'todas' ? 'Todas' : 'Primeiro mês'}</td>
            <td style="padding: 12px 8px">${c.usos} / ${c.limite_usos || 'sem limite'}</td><td style="padding: 12px 8px">${c.validade ? ddmmaa(c.validade) : 'Sem validade'}</td><td style="padding: 12px 8px">${STATUS[c.status] || h(c.status)}</td>
            <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-link="${h(c.codigo)}" title="Copia o link do site com o cupom já aplicado" style="${BTN_ACAO}">Copiar link</button><button type="button" data-ed="${c.id}" style="${BTN_ACAO}">Editar</button>${c.status !== 'encerrado' ? `<button type="button" data-enc="${c.id}" style="${BTN_ACAO}">Encerrar</button>` : ''}${c.usos ? '' : `<button type="button" data-del="${c.id}" aria-label="Excluir cupom" title="Excluir" style="${BTN_X}">${X16}</button>`}</td></tr>`).join('')
          || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="8" style="padding: 24px; text-align: center; color: #6B7A90">Nenhum cupom.</td></tr>'}</tbody>
      </table></div>
      <nav id="pg" style="border-top: 1px solid #F0EBDF; padding-top: 14px"></nav>
      <span style="${NOTA}">O X só aparece em cupom que ninguém usou. Encerrar mantém o desconto de quem já assinou com ele. O cupom soma com a promoção e é aplicado depois dela.</span>
    </section>`;
  paginacao($('#pg'), { pagina: pgCupom, total: r.total, ir: (p) => { pgCupom = p; cupons(); } });
  $('#novo').onclick = () => janelaCupom({}, parceiros.itens, r.itens);
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaCupom(r.itens.find((c) => c.id == b.dataset.ed), parceiros.itens, r.itens));
  $$('[data-link]').forEach((b) => b.onclick = () => linkCupom(b.dataset.link).then((u) => copiar(u, 'Link com o cupom copiado')));
  $$('[data-enc]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Encerrar cupom?', 'Ninguém novo consegue usar. Quem já assinou com cupom recorrente continua com o desconto.', 'Encerrar'))) return;
    await api(`/config/cupons/${b.dataset.enc}/encerrar`, { metodo: 'POST' }); cupons();
  });
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir cupom?', 'Ele ainda não foi usado.', 'Excluir', true))) return;
    try { await api(`/config/cupons/${b.dataset.del}`, { metodo: 'DELETE' }); cupons(); } catch (e) { avisar(e.message, true); }
  });
}
function janelaCupom(c, parceiros) {
  const editar = !!c.id;
  const j = janela({
    titulo: editar ? 'Editar cupom' : 'Novo cupom',
    conteudo: `
      <div style="display: flex; flex-wrap: wrap; gap: 16px">
        <div style="flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 6px"><label for="cupom-codigo" style="${LBL}">Código</label><input id="cupom-codigo" value="${h(c.codigo || '')}" placeholder="Ex: BEMVINDA10" style="${CAMPO}; font-family: ui-monospace, monospace; text-transform: uppercase"><span style="font-size: 12px; color: #6B7A90">O que a família digita no carrinho</span></div>
        <div style="flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 6px"><label for="cupom-dono" style="${LBL}">Dono do cupom</label>
          <select id="cupom-dono" style="${CAMPO}"><option value="">Interno (sem comissão)</option>${parceiros.map((p) => `<option value="${p.id}"${c.parceiro_id == p.id ? ' selected' : ''}${p.cupom && p.cupom !== c.codigo ? ' disabled' : ''}>${h(p.nome)} · ${TIPO_PARC[p.tipo]}${p.cupom && p.cupom !== c.codigo ? ' (já tem cupom)' : ''}</option>`).join('')}</select>
          <span style="font-size: 12px; color: #6B7A90">Cada parceiro tem um cupom só</span></div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end">
        <div style="display: flex; flex-direction: column; gap: 6px; flex: 1 1 160px; min-width: 0"><label for="cupom-valor" style="${LBL}">Desconto para a família</label><input id="cupom-valor" inputmode="decimal" value="${h(c.valor ? String(Number(c.valor)).replace('.', ',') : '')}" style="${CAMPO}"></div>
        ${unidadeGrupo()}
      </div>
      ${valeRadios('cupom-vale', c.aplica_em)}
      <div style="display: flex; flex-wrap: wrap; gap: 12px">
        ${fld('cupom-usos', 'Limite de usos', `type="number" min="1" placeholder="Sem limite" value="${h(c.limite_usos ?? '')}"`, 'Deixe vazio para não ter limite', '1 1 180px')}
        ${fld('cupom-validade', 'Válido até', `type="date" value="${h(String(c.validade || '').slice(0, 10))}"`, 'Deixe vazio para não ter validade', '1 1 180px')}
      </div>
      ${editar ? '<span style="font-size: 12px; color: #6B7A90">Editar vale daqui pra frente. Nada muda para quem já assinou.</span>' : ''}`,
    rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">${editar ? 'Salvar alterações' : 'Criar cupom'}</button>`,
  }, '600px');
  const unidade = ligarUnidade(j.el, c.tipo_desconto === 'valor' ? 'valor' : 'percentual');
  $('#salvar', j.el).onclick = async () => {
    const corpo = {
      codigo: $('#cupom-codigo', j.el).value, parceiro_id: $('#cupom-dono', j.el).value || null, tipo_desconto: unidade(),
      valor: $('#cupom-valor', j.el).value, aplica_em: radioVal(j.el, 'cupom-vale'), limite_usos: $('#cupom-usos', j.el).value, validade: $('#cupom-validade', j.el).value,
    };
    try { await api(editar ? `/config/cupons/${c.id}` : '/config/cupons', { metodo: editar ? 'PUT' : 'POST', corpo }); j.fechar(); avisar('Cupom salvo'); cupons(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Comissões ----------
async function comissoes() {
  const c = await api('/config/comissoes');
  const NOMES = [['parceiro', 'Parceiro'], ['embaixador1', 'Embaixador 1'], ['embaixador2', 'Embaixador 2']];
  const regraTxt = (r) => (r === 'primeira' ? 'da primeira mensalidade' : 'de cada mensalidade paga');
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 18px; max-width: 720px">
      <h2 style="${H2}">Comissões dos parceiros</h2>
      <span style="${DESC}">Calculadas sobre o valor pago pela família. Fechadas por mês. Mudar um percentual vale só para famílias que assinarem depois.</span>
      <div style="display: flex; flex-direction: column; gap: 0">
        ${NOMES.map(([k, n]) => `<div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 14px 0; border-top: 1px solid #F0EBDF"><strong style="flex: 1 1 160px">${n}</strong>
          <div style="display: flex; align-items: center; border: 1.5px solid #DCD3BF; border-radius: 10px; width: 110px; background: #FFFFFF"><input data-pct="${k}" aria-label="Percentual do ${n}" inputmode="decimal" value="${h(String(c[k]?.percentual ?? '').replace('.', ','))}" style="width: 60px; border: 0; background: transparent; padding: 10px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F; outline: none"><span style="color: #6B7A90">%</span></div>
          <span style="flex: 1 1 200px; font-size: 14px; color: #4A5D78">${regraTxt(c[k]?.regra)}</span></div>`).join('')}
      </div>
      <button type="button" id="salvar" style="align-self: flex-start; ${BTN_SALVAR}">Salvar</button>
    </section>`;
  $('#salvar').onclick = async () => {
    const corpo = {};
    for (const [k] of NOMES) corpo[k] = { percentual: $(`[data-pct="${k}"]`).value.replace(',', '.'), regra: c[k]?.regra || (k === 'parceiro' ? 'primeira' : 'todas') };
    try { await api('/config/comissoes', { metodo: 'PUT', corpo }); avisar('Comissões salvas'); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- arrastar para reordenar ----------
function arrastavel(lista, aoSoltar) {
  let arrastando = null;
  $$('[data-id]', lista).forEach((li) => {
    li.draggable = true;
    li.ondragstart = (e) => { arrastando = li; li.style.opacity = '0.5'; e.dataTransfer.effectAllowed = 'move'; };
    li.ondragend = () => { li.style.opacity = ''; arrastando = null; };
    li.ondragover = (e) => {
      e.preventDefault();
      if (!arrastando || arrastando === li) return;
      const r = li.getBoundingClientRect();
      lista.insertBefore(arrastando, e.clientY < r.top + r.height / 2 ? li : li.nextSibling);
    };
    li.ondrop = (e) => { e.preventDefault(); aoSoltar($$('[data-id]', lista).map((x) => Number(x.dataset.id))); };
  });
}
const ALCA = '<span aria-hidden="true" style="color: #A39B88; cursor: grab">⋮⋮</span>';

// ---------- Pesquisa ----------
const TIPO_PERG = [['nota', 'Nota de 1 a 5'], ['texto', 'Texto livre'], ['sim_nao', 'Sim / não'], ['multipla', 'Múltipla escolha'], ['unica', 'Escolha única'], ['foto', 'Upload de foto']];
const nomeTipo = (t) => TIPO_PERG.find(([v]) => v === t)?.[1] || t;
async function pesquisa() {
  const lista = await api('/config/perguntas');
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 16px; max-width: 820px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between"><h2 style="${H2}">Perguntas da pesquisa</h2><button type="button" id="nova" style="${BTN_NOVO}">Nova pergunta</button></div>
      <span style="${DESC}">Alterar uma pergunta não muda as respostas antigas: cada resposta guarda a pergunta como estava. Arraste para mudar a ordem.</span>
      <ol id="perg" style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px">
        ${lista.map((p) => `<li data-id="${p.id}" style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; border: 1px solid #ECE6D8; border-radius: 12px; padding: 12px 14px; background: #FFFFFF${p.ativa ? '' : '; opacity: 0.6'}">${ALCA}
          <span style="flex: 1 1 260px">${h(p.texto)}${p.obrigatoria ? ' <span style="color: #9A3A1E" title="Obrigatória">*</span>' : ''}${p.ativa ? '' : ' <span style="font-size: 12px; color: #6B7A90">· inativa</span>'}</span>
          <span style="font-size: 12px; font-weight: 600; background: ${p.tipo === 'foto' ? '#FBEFC9' : '#EAF5FC'}; padding: 3px 9px; border-radius: 6px">${nomeTipo(p.tipo)}${p.tipo === 'foto' ? ' · vai impressa' : ''}</span>
          <button type="button" data-ed="${p.id}" style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 7px 12px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">Editar</button></li>`).join('')}
      </ol>
      ${lista.length ? '' : `<span style="${NOTA}">Nenhuma pergunta ainda.</span>`}
    </section>`;
  arrastavel($('#perg'), async (ids) => { try { await api('/config/perguntas-ordem', { metodo: 'PUT', corpo: { ids } }); avisar('Ordem salva'); } catch (e) { avisar(e.message, true); } });
  $('#nova').onclick = () => janelaPergunta();
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaPergunta(lista.find((p) => p.id == b.dataset.ed)));
}
function janelaPergunta(p = {}) {
  const editar = !!p.id;
  let tipo = p.tipo || 'nota';
  const opcoes = (p.opcoes && p.opcoes.length ? [...p.opcoes] : ['', '']);
  const j = janela({
    titulo: editar ? 'Editar pergunta' : 'Nova pergunta',
    conteudo: `
      ${fld('perg-texto', 'Pergunta', `value="${h(p.texto || '')}" placeholder="Escreva a pergunta como a família vai ler"`)}
      <div style="display: flex; flex-direction: column; gap: 8px"><span id="perg-tipo" style="${LBL}">Tipo de resposta</span><div role="group" aria-labelledby="perg-tipo" id="tipos" style="display: flex; flex-wrap: wrap; gap: 8px"></div></div>
      <div data-v="opcoes" style="display: flex; flex-direction: column; gap: 8px"><span style="${LBL}">Opções</span><div id="ops" style="display: flex; flex-direction: column; gap: 8px"></div>
        <button type="button" id="addop" style="align-self: flex-start; border: 1px dashed #DCD3BF; background: #FAF7EF; color: #1E3A5F; padding: 9px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">+ Adicionar opção</button></div>
      <div data-v="foto" style="background: #FBEFC9; border-radius: 10px; padding: 12px 14px; font-size: 13px; line-height: 1.5">A foto enviada aparece na ficha de produção e no PDF de fotos da <b>próxima box</b> da família, para imprimir.</div>
      <div style="display: flex; flex-wrap: wrap; gap: 20px">
        <label style="display: flex; align-items: center; gap: 8px; font-size: 14px"><input type="checkbox" id="perg-obr" ${p.obrigatoria ? 'checked' : ''} style="width: 18px !important; height: 18px; accent-color: #1E3A5F">Resposta obrigatória</label>
        ${editar ? `<label style="display: flex; align-items: center; gap: 8px; font-size: 14px"><input type="checkbox" id="perg-ativa" ${p.ativa === false ? '' : 'checked'} style="width: 18px !important; height: 18px; accent-color: #1E3A5F">Ativa (aparece na pesquisa)</label>` : ''}
      </div>`,
    rodape: `${editar ? `<button type="button" id="excluir" style="margin-right: auto; border: 0; background: transparent; color: #9A3A1E; padding: 11px 4px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Excluir pergunta</button>` : ''}<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">${editar ? 'Salvar alterações' : 'Criar pergunta'}</button>`,
  }, '620px');
  const desenharOps = () => {
    $('#ops', j.el).innerHTML = opcoes.map((o, i) => `<div style="display: flex; gap: 8px; align-items: center"><input data-op="${i}" aria-label="Opção ${i + 1}" value="${h(o)}" placeholder="Opção ${i + 1}" style="flex: 1 1 auto; min-width: 0; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F"><button type="button" data-rmop="${i}" aria-label="Remover opção ${i + 1}" style="width: 36px; height: 36px; flex: 0 0 auto; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center">${X14}</button></div>`).join('');
    $$('[data-op]', j.el).forEach((el) => el.oninput = () => { opcoes[el.dataset.op] = el.value; });
    $$('[data-rmop]', j.el).forEach((b) => b.onclick = () => { opcoes.splice(Number(b.dataset.rmop), 1); desenharOps(); });
  };
  const desenhar = () => {
    $('#tipos', j.el).innerHTML = TIPO_PERG.map(([v, n]) => `<button type="button" data-t="${v}" aria-pressed="${tipo === v}" style="${escolha(tipo === v)} flex: 1 1 160px; text-align: left; border-radius: 10px; padding: 11px 14px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">${n}</button>`).join('');
    $$('[data-t]', j.el).forEach((b) => b.onclick = () => { tipo = b.dataset.t; desenhar(); });
    $('[data-v="opcoes"]', j.el).hidden = !['multipla', 'unica'].includes(tipo);
    $('[data-v="foto"]', j.el).hidden = tipo !== 'foto';
  };
  desenhar();
  desenharOps();
  $('#addop', j.el).onclick = () => { opcoes.push(''); desenharOps(); $$('[data-op]', j.el).at(-1)?.focus(); };
  $('#excluir', j.el)?.addEventListener('click', async () => {
    if (!(await confirmar('Excluir pergunta?', 'As respostas antigas continuam guardadas.', 'Excluir', true))) return;
    try { await api(`/config/perguntas/${p.id}`, { metodo: 'DELETE' }); j.fechar(); pesquisa(); } catch (e) { avisar(e.message, true); }
  });
  $('#salvar', j.el).onclick = async () => {
    const corpo = { texto: $('#perg-texto', j.el).value, tipo, opcoes: opcoes.map((o) => o.trim()).filter(Boolean), obrigatoria: $('#perg-obr', j.el).checked, ativa: editar ? $('#perg-ativa', j.el).checked : true };
    try { await api(editar ? `/config/perguntas/${p.id}` : '/config/perguntas', { metodo: editar ? 'PUT' : 'POST', corpo }); j.fechar(); avisar('Pergunta salva'); pesquisa(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Embalagem ----------
async function embalagem() {
  const lista = await api('/config/embalagem');
  conteudo.innerHTML = `
    <section style="${SECAO}; gap: 16px; max-width: 720px">
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between"><h2 style="${H2}">Checklist de embalagem</h2><button type="button" id="novo" style="${BTN_NOVO}">Novo item</button></div>
      <span style="${DESC}">O mesmo para todas as boxes. O checklist da atividade fica no cadastro de cada box. Arraste para mudar a ordem.</span>
      <ul id="emb" style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px">
        ${lista.map((i) => `<li data-id="${i.id}" style="display: flex; gap: 12px; align-items: center; border: 1px solid #ECE6D8; border-radius: 10px; padding: 12px 14px; background: #FFFFFF">${ALCA}<span style="flex: 1 1 auto">${h(i.item)}</span>
          <button type="button" data-del="${i.id}" aria-label="Excluir ${h(i.item)}" title="Excluir" style="width: 32px; height: 32px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center">${X14}</button></li>`).join('')}
      </ul>
      ${lista.length ? '' : `<span style="${NOTA}">Nenhum item ainda.</span>`}
      <span style="${NOTA}">Itens automáticos, quando houver: Caderno Faz e Conta (com a cor), foto da pesquisa impressa, brinde da promoção.</span>
    </section>`;
  arrastavel($('#emb'), async (ids) => { try { await api('/config/embalagem-ordem', { metodo: 'PUT', corpo: { ids } }); avisar('Ordem salva'); } catch (e) { avisar(e.message, true); } });
  $$('[data-del]').forEach((b) => b.onclick = async () => { await api(`/config/embalagem/${b.dataset.del}`, { metodo: 'DELETE' }); embalagem(); });
  $('#novo').onclick = () => {
    const j = janela({
      titulo: 'Novo item',
      conteudo: fld('emb-item', 'Item', 'placeholder="Ex: Adesivo"', 'Aparece no checklist de todos os envios'),
      rodape: `<button type="button" data-fechar style="${BTN_SEC}">Cancelar</button><button type="button" id="salvar" style="${BTN_PRI}">Adicionar</button>`,
    }, '480px');
    const salvar = async () => { try { await api('/config/embalagem', { metodo: 'POST', corpo: { item: $('#emb-item', j.el).value } }); j.fechar(); embalagem(); } catch (err) { avisar(err.message, true); } };
    $('#salvar', j.el).onclick = salvar;
    $('#emb-item', j.el).onkeydown = (e) => { if (e.key === 'Enter') salvar(); };
  };
}

// ---------- E-mails enviados ----------
const filtroEnv = { pagina: 1, status: '', chave: '', busca: '' };
async function enviados() {
  const r = await api(`/config/emails/enviados?pagina=${filtroEnv.pagina}&status=${filtroEnv.status}&chave=${encodeURIComponent(filtroEnv.chave)}&busca=${encodeURIComponent(filtroEnv.busca)}`);
  const quando = (v) => new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const SEL = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 9px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F; background: #FFFFFF';
  $('#conteudo').innerHTML = `
    <section style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 20px; display: flex; flex-direction: column; gap: 14px">
      <div style="display: flex; flex-direction: column; gap: 4px"><h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 22px">E-mails enviados</h2>
        <span style="font-size: 13px; color: #6B7A90">E-mails automáticos para as famílias, do mais recente para o mais antigo. Códigos de acesso e e-mails de teste não entram.${r.erros_30d ? ` <b style="color: #9A3A1E">${r.erros_30d} com erro nos últimos 30 dias.</b>` : ''}</span></div>
      <div style="display: flex; flex-wrap: wrap; gap: 10px">
        <input id="ee-busca" placeholder="Nome, e-mail ou assunto" value="${h(filtroEnv.busca)}" style="${SEL}; flex: 1 1 220px">
        <select id="ee-chave" style="${SEL}"><option value="">Todos os e-mails</option>${r.tipos.map((t) => `<option value="${t.chave}"${filtroEnv.chave === t.chave ? ' selected' : ''}>${h(t.nome)}</option>`).join('')}</select>
        <select id="ee-status" style="${SEL}"><option value="">Enviados e com erro</option><option value="enviado"${filtroEnv.status === 'enviado' ? ' selected' : ''}>Só enviados</option><option value="erro"${filtroEnv.status === 'erro' ? ' selected' : ''}>Só com erro</option></select>
      </div>
      <div style="overflow-x: auto"><table style="width: 100%; min-width: 860px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">
          <th style="padding: 10px 8px; font-weight: 600">Quando</th><th style="padding: 10px 8px; font-weight: 600">E-mail</th><th style="padding: 10px 8px; font-weight: 600">Para</th><th style="padding: 10px 8px; font-weight: 600">Família</th><th style="padding: 10px 8px; font-weight: 600">Situação</th></tr></thead>
        <tbody>${r.itens.map((x) => `<tr style="border-top: 1px solid #F0EBDF; vertical-align: top">
          <td style="padding: 11px 8px; white-space: nowrap">${quando(x.criado_em)}</td>
          <td style="padding: 11px 8px"><span style="font-weight: 600">${h(x.email)}</span>${x.assunto ? `<div style="font-size: 12.5px; color: #6B7A90; margin-top: 2px">${h(x.assunto)}</div>` : ''}</td>
          <td style="padding: 11px 8px">${h(x.para)}</td>
          <td style="padding: 11px 8px">${x.assinatura_id ? `<a href="/painel/assinatura?id=${x.assinatura_id}">${h(x.nome || x.assinatura)}</a> <span style="color: #6B7A90">· ${h(x.assinatura)}${x.envio ? ` · ${h(x.envio)}` : ''}</span>` : x.lead_id ? `${h(x.nome || '—')} <span style="color: #6B7A90">· lead</span>` : '—'}</td>
          <td style="padding: 11px 8px">${x.status === 'enviado' ? '<span style="padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px; background: #E3F2EA; color: #24704B">Enviado</span>' : `<span style="padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px; background: #FDE3D9; color: #9A3A1E">Erro</span>${x.erro ? `<div style="font-size: 12px; color: #9A3A1E; margin-top: 4px; max-width: 260px">${h(x.erro)}</div>` : ''}`}</td></tr>`).join('')
          || '<tr style="border-top: 1px solid #F0EBDF"><td colspan="5" style="padding: 24px; text-align: center; color: #6B7A90">Nenhum e-mail por aqui.</td></tr>'}</tbody>
      </table></div>
      <nav id="ee-pg" style="border-top: 1px solid #F0EBDF; padding-top: 12px"></nav>
    </section>`;
  paginacao($('#ee-pg'), { pagina: filtroEnv.pagina, total: r.total, porPagina: 20, ir: (n) => { filtroEnv.pagina = n; enviados(); } });
  const recarregar = () => { filtroEnv.pagina = 1; enviados().catch((e) => avisar(e.message, true)); };
  if (filtroEnv.foco) { const b = $('#ee-busca'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); filtroEnv.foco = false; }
  let t; $('#ee-busca').oninput = (ev) => { clearTimeout(t); t = setTimeout(() => { filtroEnv.busca = ev.target.value.trim(); filtroEnv.foco = true; recarregar(); }, 350); };
  $('#ee-chave').onchange = (ev) => { filtroEnv.chave = ev.target.value; recarregar(); };
  $('#ee-status').onchange = (ev) => { filtroEnv.status = ev.target.value; recarregar(); };
}

// ---------- E-mails ----------
const CAMPOS_EMAIL = {
  cadastro_recebido: ['{nome}', '{resumo_cadastro}', '{link_pagamento}'],
  pagamento_confirmado: ['{nome}', '{link_painel}'],
  pedido_despachado: ['{nome}', '{rastreio}', '{link_rastreio}'],
  entregue: ['{nome}', '{prazo_pesquisa}', '{link_pesquisa}'],
  lembrete_pesquisa: ['{nome}', '{prazo_pesquisa}', '{link_pesquisa}'],
  codigo_acesso: ['{codigo}'],
  assinatura_cancelada: ['{nome}', '{assinatura}', '{link_contato}'],
};
let emailSel = null;
async function emails() {
  const lista = await api('/config/emails');
  if (!emailSel || !lista.some((e) => e.chave === emailSel)) emailSel = lista[0]?.chave;
  const e = lista.find((x) => x.chave === emailSel);
  const sistema = ['codigo_acesso', 'codigo_admin'].includes(e.chave);
  const ponto = (ativo) => `<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; color: ${ativo ? '#24704B' : '#6B7A90'}"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: ${ativo ? '#3E9B6B' : '#B8C0CC'}; display: inline-block"></span>${ativo ? 'Ativo' : 'Inativo'}</span>`;
  const campos = CAMPOS_EMAIL[e.chave] || [...new Set(`${e.assunto} ${e.corpo}`.match(/\{[a-z_]+\}/g) || [])];
  conteudo.innerHTML = `
    <section style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
      <div role="tablist" aria-label="E-mails" style="flex: 1 1 300px; min-width: 0; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 2px">
        ${lista.map((x) => `<button type="button" role="tab" aria-selected="${x.chave === emailSel}" data-em="${x.chave}" style="text-align: left; border: 0; background: ${x.chave === emailSel ? '#EAF5FC' : 'transparent'}; color: #1E3A5F; padding: 12px 14px; border-radius: 10px; font-family: inherit; font-size: 14px;${x.chave === emailSel ? ' font-weight: 600;' : ''} cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 10px"><span>${h(x.nome)}</span>${['codigo_acesso', 'codigo_admin'].includes(x.chave) ? '<span style="font-size: 12px; font-weight: 600; color: #6B7A90">Sistema</span>' : ponto(x.ativo)}</button>`).join('')}
      </div>
      <div style="flex: 2 1 460px; min-width: 0; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 24px; display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between">
          <h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 20px">${h(e.nome)}</h2>
          ${sistema ? '<span style="font-size: 13px; color: #6B7A90">Sempre ativo</span>' : `<label style="display: flex; align-items: center; gap: 6px; font-size: 13px"><input type="checkbox" id="em-ativo" ${e.ativo ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #1E3A5F">Ativo</label>`}
        </div>
        <span style="${NOTA}">${h(e.quando)}</span>
        <label for="assunto" style="${LBL}">Assunto</label>
        <input id="assunto" value="${h(e.assunto)}" style="${CAMPO}">
        <label for="corpo" style="${LBL}">Texto</label>
        <textarea id="corpo" rows="8" style="${CAMPO}; resize: vertical">${h(e.corpo)}</textarea>
        <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center">
          <span style="${NOTA}">Campos automáticos:</span>
          ${campos.map((c) => `<button type="button" data-campo="${c}" title="Inserir no texto" style="font-family: ui-monospace, monospace; font-size: 12px; background: #FAF7EF; border: 1px solid #ECE6D8; padding: 3px 8px; border-radius: 6px; color: #1E3A5F; cursor: pointer">${c}</button>`).join('')}
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <button type="button" id="salvar" style="${BTN_SALVAR}">Salvar e-mail</button>
          <span style="flex: 1 1 auto"></span>
          <input id="teste-para" type="email" placeholder="Seu e-mail para o teste" aria-label="E-mail para receber o teste" style="${CAMPO}; padding: 10px 12px; font-size: 14px; flex: 0 1 240px; min-width: 0">
          <button type="button" id="teste" style="${BTN_SEC}">Enviar teste</button>
        </div>
        <span style="${NOTA}">O teste usa dados de exemplo (nome Mariana, rastreio fictício) e o texto salvo. Salve antes de testar.</span>
      </div>
    </section>
    <section style="${SECAO}; gap: 14px; margin-top: 16px; max-width: 560px">
      <h2 style="${H2}">WhatsApp de atendimento</h2>
      <span style="${DESC}">Aparece no painel do assinante, no botão "Falar no WhatsApp". Sem número, o botão não aparece.</span>
      <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
        <input id="at-whats" inputmode="tel" placeholder="(11) 99999-9999" aria-label="WhatsApp de atendimento" style="${CAMPO}; flex: 1 1 220px; min-width: 0">
        <button type="button" id="at-salvar" style="${BTN_SALVAR}">Salvar</button>
      </div>
    </section>`;
  api('/config/atendimento').then((a) => { $('#at-whats').value = a.whatsapp ? a.whatsapp.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3') : ''; }).catch(() => {});
  $('#at-salvar').onclick = async () => {
    try { await api('/config/atendimento', { metodo: 'PUT', corpo: { whatsapp: $('#at-whats').value } }); avisar('WhatsApp salvo'); } catch (err) { avisar(err.message, true); }
  };
  $$('[data-em]').forEach((b) => b.onclick = () => { emailSel = b.dataset.em; emails(); });
  $$('[data-campo]').forEach((b) => b.onclick = () => {
    const t = $('#corpo');
    const ini = t.selectionStart ?? t.value.length;
    t.value = t.value.slice(0, ini) + b.dataset.campo + t.value.slice(t.selectionEnd ?? ini);
    t.focus();
    t.selectionStart = t.selectionEnd = ini + b.dataset.campo.length;
  });
  try { $('#teste-para').value = localStorage.getItem('teste-email') || ''; } catch { /* sem armazenamento */ }
  $('#teste').onclick = async () => {
    const para = $('#teste-para').value.trim();
    try { localStorage.setItem('teste-email', para); } catch { /* sem armazenamento */ }
    const b = $('#teste'); b.disabled = true; b.textContent = 'Enviando…';
    try { await api(`/config/emails/${e.chave}/teste`, { metodo: 'POST', corpo: { para } }); avisar(`Teste enviado para ${para}`); } catch (err) { avisar(err.message, true); }
    b.disabled = false; b.textContent = 'Enviar teste';
  };
  $('#salvar').onclick = async () => {
    const corpo = { assunto: $('#assunto').value, corpo: $('#corpo').value, ativo: sistema ? true : $('#em-ativo').checked };
    try { await api(`/config/emails/${e.chave}`, { metodo: 'PUT', corpo }); avisar('E-mail salvo'); emails(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Remetente ----------
async function remetente() {
  const { remetente: r, envio } = await api('/config/remetente');
  const v = (k) => `value="${h(r[k] || '')}"`;
  conteudo.innerHTML = `
    <div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">
    <div style="flex: 1 1 560px; max-width: 900px; min-width: 0; display: flex; flex-direction: column; gap: 20px">
    <section style="${SECAO}; gap: 16px">
      <h2 style="${H2}">Remetente</h2>
      <span style="${DESC}">Sai na etiqueta da logística própria e vai para o Melhor Envio ao gerar a etiqueta deles.</span>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        ${fld('r-nome', 'Nome', v('nome'), '', '1 1 260px')}
        ${fld('r-doc', 'CPF ou CNPJ', `${v('documento')} inputmode="numeric"`, 'Só números. Fica guardado aqui no sistema.', '1 1 200px')}
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        ${fld('r-tel', 'Telefone', v('telefone'), '', '1 1 200px')}
        ${fld('r-email', 'E-mail', `${v('email')} type="email"`, '', '1 1 260px')}
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        ${fld('r-cep', 'CEP', `${v('cep')} inputmode="numeric"`, '', '0 1 160px')}
        ${fld('r-rua', 'Rua', v('rua'), '', '1 1 260px')}
        ${fld('r-num', 'Número', v('numero'), '', '0 1 120px')}
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        ${fld('r-comp', 'Complemento', v('complemento'), '', '1 1 180px')}
        ${fld('r-bairro', 'Bairro', v('bairro'), '', '1 1 200px')}
        ${fld('r-cidade', 'Cidade', v('cidade'), '', '1 1 200px')}
        ${fld('r-uf', 'UF', `${v('uf')} maxlength="2"`, '', '0 1 80px')}
      </div>
    </section>
    <section style="${SECAO}; gap: 16px">
      <h2 style="${H2}">Declaração de conteúdo</h2>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        ${fld('e-item', 'Nome do item', `value="${h(envio.item)}"`, 'Como o conteúdo aparece na declaração.', '1 1 260px')}
        ${fld('e-seguro', 'Valor do seguro (R$)', `value="${h(decimalBR(envio.seguro))}" inputmode="decimal"`, 'Valor declarado e segurado em cada envio.', '0 1 200px')}
      </div>
      <button type="button" id="salvar" style="align-self: flex-start; ${BTN_SALVAR}">Salvar</button>
    </section>
    </div>
    <section style="${SECAO}; gap: 16px; flex: 1 1 360px; min-width: 0">
      <h2 style="${H2}">Pontos de postagem</h2>
      <span style="${DESC}">Onde levar a caixa de cada transportadora. Aparece no (i) ao lado de "Envio" no lote, para consultar na hora de escolher o frete.</span>
      <div id="pontos" style="display: flex; flex-direction: column; gap: 12px"><span style="${NOTA}">Carregando transportadoras…</span></div>
      <button type="button" id="salvar-pontos" style="align-self: flex-start; ${BTN_SALVAR}">Salvar pontos</button>
    </section>
    </div>`;
  api('/config/pontos-postagem').then((r) => {
    $('#pontos').innerHTML = (r.aviso ? `<span style="${NOTA}">Não foi possível listar as transportadoras do Melhor Envio: ${h(r.aviso)}</span>` : '')
      + (r.transportadoras.map((t, i) => `<div style="display: flex; flex-direction: column; gap: 6px"><label for="pt-${i}" style="${LBL}">${h(t.nome)}</label>
        <input id="pt-${i}" data-transp="${h(t.nome)}" value="${h(t.ponto)}" placeholder="Ex: Agência da Av. X, nº 100 · seg a sex até 17h" style="${CAMPO}; min-width: 0"></div>`).join('') || `<span style="${NOTA}">Nenhuma transportadora encontrada.</span>`);
  }).catch((e) => { $('#pontos').innerHTML = `<span style="${NOTA}">${h(e.message)}</span>`; });
  $('#salvar-pontos').onclick = async () => {
    const transportadoras = $$('[data-transp]').map((x) => ({ nome: x.dataset.transp, ponto: x.value }));
    try { await api('/config/pontos-postagem', { metodo: 'PUT', corpo: { transportadoras } }); avisar('Pontos de postagem salvos'); } catch (err) { avisar(err.message, true); }
  };
  $('#salvar').onclick = async () => {
    const g = (id) => $(`#${id}`).value;
    const corpo = {
      remetente: { nome: g('r-nome'), documento: g('r-doc'), telefone: g('r-tel'), email: g('r-email'), cep: g('r-cep'), rua: g('r-rua'), numero: g('r-num'), complemento: g('r-comp'), bairro: g('r-bairro'), cidade: g('r-cidade'), uf: g('r-uf') },
      envio: { item: g('e-item'), seguro: g('e-seguro') },
    };
    try { await api('/config/remetente', { metodo: 'PUT', corpo }); avisar('Remetente salvo'); remetente(); } catch (err) { avisar(err.message, true); }
  };
}

render();

// ---------- Cobrança: Teste ou Produção ----------
const NOMES_VARS = {
  ASAAS_API_KEY: 'Chave do Asaas (produção)', ASAAS_WEBHOOK_TOKEN: 'Token do webhook do Asaas (produção)',
  ASAAS_SANDBOX_API_KEY: 'Chave do Asaas (teste)', ASAAS_SANDBOX_WEBHOOK_TOKEN: 'Token do webhook do Asaas (teste)',
  MP_ACCESS_TOKEN: 'Mercado Pago: access token (produção)', MP_TEST_ACESS_TOKEN: 'Mercado Pago: access token (teste)', MP_TEST_PUBLIC_KEY: 'Mercado Pago: public key (teste)',
  SITE_URL: 'Endereço do site (SITE_URL)', RESEND_API_KEY: 'E-mails (Resend)', MELHOR_ENVIO_TOKEN: 'Melhor Envio',
};
async function cobranca() {
  const c = await api('/config/cobranca');
  const ok = (v) => (v ? '<span style="color: #24704B; font-weight: 600">✓ configurada</span>' : '<span style="color: #9A3A1E; font-weight: 600">✕ faltando</span>');
  const opcao = (nome, id, atual, titulo, desc) => `<label style="flex: 1 1 220px; display: flex; gap: 12px; align-items: flex-start; border: ${atual === id ? '2px solid #1E3A5F' : '1.5px solid #DCD3BF'}; border-radius: 12px; padding: 14px 16px; cursor: pointer; background: ${atual === id ? '#F4F7FB' : '#FFFFFF'}">
      <input type="radio" name="${nome}" value="${id}" ${atual === id ? 'checked' : ''} style="margin: 3px 0 0; width: 18px; height: 18px; accent-color: #1E3A5F">
      <span style="display: flex; flex-direction: column; gap: 4px"><b style="font-size: 15px">${titulo}</b><span style="${NOTA}">${desc}</span></span></label>`;
  const ap = c.ativas_provedor || {};
  conteudo.innerHTML = `
    <section style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
      <div style="flex: 2 1 460px; min-width: 0; display: flex; flex-direction: column; gap: 16px">
        <div style="${SECAO}; gap: 16px">
          <h2 style="${H2}">Onde o carrinho cobra</h2>
          <span style="${DESC}">Vale para assinaturas novas, links de pagamento e de reativação gerados daqui pra frente. Cada assinatura que já existe continua no provedor e no ambiente em que foi criada.</span>
          <span style="${LBL}">Provedor</span>
          <div style="display: flex; flex-wrap: wrap; gap: 12px">
            ${opcao('prov', 'asaas', c.provedor, 'Asaas', 'Página segura do Asaas.')}
            ${opcao('prov', 'mercadopago', c.provedor, 'Mercado Pago', 'Página segura do Mercado Pago.')}
          </div>
          <span style="${LBL}">Ambiente</span>
          <div style="display: flex; flex-wrap: wrap; gap: 12px">
            ${opcao('amb', 'sandbox', c.ambiente, 'Teste', 'Nenhuma cobrança é de verdade.')}
            ${opcao('amb', 'producao', c.ambiente, 'Produção', 'Cobra de verdade.')}
          </div>
          <div id="bloco-mp" style="display: flex; flex-direction: column; gap: 6px" ${c.provedor === 'mercadopago' ? '' : 'hidden'}>
            <label for="mp-email" style="${LBL}">E-mail do comprador de teste (Mercado Pago)</label>
            <span style="${NOTA}">No teste, o Mercado Pago só aceita pagamento de um usuário de teste. Crie um comprador de teste no painel de desenvolvedor do MP e coloque o e-mail dele aqui. Na hora de pagar, entre na página do MP com esse usuário.</span>
            <input id="mp-email" type="email" value="${h(c.mp_email_teste || '')}" placeholder="test_user_123@testuser.com" style="${CAMPO}">
          </div>
          <div><button type="button" id="cb-salvar" style="${BTN_SALVAR}">Salvar</button></div>
        </div>
      </div>
      <div style="flex: 1 1 300px; min-width: 0; ${SECAO}; gap: 12px">
        <h2 style="${H2}">Variáveis no Railway</h2>
        <span style="${DESC}">Só mostra se existem. Os valores nunca aparecem aqui.</span>
        <dl style="margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px">
          ${Object.entries(c.variaveis).map(([k, v]) => `<div style="display: flex; justify-content: space-between; gap: 12px; border-top: 1px solid #F0EBDF; padding-top: 8px"><dt>${h(NOMES_VARS[k] || k)}</dt><dd style="margin: 0; white-space: nowrap">${ok(v)}</dd></div>`).join('')}
        </dl>
        <span style="${NOTA}">Assinaturas ativas: ${c.ativas.producao} em produção · ${c.ativas.sandbox} em teste${ap.mercadopago ? ` · ${ap.mercadopago} no Mercado Pago` : ''}.</span>
      </div>
    </section>`;
  const pintar = (nome) => $$(`[name=${nome}]`).forEach((x) => {
    const l = x.closest('label'); l.style.border = x.checked ? '2px solid #1E3A5F' : '1.5px solid #DCD3BF'; l.style.background = x.checked ? '#F4F7FB' : '#FFFFFF';
  });
  $$('[name=amb]').forEach((r) => r.onchange = () => pintar('amb'));
  $$('[name=prov]').forEach((r) => r.onchange = () => { pintar('prov'); $('#bloco-mp').hidden = document.querySelector('[name=prov]:checked').value !== 'mercadopago'; });
  $('#cb-salvar').onclick = async () => {
    const amb = document.querySelector('[name=amb]:checked')?.value;
    const prov = document.querySelector('[name=prov]:checked')?.value;
    const email = $('#mp-email').value.trim();
    const mudou = amb !== c.ambiente || prov !== c.provedor;
    if (!mudou && email === (c.mp_email_teste || '')) return avisar('Nada mudou');
    if (mudou) {
      const nomeProv = prov === 'mercadopago' ? 'Mercado Pago' : 'Asaas';
      const ir = amb === 'producao'
        ? await confirmar(`Cobrar de verdade pelo ${nomeProv}?`, `A partir de agora, o carrinho e os links novos cobram de verdade pelo ${nomeProv}. As assinaturas que já existem continuam onde estão.`, 'Confirmar', true)
        : await confirmar(`Carrinho em Teste pelo ${nomeProv}?`, `O carrinho e os links novos passam a usar o ${nomeProv} em modo de teste (sem cobrança de verdade). As assinaturas que já existem continuam cobrando normalmente onde estão.`, 'Confirmar');
      if (!ir) return;
    }
    try {
      await api('/config/cobranca', { metodo: 'PUT', corpo: { ambiente: amb, provedor: prov, mp_email_teste: email } });
      avisar('Cobrança salva');
      location.reload();
    } catch (err) { avisar(err.message, true); }
  };
}
