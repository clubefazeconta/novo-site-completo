// Peças comuns do painel interno: chamada à API, topo com menu, janelas, avisos, paginação e formatação.

export const MENU = [
  ['hoje', 'Hoje', '/painel/hoje'],
  ['leads', 'Leads', '/painel/leads'],
  ['assinantes', 'Assinantes', '/painel/assinantes'],
  ['cobrancas', 'Cobranças', '/painel/cobrancas'],
  ['fila', 'Fila de produção', '/painel/fila'],
  ['envios', 'Envios', '/painel/envios'],
  ['boxes', 'Boxes', '/painel/boxes'],
  ['parceiros', 'Parceiros', '/painel/parceiros'],
  ['relatorios', 'Relatórios', '/painel/relatorios'],
  ['config', 'Configurações', '/painel/config'],
];

export async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetch(`/api/admin${caminho}`, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin',
  });
  if (r.status === 401 && !caminho.startsWith('/login') && location.pathname !== '/painel/') {
    location.href = '/painel/?voltar=' + encodeURIComponent(location.pathname + location.search);
    throw new Error('Sessão expirada');
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado.');
  return dados;
}

// Escapa texto para HTML.
export function h(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

export function dinheiro(v) {
  if (v === null || v === undefined || v === '') return '—';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
export function dataBR(v, comAno = false) {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const [a, m, d] = s.split('-');
  return comAno ? `${d}/${m}/${a}` : `${d}/${m}`;
}
export function dataHoraBR(v) {
  if (!v) return '—';
  const d = new Date(v);
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}
export function hojeISO() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}
export function idade(nasc) {
  if (!nasc) return null;
  const n = new Date(String(nasc).slice(0, 10) + 'T12:00:00');
  const r = new Date();
  let a = r.getFullYear() - n.getFullYear();
  if (r.getMonth() < n.getMonth() || (r.getMonth() === n.getMonth() && r.getDate() < n.getDate())) a--;
  return a;
}
export function cpfFormatado(c) {
  const d = String(c || '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
}

export const ICONE = {
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  busca: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  pessoa: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
};

export function pessoa(genero) {
  return `<span class="pessoa ${h(genero || 'nao_informado')}" aria-hidden="true">${ICONE.pessoa}</span>`;
}

// Monta o topo com o menu e devolve o <main>.
export function montarPagina(ativo, titulo) {
  document.title = `${titulo} · Painel Faz e Conta`;
  const topo = document.createElement('div');
  topo.className = 'topo';
  topo.innerHTML = `<header class="topo-in">
      <a class="marca" href="/painel/hoje" style="display: flex; align-items: center"><span>Faz <span>&amp;</span> Conta</span><img src="/images/logo.png" alt="Faz&amp;Conta" hidden onload="this.hidden=false;this.previousElementSibling.hidden=true" style="height: 30px; width: auto; display: block"></a>
      <nav class="menu" aria-label="Menu principal">
        ${MENU.map(([id, nome, url]) => `<a href="${url}"${id === ativo ? ' aria-current="page"' : ''}>${nome}</a>`).join('')}
        <a href="#" class="sair" id="sair">Sair</a>
      </nav></header>`;
  document.body.prepend(topo);
  api('/me').then((m) => {
    if (!m.asaas_teste) return;
    topo.insertAdjacentHTML('afterend', '<div style="background: #FBEFC9; color: #6B4E00; text-align: center; font-size: 13px; padding: 7px 16px">Modo teste: o carrinho não cobra de verdade (Configurações › Cobrança).</div>');
  }).catch(() => {});
  $('#sair').addEventListener('click', async (e) => {
    e.preventDefault();
    await api('/logout', { metodo: 'POST' });
    location.href = '/painel/';
  });
  let main = $('main');
  if (!main) { main = document.createElement('main'); document.body.appendChild(main); }
  main.className = 'pagina';
  return main;
}

let toastTimer;
export function avisar(msg, erro = false) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.toggle('erro', erro);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

// Janela: devolve { el, fechar }. conteudo é HTML do corpo.
export function abrirJanela({ titulo, subtitulo = '', conteudo, rodape = '', largo = false }) {
  const fundo = document.createElement('div');
  fundo.className = 'fundo-modal';
  const id = 'j' + Math.random().toString(36).slice(2, 8);
  fundo.innerHTML = `<div class="modal${largo ? ' largo' : ''}" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <div class="modal-topo"><div><h2 id="${id}">${h(titulo)}</h2>${subtitulo ? `<div class="mini" style="margin-top:4px">${subtitulo}</div>` : ''}</div>
        <button type="button" class="fechar" aria-label="Fechar">${ICONE.x}</button></div>
      <div class="modal-corpo grupo">${conteudo}</div>
      ${rodape ? `<div class="modal-rodape">${rodape}</div>` : ''}
    </div>`;
  const anterior = document.activeElement;
  const fechar = () => { fundo.remove(); document.removeEventListener('keydown', esc); anterior?.focus?.(); };
  const esc = (e) => { if (e.key === 'Escape') fechar(); };
  document.addEventListener('keydown', esc);
  fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); });
  $('.fechar', fundo).addEventListener('click', fechar);
  $$('[data-fechar]', fundo).forEach((b) => b.addEventListener('click', fechar));
  document.body.appendChild(fundo);
  setTimeout(() => ($('input, select, textarea', fundo) || $('.fechar', fundo)).focus(), 20);
  return { el: fundo, fechar };
}

