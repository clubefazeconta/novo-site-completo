// Carrinho público da Faz e Conta: 4 etapas uma embaixo da outra.
// 1 E-mail (já vira lead) · 2 Minha box (cor do caderno + família) · 3 Meus dados · 4 Pagamento e entrega.
// O cartão é digitado só na página segura de pagamento; nada de cartão passa por aqui.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reais = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const soDigitos = (v) => String(v || '').replace(/\D/g, '');

const linkToken = (location.pathname.match(/^\/carrinho\/([^/]+)/) || [])[1] || null;
const CHAVE = linkToken ? `carrinho-v2-link-${linkToken}` : 'carrinho-faz-conta-v2';
const lerLocal = (k, def) => { try { const v = JSON.parse(sessionStorage.getItem(k)); return v ?? def; } catch { return def; } };
const gravarLocal = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

// Cupom do link do parceiro: guardado 7 dias no navegador; o último link vale.
(function guardarCupom() {
  const c = new URLSearchParams(location.search).get('cupom');
  if (!c) return;
  try { localStorage.setItem('cupom-faz-conta', JSON.stringify({ codigo: c.toUpperCase().slice(0, 40), ate: Date.now() + 7 * 864e5 })); } catch { /* sem armazenamento */ }
})();
function cupomGuardado() {
  try { const c = JSON.parse(localStorage.getItem('cupom-faz-conta')); return c && c.ate > Date.now() ? c.codigo : null; } catch { return null; }
}

const vazio = () => ({ nome: '', nasc: '', genero: '' });
const S = Object.assign({
  step: 1, max: 1, cor: null,
  membros: [vazio(), vazio()],
  dados: { nome: '', cpf: '', email: '', whatsapp: '' },
  end: { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' },
  cupom: cupomGuardado(), token: null,
}, lerLocal(CHAVE, {}));
let CFG = null;
let RES = null;
const ERRO_VAZIO = () => ({ 1: '', 2: '', 3: '', 4: '' });
let erro = ERRO_VAZIO();
let entrar = 0; // etapa cujo erro é "você já é assinante" (mostra o botão do Painel do Assinante)
const JA_ASSINANTE = 'Você já tem um cadastro na Faz e Conta. Entre no Painel do Assinante para fazer uma nova assinatura.';
let cpfAviso = '';
let ocupado = false;

async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (linkToken) headers['x-link-carrinho'] = linkToken;
  else if (S.token) headers['x-lead-carrinho'] = S.token;
  const r = await fetch(`/api/carrinho${caminho}`, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || 'Algo deu errado. Tente de novo.'); e.status = r.status; throw e; }
  return j;
}

// ---------- estilos do canvas ----------
const INPUT = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F; background: #FFFFFF';
const INPUT_G = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 13px 14px; font-family: inherit; font-size: 16px; color: #1E3A5F; background: #FFFFFF';
const LBL = 'font-size: 12px; color: #4A5D78';
const LBL_G = 'font-size: 14px; font-weight: 600';
const BTN = 'border: 0; background: #F47C5A; color: #1E3A5F; padding: 13px 26px; border-radius: 10px; font-family: inherit; font-size: 16px; font-weight: 600; cursor: pointer';
const EDITAR = 'border: 0; background: transparent; color: #1E3A5F; font-family: inherit; font-size: 14px; font-weight: 600; text-decoration: underline; cursor: pointer; padding: 6px';
const SECAO = 'background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 16px; padding: 22px 24px; display: flex; flex-direction: column';
const AVISO_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: 0 0 auto; margin-top: 1px"><circle cx="12" cy="12" r="9"></circle><path d="M12 8v5M12 16h.01"></path></svg>';
const CHECK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1E3A5F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"></path></svg>';
const X14 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';

function badge(n) {
  const feito = n < S.step || (n <= S.max && n !== S.step);
  if (feito) return '<span style="background: #3E9B6B; color: #FFFFFF; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 14px; flex: 0 0 auto">✓</span>';
  return `<span style="${n === S.step ? 'background: #1E3A5F; color: #FDF9EF;' : 'background: #ECE6D8; color: #6B7A90;'} width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 14px; flex: 0 0 auto">${n}</span>`;
}
const cabecalho = (n, titulo) => `<div style="display: flex; align-items: center; gap: 12px">${badge(n)}<h2 id="et${n}" style="margin: 0; flex: 1 1 auto; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 21px">${titulo}</h2>${S.step !== n && S.max > n ? `<button type="button" data-ir="${n}" style="${EDITAR}">Editar</button>` : ''}</div>`;
// Já é assinante: entrar no painel ou falar com o suporte.
const botoesAssinante = () => `<span style="display: flex; flex-wrap: wrap; gap: 8px">
  <a href="/minha-conta" style="background: #1E3A5F; color: #FDF9EF; padding: 8px 14px; border-radius: 8px; font-weight: 600; text-decoration: none; font-size: 14px">Entrar no Painel do Assinante</a>
  ${CFG?.whatsapp ? `<a href="https://wa.me/55${h(CFG.whatsapp)}" target="_blank" rel="noopener" style="background: #FFFFFF; color: #1E3A5F; border: 1.5px solid #1E3A5F; padding: 6.5px 14px; border-radius: 8px; font-weight: 600; text-decoration: none; font-size: 14px">Suporte via WhatsApp</a>` : ''}</span>`;
const caixaErro = (n) => (erro[n] ? `<div role="alert" style="background: #FDE3D9; color: #9A3A1E; border-radius: 10px; padding: 10px 14px; font-size: 14px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between"><span>${h(erro[n])}</span>${entrar === n ? botoesAssinante() : ''}</div>` : '');

function idadeDe(nasc) {
  const m = String(nasc).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const n = new Date(+m[3], +m[2] - 1, +m[1]);
  if (Number.isNaN(n.getTime())) return null;
  const hoje = new Date();
  let a = hoje.getFullYear() - n.getFullYear();
  if (hoje.getMonth() < n.getMonth() || (hoje.getMonth() === n.getMonth() && hoje.getDate() < n.getDate())) a -= 1;
  return a;
}
// Criança: avisa abaixo de 3 ou acima de 8 anos. Membro extra: só abaixo de 3 (extra pode ser adulto).
const avisoIdade = (i, id) => id !== null && id >= 0 && (i === 1 ? (id < 3 || id > 8) : i >= 2 && id < 3);
const corAtual = () => CFG.cores.find((c) => c.id === S.cor) || null;

// ---------- Etapa 1: e-mail ----------
function etapa1() {
  const corpo = S.step === 1
    ? `<div style="display: flex; flex-direction: column; gap: 14px">
        <p style="margin: 0; font-size: 15px; line-height: 1.6; color: #4A5D78">Que bom ter vocês por aqui! Para começar, digite seu e-mail.</p>
        <div style="display: flex; flex-direction: column; gap: 6px"><label for="c-email" style="${LBL_G}">E-mail</label><input id="c-email" data-d="email" type="email" value="${h(S.dados.email)}" autocomplete="email" inputmode="email" style="${INPUT_G}"></div>
        ${caixaErro(1)}
        <button type="button" id="ir2" ${ocupado ? 'disabled' : ''} style="align-self: flex-end; ${BTN}">${ocupado ? 'Salvando…' : 'Continuar'}</button>
      </div>`
    : `<span style="font-size: 14px; color: #4A5D78; padding-left: 42px">${h(S.dados.email)}</span>`;
  return `<section aria-labelledby="et1" style="${SECAO}; gap: 16px">${cabecalho(1, 'E-mail')}${corpo}</section>`;
}