export async function confirmar(titulo, texto, rotulo = 'Confirmar', perigo = false) {
  return new Promise((resolve) => {
    const j = abrirJanela({
      titulo, conteudo: `<p style="margin:0;font-size:14px;line-height:1.55">${texto}</p>`,
      rodape: `<button type="button" class="btn leve" data-nao>Voltar</button><button type="button" class="btn ${perigo ? 'perigo' : ''}" data-sim>${h(rotulo)}</button>`,
    });
    $('[data-nao]', j.el).onclick = () => { j.fechar(); resolve(false); };
    $('[data-sim]', j.el).onclick = () => { j.fechar(); resolve(true); };
  });
}

// Paginação: "Mostrando 1–10 de N" e botões.
export function paginacao(el, { pagina, total, porPagina = 10, sufixo = 'mais recentes primeiro', ir }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const de = total ? (pagina - 1) * porPagina + 1 : 0;
  const ate = Math.min(total, pagina * porPagina);
  const nums = [];
  for (let p = Math.max(1, pagina - 2); p <= Math.min(paginas, pagina + 2); p++) nums.push(p);
  el.className = 'paginas';
  el.setAttribute('aria-label', 'Páginas');
  el.innerHTML = `<span class="mini">Mostrando ${de}–${ate} de ${total}${sufixo ? ' · ' + sufixo : ''}</span>
    <div class="bts"><button type="button" data-p="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''} aria-label="Página anterior">‹</button>
    ${nums.map((p) => `<button type="button" data-p="${p}" ${p === pagina ? 'aria-current="page"' : ''}>${p}</button>`).join('')}
    <button type="button" data-p="${pagina + 1}" ${pagina >= paginas ? 'disabled' : ''} aria-label="Próxima página">›</button></div>`;
  $$('button[data-p]', el).forEach((b) => b.addEventListener('click', () => { if (!b.disabled) ir(Number(b.dataset.p)); }));
}

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function lerArquivo(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export async function enviarImagem(file) {
  if (!file) return null;
  const base64 = await lerArquivo(file);
  return api('/arquivos', { metodo: 'POST', corpo: { nome: file.name, tipo_mime: file.type, base64 } });
}

// Lê os campos [name] de um formulário em um objeto.
export function lerForm(raiz) {
  const o = {};
  $$('[name]', raiz).forEach((el) => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  });
  return o;
}

export async function copiar(texto, msg = 'Copiado') {
  try { await navigator.clipboard.writeText(texto); avisar(msg); } catch { avisar('Não consegui copiar. Selecione e copie.', true); }
}

export function params() {
  return Object.fromEntries(new URLSearchParams(location.search));
}

export const GENERO = { feminino: 'Feminino', masculino: 'Masculino', nao_informado: 'Prefiro não responder' };

export function opcoesGenero(atual) {
  return Object.entries(GENERO).map(([v, n]) => `<option value="${v}"${v === atual ? ' selected' : ''}>${n}</option>`).join('');
}

// Link para a família pagar a mensalidade pendente (Problemas de pagamento / ficha da assinatura).
export async function linkPendente(assinaturaId, nome = '') {
  let r;
  try { r = await api(`/assinaturas/${assinaturaId}/link-pendente`, { metodo: 'POST' }); } catch (e) { avisar(e.message, true); return; }
  const j = abrirJanela({
    titulo: 'Link da mensalidade pendente',
    subtitulo: nome,
    conteudo: `<div style="display: flex; flex-direction: column; gap: 10px">
      <span style="font-size: 14px; line-height: 1.5">${r.tipo === 'mercadopago'
        ? 'A família paga com outro cartão numa assinatura nova do Mercado Pago, com o mesmo valor. Quando pagar, a assinatura volta para Ativa e a assinatura antiga do Mercado Pago é cancelada. O link vale 7 dias.'
        : 'A família paga no cartão de crédito, na mesma página de pagamento do Asaas do carrinho (sem débito, Pix ou boleto). Vira uma assinatura nova no Asaas, com o mesmo valor; quando pagar, a antiga e as cobranças em aberto dela são encerradas e a box segue normalmente. A cobrança passa a ser no dia do pagamento. O link vale 7 dias.'}</span>
      <div style="display: flex; gap: 8px"><input aria-label="Link de pagamento" readonly value="${h(r.url)}" style="flex: 1 1 auto; min-width: 0; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: ui-monospace, monospace; font-size: 13px; color: #1E3A5F; background: #FAF7EF"><button type="button" id="lp-cl" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 10px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar</button></div>
      <button type="button" id="lp-cw" style="align-self: flex-start; border: 0; background: #1E3A5F; color: #FDF9EF; padding: 10px 16px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Copiar mensagem para o WhatsApp</button>
    </div>`,
  });
  j.el.querySelector('.modal')?.style.setProperty('max-width', '520px');
  $('#lp-cl', j.el).onclick = () => copiar(r.url, 'Link copiado');
  $('#lp-cw', j.el).onclick = () => copiar(r.mensagem, 'Mensagem copiada');
}

// Link de cupom com o endereço oficial do site (SITE_URL), mesmo se o painel estiver aberto por outro endereço.
let _siteUrl = null;
export async function linkCupom(codigo) {
  if (!_siteUrl) {
    try { _siteUrl = (await fetch('/api/carrinho/config').then((r) => r.json())).site_url; } catch { /* usa o endereço atual */ }
    _siteUrl = String(_siteUrl || location.origin).replace(/\/$/, '');
  }
  return `${_siteUrl}/?cupom=${encodeURIComponent(codigo)}`;
}