// Carrossel das cores do caderno (arrasta para o lado, como no Instagram) + "Quero esse".
let slide = 0;
const SETA = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d === 1 ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'}"></path></svg>`;
const BTN_SETA = 'position: absolute; top: 50%; transform: translateY(-50%); width: 38px; height: 38px; border-radius: 50%; border: 0; background: rgba(255,255,255,.92); color: #1E3A5F; box-shadow: 0 2px 8px rgba(30,58,95,.18); display: flex; align-items: center; justify-content: center; cursor: pointer';
function carrossel() {
  const cores = CFG.cores;
  if (!cores.length) return '<span style="font-size: 14px; color: #6B7A90">Nenhuma cor disponível no momento.</span>';
  slide = Math.max(0, Math.min(slide, cores.length - 1));
  return `<div style="display: flex; flex-direction: column; align-items: center; gap: 14px; margin-top: 8px">
    <div style="position: relative; width: 100%; max-width: 380px">
      <div id="carrossel" role="region" aria-roledescription="carrossel" aria-label="Cores do Caderno Faz e Conta" tabindex="0" style="display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; border-radius: 14px; background: #FAF7EF">
        ${cores.map((x, i) => `<div role="group" aria-roledescription="slide" aria-label="${i + 1} de ${cores.length}: ${h(x.nome)}" style="flex: 0 0 100%; scroll-snap-align: center; position: relative">
          <img src="/arquivos/${x.foto_id}" alt="Caderno Faz e Conta ${h(x.nome)}" ${i > 1 ? 'loading="lazy"' : ''} draggable="false" style="display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: cover">
          <span style="position: absolute; left: 12px; top: 12px; background: rgba(255,255,255,.92); color: #1E3A5F; border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px"><span aria-hidden="true" style="width: 12px; height: 12px; border-radius: 50%; background: ${h(x.hex)}; border: 1px solid rgba(30,58,95,.25)"></span>${h(x.nome)}</span>
        </div>`).join('')}
      </div>
      ${cores.length > 1 ? `<button type="button" id="car-ant" aria-label="Cor anterior" style="${BTN_SETA}; left: 10px">${SETA(-1)}</button><button type="button" id="car-prox" aria-label="Próxima cor" style="${BTN_SETA}; right: 10px">${SETA(1)}</button>` : ''}
    </div>
    <div style="display: flex; gap: 10px; align-items: center" aria-label="Escolher cor">
      ${cores.map((x, i) => `<button type="button" data-dot="${i}" aria-label="Ver ${h(x.nome)}" style="width: 22px; height: 22px; border-radius: 50%; padding: 0; cursor: pointer; background: ${h(x.hex)}; box-sizing: border-box; border: 1px solid rgba(30,58,95,.25)"></button>`).join('')}
    </div>
    <button type="button" id="quero" style="min-width: 220px; ${BTN}"></button>
  </div>`;
}
function atualizarCarrossel() {
  const x = CFG.cores[slide];
  if (!x || !$('#quero')) return;
  const escolhida = x.id === S.cor;
  $('#quero').innerHTML = escolhida ? `✓ ${h(x.nome)} escolhido` : `Quero esse`;
  $('#quero').style.background = escolhida ? '#3E9B6B' : '#F47C5A';
  $('#quero').style.color = escolhida ? '#FFFFFF' : '#1E3A5F';
  $('#quero').setAttribute('aria-pressed', String(escolhida));
  $$('[data-dot]').forEach((d) => {
    const i = Number(d.dataset.dot);
    d.style.outline = i === slide ? '2px solid #1E3A5F' : 'none';
    d.style.outlineOffset = '2px';
    d.style.transform = i === slide ? 'scale(1.15)' : 'none';
  });
  if ($('#car-ant')) { $('#car-ant').style.visibility = slide === 0 ? 'hidden' : 'visible'; $('#car-prox').style.visibility = slide === CFG.cores.length - 1 ? 'hidden' : 'visible'; }
}
function irSlide(i, suave = true) {
  const c = $('#carrossel');
  if (!c) return;
  slide = Math.max(0, Math.min(i, CFG.cores.length - 1));
  c.scrollTo({ left: slide * c.clientWidth, behavior: suave ? 'smooth' : 'auto' });
  atualizarCarrossel();
}
function ligarCarrossel() {
  const c = $('#carrossel');
  if (!c) return;
  irSlide(slide, false);
  let t;
  c.addEventListener('scroll', () => {
    clearTimeout(t);
    t = setTimeout(() => { const i = Math.round(c.scrollLeft / c.clientWidth); if (i !== slide) { slide = i; atualizarCarrossel(); } }, 60);
  });
  c.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') irSlide(slide + 1); if (e.key === 'ArrowLeft') irSlide(slide - 1); });
  $('#car-ant')?.addEventListener('click', () => irSlide(slide - 1));
  $('#car-prox')?.addEventListener('click', () => irSlide(slide + 1));
  $$('[data-dot]').forEach((d) => d.onclick = () => irSlide(Number(d.dataset.dot)));
  $('#quero').onclick = () => {
    S.cor = CFG.cores[slide].id;
    if (erro[2]) { erro[2] = ''; $('#et2')?.closest('section')?.querySelector('[role=alert]')?.remove(); }
    gravarLocal(CHAVE, { ...S });
    atualizarCarrossel();
  };
}

// ---------- Etapa 2: minha box (cor do caderno + família) ----------
function etapa2() {
  if (S.max < 2) return '';
  const aberta = S.step === 2;
  const c = corAtual();
  let corpo = '';
  if (aberta) {
    corpo = `<div style="display: flex; flex-direction: column; gap: 22px">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 19px">Personalize seu Caderno Faz e Conta</span>
        <span style="font-size: 14px; color: #4A5D78">O Caderno Faz e Conta é do jeito de vocês. Escolha a cor que mais gostam.</span>
        ${carrossel()}
      </div>
      <div style="display: flex; flex-direction: column; gap: 12px">
        <span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 19px">Quem vai viver a box</span>
        ${S.membros.map((m, i) => {
    const titulo = i === 0 ? 'Adulto' : i === 1 ? 'Criança' : `Membro extra ${i - 1}`;
    const id = idadeDe(m.nasc);
    const aviso = avisoIdade(i, id);
    return `<div style="border: 1px solid #ECE6D8; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #FDFCF8">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><b style="font-size: 14px">${titulo}</b>
              ${i >= 2 ? `<span style="display: flex; align-items: center; gap: 8px"><span style="font-size: 12px; color: #6B7A90">+ ${reais(CFG.precos.extra)}/mês</span><button type="button" data-rm="${i}" aria-label="Remover ${titulo}" style="width: 32px; height: 32px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center">${X14}</button></span>` : ''}</div>
            <div style="display: flex; flex-wrap: wrap; gap: 10px">
              <div style="flex: 2 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="m${i}-nome" style="${LBL}">Nome</label><input id="m${i}-nome" data-m="${i}" data-f="nome" value="${h(m.nome)}" autocomplete="off" style="${INPUT}"></div>
              <div style="flex: 1 1 150px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="m${i}-nasc" style="${LBL}">Data de nascimento</label><input id="m${i}-nasc" data-m="${i}" data-f="nasc" value="${h(m.nasc)}" placeholder="dd/mm/aaaa" inputmode="numeric" maxlength="10" style="${INPUT}"></div>
              <div style="flex: 1 1 170px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="m${i}-gen" style="${LBL}">Gênero</label><select id="m${i}-gen" data-m="${i}" data-f="genero" style="${INPUT}">
                <option value=""${m.genero ? '' : ' selected'} disabled>Selecione</option>${[['feminino', 'Feminino'], ['masculino', 'Masculino'], ['nao_informado', 'Prefiro não responder']].map(([v, n]) => `<option value="${v}"${m.genero === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
            </div>
            <div data-aviso="${i}" role="status" ${aviso ? '' : 'hidden'} style="display: flex; gap: 8px; align-items: flex-start; background: #FFF3CF; color: #6B4E00; border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.45">${AVISO_SVG}<span>A box Faz e Conta é indicada para crianças de <b>3 a 8 anos</b>.</span></div>
          </div>`;
  }).join('')}
        <button type="button" id="add" style="align-self: flex-start; border: 1.5px dashed #DCD3BF; background: #FAF7EF; color: #1E3A5F; padding: 11px 16px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">+ Adicionar membro extra <span style="font-weight: 400; color: #6B7A90">· ${reais(CFG.precos.extra)}/mês</span></button>
      </div>
      ${caixaErro(2)}
      <button type="button" id="ir3" ${ocupado ? 'disabled' : ''} style="align-self: flex-end; ${BTN}">${ocupado ? 'Salvando…' : 'Continuar'}</button>
    </div>`;
  } else {
    corpo = `<div style="font-size: 14px; color: #4A5D78; padding-left: 42px; display: flex; flex-direction: column; gap: 2px"><span>Caderno ${h(c?.nome || '')}</span><span>${S.membros.length} membros</span></div>`;
  }
  return `<section aria-labelledby="et2" style="${SECAO}; gap: 16px">${cabecalho(2, 'Minha box')}${corpo}</section>`;
}

// ---------- Etapa 3: meus dados ----------
function etapa3() {
  if (S.max < 3) return '';
  const d = S.dados;
  const corpo = S.step === 3
    ? `<div style="display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; flex-direction: column; gap: 6px"><label for="c-nome" style="${LBL_G}">Nome completo</label><input id="c-nome" data-d="nome" value="${h(d.nome)}" autocomplete="name" style="${INPUT_G}"></div>
        <div style="display: flex; flex-direction: column; gap: 6px"><label for="c-cpf" style="${LBL_G}">CPF</label><input id="c-cpf" data-d="cpf" value="${h(d.cpf)}" inputmode="numeric" maxlength="14" autocomplete="off" style="${INPUT_G}">
          <span id="cpf-msg" ${cpfAviso ? '' : 'hidden'} style="font-size: 12px; color: #9A3A1E; font-weight: 600">${h(cpfAviso)}</span></div>
        <div style="display: flex; flex-direction: column; gap: 6px"><label for="c-whats" style="${LBL_G}">WhatsApp</label><input id="c-whats" data-d="whatsapp" type="tel" value="${h(d.whatsapp)}" autocomplete="tel" maxlength="15" style="${INPUT_G}"></div>
        ${caixaErro(3)}
        <button type="button" id="ir4" ${ocupado ? 'disabled' : ''} style="align-self: flex-end; ${BTN}">${ocupado ? 'Salvando…' : 'Continuar'}</button>
      </div>`
    : `<span style="font-size: 14px; color: #4A5D78; padding-left: 42px">${h(d.nome)} · ${h(d.whatsapp)}</span>`;
  return `<section aria-labelledby="et3" style="${SECAO}; gap: 18px">${cabecalho(3, 'Meus dados')}${corpo}</section>`;
}

// ---------- Etapa 4: pagamento e entrega ----------
function linhasResumo() {
  if (!RES) return '<span style="font-size: 14px; color: #6B7A90">Calculando…</span>';
  const r = RES;
  const promo = r.promocao;
  let html = `<div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px"><span>Plano mensal · 2 membros</span><span>${reais(r.plano)}</span></div>`;
  if (r.extras) html += `<div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px"><span>Membro extra × ${r.extras}</span><span>+ ${reais(r.extras * r.extra)}</span></div>`;
  if (promo && promo.valor_primeira > 0) html += `<div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px; color: #24704B"><span>Promoção · ${h(promo.nome)}</span><span>− ${reais(promo.valor_primeira)}</span></div>`;
  if (r.desconto) html += `<div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px; color: #24704B"><span>${h(r.desconto.rotulo)}</span><span>− ${reais(r.desconto.valor_primeira)}</span></div>`;
  if (!linkToken) {
    if (r.desconto) html += '<button type="button" id="tirar-cupom" style="align-self: flex-start; border: 0; background: transparent; color: #4A5D78; padding: 0; font-family: inherit; font-size: 13px; text-decoration: underline; cursor: pointer">Remover cupom</button>';
    else {
      html += `<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; padding-top: 4px">
        <div style="flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="cupom" style="${LBL}">Cupom de desconto</label><input id="cupom" value="${h(S.cupomDigitado || '')}" style="${INPUT}; font-family: ui-monospace, monospace; text-transform: uppercase"></div>
        <button type="button" id="aplicar" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Aplicar</button></div>`;
      if (r.cupom_invalido) html += '<span role="alert" style="font-size: 13px; color: #9A3A1E">Esse cupom não existe ou não está mais valendo.</span>';
    }
  }
  html += `<div style="border-top: 1px solid #E6DFCD; padding-top: 12px; display: flex; flex-direction: column; gap: 6px">
      <div style="display: flex; justify-content: space-between; gap: 12px; font-size: 17px; font-weight: 600"><span>Primeira mensalidade</span><span>${reais(r.primeira)}</span></div>
      <div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px; color: #4A5D78"><span>Depois, todo mês</span><span>${reais(r.seguintes)}</span></div></div>`;
  if (promo && promo.tipo === 'brinde' && promo.brinde_frase) {
    html += `<div style="display: flex; gap: 10px; align-items: center; background: #FBEFC9; border-radius: 10px; padding: 10px 12px; font-size: 13px">${promo.brinde_imagem_id ? `<img src="/arquivos/${promo.brinde_imagem_id}" alt="" style="width: 40px; height: 40px; border-radius: 8px; object-fit: cover; flex: 0 0 auto">` : '<span aria-hidden="true" style="width: 40px; height: 40px; border-radius: 8px; background: #F5CE66; flex: 0 0 auto; display: block"></span>'}<span><b>Brinde:</b> ${h(promo.brinde_frase)}</span></div>`;
  }
  return html;
}
function etapa4() {
  if (S.max < 4) return '';
  const e = S.end;
  const campo = (id, rot, k, flex, extra = '') => `<div style="flex: ${flex}; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="${id}" style="${LBL}">${rot}</label><input id="${id}" data-e="${k}" value="${h(e[k])}" ${extra} style="${INPUT}"></div>`;
  const corpo = S.step === 4
    ? `<div style="display: flex; flex-direction: column; gap: 22px">
        <div style="display: flex; flex-direction: column; gap: 12px">
          <span style="font-size: 15px; font-weight: 600">Endereço de entrega</span>
          <div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('e-cep', 'CEP', 'cep', '0 1 160px', 'inputmode="numeric" maxlength="9" autocomplete="postal-code"')}${campo('e-rua', 'Rua', 'rua', '3 1 260px', 'autocomplete="address-line1"')}</div>
          <div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('e-num', 'Número', 'numero', '0 1 110px')}${campo('e-comp', 'Complemento', 'complemento', '1 1 180px')}${campo('e-bairro', 'Bairro', 'bairro', '1 1 180px')}</div>
          <div style="display: flex; flex-wrap: wrap; gap: 10px">${campo('e-cidade', 'Cidade', 'cidade', '3 1 220px')}${campo('e-uf', 'UF', 'uf', '0 1 90px', 'maxlength="2"')}</div>
        </div>
        <div id="resumo" style="background: #FAF7EF; border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 10px"><span style="font-size: 15px; font-weight: 600">Resumo</span>${linhasResumo()}</div>
        <p style="margin: 0; font-size: 15px; line-height: 1.6">Pagamento com cartão de crédito, com cobrança mensal automática. Você pode cancelar quando quiser.</p>
        ${caixaErro(4)}
        <button type="button" id="pagar" ${ocupado ? 'disabled' : ''} style="align-self: stretch; border: 0; background: #F47C5A; color: #1E3A5F; padding: 15px 26px; border-radius: 12px; font-family: inherit; font-size: 17px; font-weight: 600; cursor: pointer">${ocupado ? 'Abrindo a página segura…' : 'Ir para o pagamento seguro'}</button>
        <span style="font-size: 12px; color: #6B7A90; text-align: center; margin-top: -8px">Você vai para a página segura de pagamento para digitar o cartão. Não guardamos os dados do seu cartão.</span>
        <div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: center">
          <span style="display: inline-flex; align-items: center; gap: 6px; background: #E3F2EA; color: #24704B; padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Pagamento seguro</span>
          <span style="display: inline-flex; align-items: center; gap: 6px; background: #EAF5FC; color: #1E3A5F; padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"></path><rect x="3" y="14" width="4" height="6" rx="1.5"></rect><rect x="17" y="14" width="4" height="6" rx="1.5"></rect></svg>Suporte garantido</span>
          <span style="display: inline-flex; align-items: center; gap: 6px; background: #FBEFC9; color: #6B4E00; padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>Cancele quando quiser</span>
        </div>
      </div>`
    : `<span style="font-size: 14px; color: #4A5D78; padding-left: 42px">Entrega em ${h(e.cidade)}/${h(e.uf)} · primeira mensalidade ${RES ? reais(RES.primeira) : ''}</span>`;
  return `<section aria-labelledby="et4" style="${SECAO}; gap: 18px">${cabecalho(4, 'Pagamento e entrega')}${corpo}</section>`;
}

// ---------- desenhar e ligar eventos ----------
function desenhar(foco) {
  gravarLocal(CHAVE, { ...S });
  $('#etapa').textContent = `Etapa ${Math.min(S.step, 4)} de 4`;
  $('#etapas').innerHTML = etapa1() + etapa2() + etapa3() + etapa4();
  ligar();
  if (foco) $(foco)?.focus();
}

const mascaraData = (v) => { const d = soDigitos(v).slice(0, 8); return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };
const mascaraCpf = (v) => soDigitos(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const mascaraFone = (v) => { const d = soDigitos(v).slice(0, 11); if (d.length <= 2) return d.length ? `(${d}` : ''; if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`; if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };
const mascaraCep = (v) => { const d = soDigitos(v).slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };

function ir(n) {
  S.step = n;
  S.max = Math.max(S.max, n);
  desenhar();
  $(`#et${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function ligar() {
  $$('[data-ir]').forEach((b) => b.onclick = () => { erro = ERRO_VAZIO(); entrar = 0; ir(Number(b.dataset.ir)); });
  ligarCarrossel();
  $$('[data-m]').forEach((el) => {
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const i = Number(el.dataset.m);
      if (el.dataset.f === 'nasc') el.value = mascaraData(el.value);
      S.membros[i][el.dataset.f] = el.value;
      el.classList.remove('erro-campo');
      if (erro[2]) { erro[2] = ''; el.closest('section')?.querySelector('[role=alert]')?.remove(); }
      if (el.dataset.f === 'nasc') $(`[data-aviso="${i}"]`).hidden = !avisoIdade(i, idadeDe(el.value));
      gravarLocal(CHAVE, { ...S });
    });
  });
  $('#add')?.addEventListener('click', () => { S.membros.push(vazio()); RES = null; desenhar(`#m${S.membros.length - 1}-nome`); });
  $$('[data-rm]').forEach((b) => b.onclick = () => { S.membros.splice(Number(b.dataset.rm), 1); RES = null; desenhar(); });
  $('#ir2')?.addEventListener('click', continuar1);
  $('#c-email')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') continuar1(); });
  $('#ir3')?.addEventListener('click', continuar2);

  $$('[data-d]').forEach((el) => el.addEventListener('input', () => {
    if (el.dataset.d === 'cpf') el.value = mascaraCpf(el.value);
    if (el.dataset.d === 'whatsapp') el.value = mascaraFone(el.value);
    S.dados[el.dataset.d] = el.value;
    el.classList.remove('erro-campo');
    const n = el.dataset.d === 'email' ? 1 : 3;
    if (erro[n]) { erro[n] = ''; el.closest('section')?.querySelector('[role=alert]')?.remove(); }
  }));
  $('#c-cpf')?.addEventListener('blur', verificarCpf);
  $('#ir4')?.addEventListener('click', continuar3);

  $$('[data-e]').forEach((el) => el.addEventListener('input', () => {
    if (el.dataset.e === 'cep') { el.value = mascaraCep(el.value); if (soDigitos(el.value).length === 8) buscarCep(el.value); }
    if (el.dataset.e === 'uf') el.value = el.value.toUpperCase();
    S.end[el.dataset.e] = el.value;
    el.classList.remove('erro-campo');
    if (erro[4]) { erro[4] = ''; el.closest('section')?.querySelector('[role=alert]')?.remove(); }
  }));
  $('#cupom')?.addEventListener('input', (e) => { S.cupomDigitado = e.target.value; });
  $('#cupom')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#aplicar').click(); });
  $('#aplicar')?.addEventListener('click', () => { S.cupom = (S.cupomDigitado || '').trim().toUpperCase() || null; atualizarResumo(); });
  $('#tirar-cupom')?.addEventListener('click', () => { S.cupom = null; S.cupomDigitado = ''; try { localStorage.removeItem('cupom-faz-conta'); } catch { /* */ } atualizarResumo(); });
  $('#pagar')?.addEventListener('click', pagar);
}

function marcar(seletor) { const el = $(seletor); if (el) { el.classList.add('erro-campo'); el.focus(); } }

// Sessão do carrinho perdida (token vencido): volta para o e-mail.
function voltarAoEmail(msg) { ocupado = false; S.token = null; erro = ERRO_VAZIO(); erro[1] = msg; entrar = 0; S.step = 1; desenhar(); $('#et1')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function mostrarErro(n, e) { ocupado = false; erro[n] = e.message; entrar = e.status === 409 ? n : 0; desenhar(); }

async function continuar1() {
  if (ocupado) return;
  erro[1] = ''; entrar = 0;
  const email = S.dados.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { erro[1] = 'Confira o e-mail.'; desenhar(); return marcar('#c-email'); }
  ocupado = true; desenhar();
  try {
    const r = await api('/inicio', { metodo: 'POST', corpo: { email, cupom: S.cupom, utm: window.fcUtm ? window.fcUtm() : null } });
    if (r.token) S.token = r.token;
    ocupado = false;
    ir(S.max >= 2 ? Math.min(S.max, 2) : 2);
  } catch (e) { mostrarErro(1, e); }
}

async function continuar2() {
  if (ocupado) return;
  erro[2] = '';
  if (!S.cor) { erro[2] = 'Escolha a cor do Caderno Faz e Conta: passe as fotos e toque em "Quero esse".'; return desenhar(); }
  for (let i = 0; i < S.membros.length; i++) {
    const m = S.membros[i];
    const quem = i === 0 ? 'do adulto' : i === 1 ? 'da criança' : `do membro extra ${i - 1}`;
    if (!m.nome.trim()) { erro[2] = `Preencha o nome ${quem}.`; desenhar(); return marcar(`#m${i}-nome`); }
    const id = idadeDe(m.nasc);
    if (id === null || id < 0 || id > 120) { erro[2] = `Preencha a data de nascimento ${quem} (dd/mm/aaaa).`; desenhar(); return marcar(`#m${i}-nasc`); }
    if (i === 0 && id < 18) { erro[2] = 'O adulto precisa ter 18 anos ou mais.'; desenhar(); return marcar('#m0-nasc'); }
    if (!m.genero) { erro[2] = `Escolha o gênero ${quem}.`; desenhar(); return marcar(`#m${i}-gen`); }
  }
  ocupado = true; desenhar();
  try {
    await api('/familia', { metodo: 'PUT', corpo: { cor_diario_id: S.cor, membros: S.membros.map((m) => ({ nome: m.nome, nascimento: m.nasc, genero: m.genero })) } });
    ocupado = false;
    RES = null;
    ir(3);
  } catch (e) { if (e.status === 401) return voltarAoEmail(e.message); mostrarErro(2, e); }
}

async function verificarCpf() {
  const cpf = soDigitos(S.dados.cpf);
  cpfAviso = '';
  if (cpf.length !== 11) return;
  try {
    const r = await api(`/cpf/${cpf}`);
    if (r.assinante) cpfAviso = JA_ASSINANTE;
  } catch (e) { cpfAviso = e.message; }
  const msg = $('#cpf-msg');
  if (msg) { msg.textContent = cpfAviso; msg.hidden = !cpfAviso; }
}

async function continuar3() {
  if (ocupado) return;
  erro[3] = ''; entrar = 0;
  const d = S.dados;
  if (!d.nome.trim().includes(' ')) { erro[3] = 'Preencha o nome completo.'; desenhar(); return marcar('#c-nome'); }
  if (soDigitos(d.cpf).length !== 11) { erro[3] = 'Confira o CPF.'; desenhar(); return marcar('#c-cpf'); }
  if (soDigitos(d.whatsapp).length < 10) { erro[3] = 'Confira o WhatsApp, com DDD.'; desenhar(); return marcar('#c-whats'); }
  ocupado = true; desenhar();
  try {
    const r = await api('/dados', { metodo: 'POST', corpo: { nome: d.nome, cpf: d.cpf, whatsapp: d.whatsapp } });
    if (r.token) S.token = r.token;
    if (r.endereco && !S.end.cep) S.end = { ...S.end, ...r.endereco, cep: mascaraCep(r.endereco.cep) };
    ocupado = false;
    ir(4);
    atualizarResumo();
  } catch (e) { if (e.status === 401) return voltarAoEmail(e.message); mostrarErro(3, e); }
}

async function buscarCep(cep) {
  try {
    const r = await fetch(`https://viacep.com.br/ws/${soDigitos(cep)}/json/`).then((x) => x.json());
    if (r.erro) return;
    Object.assign(S.end, { rua: r.logradouro || S.end.rua, bairro: r.bairro || S.end.bairro, cidade: r.localidade || S.end.cidade, uf: r.uf || S.end.uf });
    for (const [k, sel] of [['rua', '#e-rua'], ['bairro', '#e-bairro'], ['cidade', '#e-cidade'], ['uf', '#e-uf']]) { const el = $(sel); if (el) el.value = S.end[k]; }
    $('#e-num')?.focus();
  } catch { /* sem CEP automático: a pessoa digita */ }
}

async function atualizarResumo() {
  try {
    RES = await api('/resumo', { metodo: 'POST', corpo: { total_membros: S.membros.length, cupom: linkToken ? null : S.cupom } });
    if (RES.cupom_invalido) S.cupom = null;
  } catch { RES = null; }
  const el = $('#resumo');
  if (el && S.step === 4) { el.innerHTML = `<span style="font-size: 15px; font-weight: 600">Resumo</span>${linhasResumo()}`; ligar(); } else desenhar();
}

// Salva o endereço e já abre a página segura de pagamento (Asaas ou Mercado Pago).
async function pagar() {
  erro[4] = '';
  const e = S.end;
  const faltando = [['cep', '#e-cep', 'o CEP', soDigitos(e.cep).length === 8], ['rua', '#e-rua', 'a rua'], ['numero', '#e-num', 'o número'], ['bairro', '#e-bairro', 'o bairro'], ['cidade', '#e-cidade', 'a cidade'], ['uf', '#e-uf', 'o estado (UF)', /^[A-Za-z]{2}$/.test(e.uf)]]
    .find(([k, , , ok]) => (ok === undefined ? !String(e[k] || '').trim() : !ok));
  if (faltando) { erro[4] = `Preencha ${faltando[2]}.`; desenhar(); return marcar(faltando[1]); }
  ocupado = true; desenhar();
  try {
    await api('/endereco', { metodo: 'PUT', corpo: { ...e, cupom: S.cupom } });
    const r = await api('/pagar', { metodo: 'POST', corpo: { cupom: S.cupom } });
    location.href = r.url;
  } catch (err) {
    ocupado = false;
    if (err.status === 401) return voltarAoEmail(err.message);
    erro[4] = err.message; desenhar();
  }
}

// ---------- início ----------
async function iniciar() {
  try {
    CFG = await api('/config');
  } catch {
    $('#etapas').innerHTML = '<p style="color: #9A3A1E">Não foi possível abrir o carrinho agora. Tente de novo em instantes.</p>';
    return;
  }
  $('#teste').hidden = !CFG.teste;
  S.step = Math.min(S.step, 4); S.max = Math.min(S.max, 4);
  if (S.cor && !CFG.cores.some((c) => c.id === S.cor)) S.cor = null;
  slide = Math.max(0, CFG.cores.findIndex((c) => c.id === S.cor));

  if (linkToken && !lerLocal(CHAVE, null)) {
    try {
      const r = await api(`/link/${linkToken}`);
      if (r.situacao !== 'ok') {
        $('#etapas').innerHTML = `<section style="${SECAO}; gap: 10px"><h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 21px">${r.situacao === 'pago' ? 'Esse link já foi pago' : 'Esse link venceu'}</h2><p style="margin: 0; font-size: 15px; color: #4A5D78">${r.situacao === 'pago' ? 'Sua assinatura já está feita. Qualquer dúvida, fale com a gente pelo WhatsApp.' : 'Os links valem 7 dias. Peça um novo para a equipe Faz e Conta pelo WhatsApp.'}</p></section>`;
        return;
      }
      const l = r.lead;
      const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
      S.cor = CFG.cores.some((c) => c.id === l.cor_diario_id) ? l.cor_diario_id : S.cor;
      S.membros = l.membros.length >= 2 ? l.membros.map((m) => ({ nome: m.nome, nasc: br(m.nascimento), genero: m.genero })) : S.membros;
      S.dados = { nome: l.nome || '', cpf: mascaraCpf(l.cpf || ''), email: l.email || '', whatsapp: mascaraFone(l.whatsapp || '') };
      if (l.endereco) S.end = { ...S.end, ...l.endereco, cep: mascaraCep(l.endereco.cep) };
      // Abre na etapa onde a pessoa parou.
      S.step = S.max = l.etapa === 'familia' ? 2 : l.etapa === 'dados' ? 3 : 4;
    } catch (e) {
      $('#etapas').innerHTML = `<p style="color: #9A3A1E">${h(e.message)}</p>`;
      return;
    }
  }
  desenhar();
  if (S.max >= 4) atualizarResumo();
}
iniciar();
