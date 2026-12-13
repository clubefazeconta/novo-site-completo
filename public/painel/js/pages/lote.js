// Lote de produção: resumo do que separar, um card por envio com os checklists. O progresso fica salvo.
import { api, h, $, $$, montarPagina, avisar, confirmar, params, hojeISO, abrirJanela } from '/painel/js/core.js';

const main = montarPagina('fila', 'Lote de produção');
const { id } = params();
const sel = new Set();
let L = null;

const PESSOA = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"></path></svg>';
const OK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';
const COR_PESSOA = { feminino: 'background: #FCE4EC; color: #A23A62;', masculino: 'background: #E1EFFB; color: #2A5F8E;', nao_informado: 'background: #EDEBE6; color: #55525F;' };
const COR_ANIV = { feminino: 'background: #FCE4EC; color: #A23A62;', masculino: 'background: #E1EFFB; color: #2A5F8E;', nao_informado: 'background: #EDEBE6; color: #55525F;' };
const ON = 'border: 0; background: #1E3A5F;';
const OFFCB = 'border: 2px solid #B8B0A0; background: #FFFFFF;';
const STATUS = {
  em_producao: ['A embalar', 'background: #F0EBDF; color: #4A5D78;'],
  embalado: ['Embalado', 'background: #3E9B6B; color: #FFFFFF;'],
  enviado: ['Enviado', 'background: #EAF5FC; color: #2A5F8E;'],
  entregue: ['Entregue', 'background: #E3F2EA; color: #24704B;'],
};
const FEITO = ['embalado', 'enviado', 'entregue'];

const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '—');
const amanha = () => { const d = new Date(`${hojeISO()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const urgente = (iso) => String(iso).slice(0, 10) <= amanha();
const cep = (c) => String(c || '').replace(/^(\d{5})(\d{3})$/, '$1-$2');

document.head.insertAdjacentHTML('beforeend', `<style>
.lt-btn{border:1.5px solid #DCD3BF;background:#FFFFFF;color:#1E3A5F;padding:9px 14px;border-radius:10px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:8px}
.lt-btn[aria-disabled="true"]{color:#B8C0CC;border-color:#ECE6D8;cursor:default}
.lt-lbl{font-size:11px;color:#6B7A90;text-transform:uppercase;letter-spacing:0.08em;font-weight:600}
.lt-chk{display:flex;gap:8px;align-items:center;font-size:14px;cursor:pointer}
.lt-chk input{width:17px;height:17px;accent-color:#3E9B6B;margin:0}
.lt-cb{width:22px;height:22px;flex:0 0 auto;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
</style>`);

function resumoHtml(r, box) {
  const kits = r.kits.f + r.kits.m + r.kits.n;
  const diarios = Object.entries(r.diarios);
  const cel = (lbl, val, primeiro) => `<div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 4px;${primeiro ? '' : ' border-left: 1px solid #F0EBDF;'}"><span class="lt-lbl">${lbl}</span><b style="font-size: 15px">${val}</b></div>`;
  // Célula com o total e as etiquetas por idade (A/C) e gênero (F/M/N), alinhadas à direita.
  const celTags = (lbl, n, sufixo, k) => {
    const tag = ([q, l, cor, t]) => `<span title="${q} ${t}" style="${cor} padding: 1px 8px; border-radius: 6px; font-weight: 600; font-size: 12px">${q} ${l}</span>`;
    const idades = [[k.adultos, 'A', 'background: #FBEFC9; color: #6B4E00;', 'adultos'], [k.criancas, 'C', 'background: #E3F2EA; color: #24704B;', 'crianças']];
    const generos = [[k.f, 'F', 'background: #FCE4EC; color: #A23A62;', 'feminino'], [k.m, 'M', 'background: #E1EFFB; color: #2A5F8E;', 'masculino'], [k.n, 'N', 'background: #EDEBE6; color: #55525F;', 'prefiro não responder']];
    return `<div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 4px; border-left: 1px solid #F0EBDF"><span class="lt-lbl">${lbl}</span>
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px"><b style="font-size: 15px">${n} ${sufixo}</b>
        <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px"><span style="display: flex; gap: 4px">${idades.map(tag).join('')}</span><span style="display: flex; gap: 4px">${generos.map(tag).join('')}</span></div>
      </div></div>`;
  };
  return [
    cel('Atividades', `${r.atividades}× ${h(box.atividade || box.rotulo)}`, true),
    celTags('Kits por membro', kits, kits === 1 ? 'membro' : 'membros', r.kits),
    cel('Cadernos Faz e Conta', diarios.length ? diarios.map(([c, n]) => `${n} ${h(c.toLowerCase())}`).join(', ') : '<span style="font-weight: 500; color: #6B7A90">Nenhum</span>'),
    cel('Fotos', r.fotos ? `${r.fotos}` : '<span style="font-weight: 500; color: #6B7A90">Nenhuma</span>'),
    r.aniversarios ? celTags('Aniversários', r.aniversarios, 'no mês', r.aniv) : cel('Aniversários', '<span style="font-weight: 500; color: #6B7A90">Nenhum</span>'),
    ...(r.brindes ? [cel('Brindes', `${r.brindes}`)] : []),
  ].join('');
}

// Itens do "Importante": clicar marca (riscado) e conta para o envio ficar Embalado.
function tags(e, travado) {
  if (!e.importantes.length) return '<span style="color: #8A95A6; font-size: 13px">Nada especial</span>';
  return e.importantes.map((i) => {
    const feito = !!e.checklist[i.chave];
    let cor, txt;
    if (i.tipo === 'aniversario') { cor = COR_ANIV[i.genero] || COR_ANIV.nao_informado; txt = `🎂 ${h(i.nome)}, ${i.faz} ${i.faz === 1 ? 'ano' : 'anos'} em ${dm(i.data)}`; }
    else if (i.tipo === 'diario') { cor = 'background: #EAF5FC; color: #1E3A5F; border: 1px solid #BFDDF2;'; txt = `Caderno Faz e Conta ${h(i.nome.toLowerCase())}`; }
    else if (i.tipo === 'foto') { cor = 'background: #E3F2EA; color: #24704B;'; txt = '📷 Foto da pesquisa'; }
    else { cor = 'background: #FBEFC9; color: #6B4E00;'; txt = `Brinde: ${h(i.frase || 'brinde da promoção')}`; }
    return `<button type="button" data-imp="${h(i.chave)}" data-envio="${e.id}" aria-pressed="${feito}" ${travado ? 'disabled' : ''} title="${feito ? 'Clique para desmarcar' : 'Clique quando separar'}"
      style="${cor} ${feito ? 'text-decoration: line-through; opacity: 0.55;' : ''} padding: 3px 10px; border-radius: 99px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: ${travado ? 'default' : 'pointer'}; display: inline-flex; align-items: center; gap: 5px; border-width: ${i.tipo === 'diario' ? '1px' : '0'}">${feito ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>' : ''}${txt}</button>`;
  }).join('');
}

// Forma de envio e etiqueta: fretes do Melhor Envio (cotação) ou logística própria.
const COTACOES = {};
const dinheiro = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function painelEnvio(e) {
  const BTN = 'flex: 1 1 110px; padding: 10px 12px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600;';
  const LINK = 'border: 0; background: transparent; color: #6B7A90; text-decoration: underline; font-family: inherit; font-size: 12px; cursor: pointer';
  if (['enviado', 'entregue'].includes(e.status)) {
    const viaMe = e.logistica === 'melhor_envio';
    return `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 9px; padding: 9px 10px; font-size: 13px; line-height: 1.5">
        ${viaMe ? `<b>${h(e.me_servico || 'Melhor Envio')}</b>${e.me_valor ? ` · ${dinheiro(e.me_valor)}` : ''}<br><span style="color: #4A5D78">Rastreio: ${e.rastreio ? `<a href="https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(e.rastreio)}" target="_blank" rel="noopener">${h(e.rastreio)}</a>` : 'aparece até 1 dia útil depois da postagem'}</span>` : `<b>Logística própria</b> · ${h(e.entregador || '')}`}
        <br><span style="color: #4A5D78">Enviado em ${dm(e.enviado_em)} · previsão ${dm(e.previsao_entrega)}</span></div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
        <button type="button" ${viaMe ? 'data-imprimir-me' : 'data-imprimir'}="${e.id}" style="${BTN} border: 0; background: #F47C5A; color: #1E3A5F; cursor: pointer">Imprimir etiqueta</button>
        ${e.status === 'enviado' && !viaMe ? `<button type="button" data-desfazer="${e.id}" style="${LINK}">Desfazer etiqueta</button>` : ''}
      </div>`;
  }
  const propria = e.logistica === 'propria';
  const viaMe = e.logistica === 'melhor_envio' && e.me_servico_id;
  const radio = (on) => `width: 16px; height: 16px; flex: 0 0 auto; border-radius: 50%; box-sizing: border-box; ${on ? 'border: 5px solid #1E3A5F;' : 'border: 1.5px solid #B8B0A0;'} background: #FFFFFF`;
  const opcao = (on, attrs, nome, info) => `<button type="button" role="radio" aria-checked="${on}" ${attrs} style="display: flex; align-items: center; gap: 10px; text-align: left; padding: 8px 10px; border-radius: 9px; ${on ? 'border: 1.5px solid #1E3A5F;' : 'border: 1px solid #ECE6D8;'} background: #FFFFFF; font-family: inherit; font-size: 13px; color: #1E3A5F; cursor: pointer">
      <span aria-hidden="true" style="${radio(on)}"></span><span style="flex: 1 1 auto; font-weight: 600">${nome}</span><span style="color: #4A5D78; white-space: nowrap">${info}</span></button>`;
  const cot = COTACOES[e.id];
  let fretes = '';
  if (!L.melhor_envio) fretes = '<span style="font-size: 12px; color: #8A95A6">Melhor Envio não configurado.</span>';
  else if (!cot) fretes = '<span style="font-size: 12px; color: #6B7A90">Cotando fretes no Melhor Envio…</span>';
  else if (cot.erro) fretes = `<span style="font-size: 12px; color: #9A3A1E">${h(cot.erro)}</span> <button type="button" data-recotar="${e.id}" style="${LINK}">Cotar de novo</button>`;
  else if (!cot.opcoes.length) fretes = '<span style="font-size: 12px; color: #6B7A90">Nenhum frete do Melhor Envio para este CEP.</span>';
  else fretes = cot.opcoes.map((o) => opcao(viaMe && e.me_servico_id === o.id, `data-frete="${e.id}" data-servico="${o.id}"`, h(o.nome), `${dinheiro(o.preco)} · ${o.prazo} ${o.prazo === 1 ? 'dia' : 'dias'}`)).join('');
  const pode = e.status === 'embalado' && e.pode_despachar && ((propria && (e.entregador || '').trim()) || viaMe);
  const motivo = e.status !== 'embalado' ? 'Termine os checklists antes' : !e.pode_despachar ? 'Pagamento ainda não confirmado: a box só sai depois do pagamento' : !(propria || viaMe) ? 'Escolha a forma de envio' : propria && !(e.entregador || '').trim() ? 'Escreva o nome do motoboy ou da transportadora' : '';
  return `<div role="radiogroup" aria-label="Forma de envio" style="display: flex; flex-direction: column; gap: 6px">
      ${fretes}
      ${opcao(propria, `data-propria="${e.id}"`, 'Logística própria', '')}
    </div>
    ${propria ? `<label style="display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #4A5D78">Nome do motoboy ou da transportadora
      <input data-entregador="${e.id}" value="${h(e.entregador || '')}" placeholder="Ex: João, Lalamove, Loggi" style="border: 1.5px solid #DCD3BF; border-radius: 9px; padding: 9px 10px; font-family: inherit; font-size: 13px; color: #1E3A5F; background: #FFFFFF"></label>` : ''}
    ${e.me_erro && viaMe ? `<span style="font-size: 12px; color: #9A3A1E">Última tentativa: ${h(e.me_erro)}</span>` : ''}
    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px">
      <button type="button" data-gerar="${e.id}" aria-disabled="${!pode}" title="${motivo}" style="${BTN} ${pode ? 'border: 0; background: #1E3A5F; color: #FDF9EF; cursor: pointer;' : 'border: 1.5px solid #ECE6D8; background: #FFFFFF; color: #8A95A6; cursor: default;'}">Gerar etiqueta</button>
      <button type="button" aria-disabled="true" style="${BTN} border: 1.5px solid #ECE6D8; background: #FFFFFF; color: #B8C0CC; cursor: default">Imprimir etiqueta</button>
    </div>`;
}

// Cota os fretes dos envios ainda não despachados (uma vez por envio).
async function cotarTodos(forcar = []) {
  if (!L.melhor_envio) return;
  const pendentes = L.envios.filter((e) => ['em_producao', 'embalado'].includes(e.status) && (!COTACOES[e.id] || forcar.includes(e.id)));
  await Promise.all(pendentes.map(async (e) => {
    try {
      COTACOES[e.id] = await api(`/producao/envios/${e.id}/cotacao`, { metodo: 'POST' });
      // Sem forma escolhida: já deixa marcado o frete mais barato (dá para trocar no cartão).
      const o = COTACOES[e.id].opcoes[0];
      if (!e.logistica && o) {
        await api(`/producao/envios/${e.id}/logistica`, { metodo: 'PUT', corpo: { logistica: 'melhor_envio', servico: o } });
        Object.assign(e, { logistica: 'melhor_envio', me_servico_id: o.id, me_servico: o.nome, me_valor: o.preco, me_prazo_dias: o.prazo });
      }
    } catch (err) { COTACOES[e.id] = { erro: err.message }; }
  }));
  if (pendentes.length) { const y = scrollY; desenhar(); scrollTo(0, y); }
}

// (i) ao lado de "Envio": onde levar a caixa de cada transportadora (Configurações › Envios).
function infoPontos() {
  const pontos = Object.entries(L.pontos_postagem || {});
  return `<details style="display: inline-block"><summary title="Onde postar cada transportadora" aria-label="Onde postar cada transportadora" style="list-style: none; cursor: pointer; width: 15px; height: 15px; box-sizing: border-box; border-radius: 50%; border: 1px solid #B8C0CC; color: #8A95A6; background: #FFFFFF; font-size: 10px; font-weight: 700; font-style: italic; font-family: Georgia, serif; display: inline-flex; align-items: center; justify-content: center">i</summary>
    <div style="position: absolute; z-index: 5; left: 0; top: 22px; width: 280px; max-width: 80vw; background: #1E3A5F; color: #FDF9EF; border-radius: 10px; box-shadow: 0 8px 24px rgba(30,58,95,0.25); padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.45">
      ${pontos.length ? pontos.map(([n, p]) => `<div><b>${h(n)}</b><br><span style="color: #D7E2EE">${h(p)}</span></div>`).join('') : '<span style="color: #D7E2EE">Nenhum ponto anotado ainda.</span>'}
      <a href="/painel/config?aba=envios" style="font-size: 12px; color: #F5CE66">Editar em Configurações › Envios</a>
    </div></details>`;
}

function card(e) {
  const feito = FEITO.includes(e.status);
  const s = sel.has(e.id);
  const [stTxt, stCor] = STATUS[e.status] || [e.status, ''];
  const travado = ['enviado', 'entregue'].includes(e.status);
  const chk = (i) => `<label class="lt-chk"><input type="checkbox" data-chk="${h(i.chave)}" data-envio="${e.id}" ${e.checklist[i.chave] ? 'checked' : ''} ${travado ? 'disabled' : ''}>${h(i.item)}</label>`;
  return `<article style="${feito ? 'background: #FFFFFF; border: 2px solid #3E9B6B;' : s ? 'background: #FFFFFF; border: 2px solid #1E3A5F;' : 'background: #FFFFFF; border: 1px solid #ECE6D8;'} border-radius: 16px; overflow: hidden">
    <div style="${feito ? 'background: #EEF7F1;' : 'background: #FAF7EF; border-bottom: 1px solid #F0EBDF;'} padding: 14px 20px; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center">
      <button type="button" role="checkbox" aria-checked="${s}" aria-label="Selecionar ${h(e.codigo)}" data-sel="${e.id}" class="lt-cb" style="${s ? ON : OFFCB}">${s ? OK_SVG : ''}</button>
      <h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 20px">${h(e.codigo)} · ${h(e.assinante)}</h2>
      ${!e.pode_despachar ? `<span style="padding: 3px 10px; border-radius: 6px; font-weight: 600; font-size: 12.5px; background: ${e.financeiro === 'aguardando' ? '#FBEFC9; color: #6B4E00' : '#FDE3D9; color: #9A3A1E'}">${{ aguardando: 'Aguardando pagamento', atraso: 'Pagamento em atraso', recusado: 'Pagamento recusado', estornado: 'Pagamento estornado' }[e.financeiro] || 'Pagamento não confirmado'}${e.vencimento ? ` · vence ${String(e.vencimento).slice(8, 10)}/${String(e.vencimento).slice(5, 7)}` : ''}</span>` : ''}
      ${e.ocorrencia ? `<span style="padding: 3px 10px; border-radius: 6px; font-weight: 600; font-size: 12.5px; background: #FDE3D9; color: #9A3A1E">⚠ ${h(e.ocorrencia)}</span>` : ''}
      <a href="/painel/assinatura?id=${e.assinatura_id}" style="font-size: 13px; color: #4A5D78">${h(e.assinatura)}</a>
      <span style="${urgente(e.prazo) && !feito ? 'background: #FDE3D9; color: #9A3A1E;' : 'background: #F0EBDF; color: #4A5D78;'} padding: 2px 9px; border-radius: 6px; font-size: 12px; font-weight: 600">Prazo ${dm(e.prazo)}</span>
      <span style="flex: 1 1 auto"></span>
      <span style="${stCor} padding: 4px 11px; border-radius: 99px; font-size: 12px; font-weight: 600">${stTxt}</span>
      ${travado ? '' : `<button type="button" data-tirar="${e.id}" title="O envio volta para a fila e entra num próximo lote" style="border: 0; background: transparent; color: #6B7A90; text-decoration: underline; font-family: inherit; font-size: 13px; cursor: pointer; padding: 4px 0">Tirar do lote</button>`}
    </div>
    <div style="padding: 18px 20px 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 24px">
      <div style="display: flex; flex-direction: column; gap: 16px; font-size: 14px">
        <div style="display: flex; flex-direction: column; gap: 6px"><span class="lt-lbl">O que vai na box</span><span style="font-weight: 600">${h(L.box.atividade || L.box.rotulo)}</span>${L.box.capitulo ? `<span style="color: #4A5D78; font-size: 13px">${h(L.box.capitulo)}</span>` : ''}</div>
        <div style="display: flex; flex-direction: column; gap: 6px"><span class="lt-lbl">Membros</span>
          <ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px">
            ${e.membros.map((m) => `<li style="display: flex; align-items: center; gap: 8px"><span aria-hidden="true" style="${COR_PESSOA[m.genero] || COR_PESSOA.nao_informado} width: 22px; height: 22px; flex: 0 0 auto; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center">${PESSOA}</span>${h(m.nome.split(' ')[0])}${m.idade !== null ? `, ${m.idade}` : ''}</li>`).join('')}
          </ul>
        </div>
        <div style="display: flex; flex-direction: column; gap: 6px"><span class="lt-lbl">Importante</span><div style="display: flex; flex-wrap: wrap; gap: 6px">${tags(e, travado)}</div></div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 10px"><span class="lt-lbl">Checklist atividade</span>${L.itens.atividade.map(chk).join('') || '<span style="color: #8A95A6; font-size: 13px">A box não tem checklist. Cadastre em Boxes.</span>'}</div>
      <div style="display: flex; flex-direction: column; gap: 10px"><span class="lt-lbl">Checklist embalagem</span>${L.itens.embalagem.map(chk).join('') || '<span style="color: #8A95A6; font-size: 13px">Sem itens. Cadastre em Configurações.</span>'}</div>
      <div style="display: flex; flex-direction: column; gap: 10px; background: #FAF7EF; border-radius: 12px; padding: 14px">
        <div style="display: flex; align-items: center; gap: 6px; position: relative"><span class="lt-lbl">Envio</span>${infoPontos()}</div>
        <div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 9px; padding: 8px 10px; font-size: 13px; line-height: 1.45; display: flex; gap: 8px; align-items: flex-start">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4A5D78" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: 0 0 auto; margin-top: 2px"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"></path><circle cx="12" cy="10" r="2.5"></circle></svg>
          <span><b>${h(e.endereco.rua || '')}${e.endereco.numero ? `, ${h(e.endereco.numero)}` : ''}${e.endereco.complemento ? `, ${h(e.endereco.complemento)}` : ''}</b><br>${h(e.endereco.bairro || '')} · ${h(e.endereco.cidade || '')}/${h(e.endereco.uf || '')} · <b>CEP ${cep(e.endereco.cep)}</b></span>
        </div>
${painelEnvio(e)}
      </div>
    </div>
  </article>`;
}

function desenhar() {
  const total = L.envios.length;
  const feitos = L.envios.filter((e) => FEITO.includes(e.status)).length;
  const abertos = L.envios.filter((e) => !FEITO.includes(e.status));
  const prazoMin = abertos.length ? abertos.map((e) => String(e.prazo).slice(0, 10)).sort()[0] : null;
  const nSel = L.envios.filter((e) => sel.has(e.id)).length;
  const all = total && nSel === total;
  const some = nSel > 0 && !all;
  main.style.gap = '20px';
  main.style.paddingTop = '24px';
  main.innerHTML = `
    <a href="/painel/fila?aba=lotes" style="font-size: 13px; font-weight: 500; align-self: flex-start">‹ Lotes em andamento</a>
    <div style="display: flex; flex-wrap: wrap; gap: 16px 32px; align-items: flex-end; justify-content: space-between">
      <div style="display: flex; flex-direction: column; gap: 4px">
        <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 32px">Lote ${h(L.codigo)} <span style="color: #6B7A90; font-weight: 500">· ${h(L.box.rotulo)}</span></h1>
        <span style="font-size: 14px; color: #4A5D78">Criado em ${new Date(L.criado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })}${prazoMin ? ` · prazo mais curto ${dm(prazoMin)}` : ''} · o progresso fica salvo</span>
      </div>
      <div style="min-width: 220px; display: flex; flex-direction: column; gap: 6px">
        <span style="font-size: 14px; font-weight: 600">${feitos} de ${total} embalados</span>
        <div role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${feitos}" aria-label="Embalados" style="height: 8px; border-radius: 99px; background: #ECE6D8; overflow: hidden"><div style="width: ${total ? Math.round((feitos / total) * 100) : 0}%; height: 100%; background: #3E9B6B; border-radius: 99px"></div></div>
      </div>
    </div>

    ${L.fechado_em ? `<div role="status" style="background: #E3F2EA; color: #24704B; border-radius: 12px; padding: 10px 14px; font-size: 14px; font-weight: 600">Lote fechado em ${new Date(L.fechado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })}: todos os envios foram despachados. Acompanhe em <a href="/painel/envios">Envios</a>.</div>` : ''}
    <section aria-label="O que separar" style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr))">${resumoHtml(L.resumo, L.box)}</section>

    <div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 12px 16px; display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; justify-content: space-between">
      <div style="display: flex; align-items: center; gap: 12px">
        <button type="button" role="checkbox" aria-checked="${all ? 'true' : some ? 'mixed' : 'false'}" aria-label="Selecionar todos os envios do lote" id="todos" class="lt-cb" style="${all || some ? ON : OFFCB}">${all ? OK_SVG : some ? '<span aria-hidden="true" style="width: 10px; height: 2.5px; background: #FFFFFF; border-radius: 2px"></span>' : ''}</button>
        <span style="font-size: 14px; font-weight: 600">${nSel === 0 ? 'Selecionar todos' : all ? `Todos os ${total} selecionados` : `${nSel} de ${total} selecionados`}</span>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">
        <button type="button" class="lt-btn" id="embalar" aria-disabled="${nSel === 0}">Marcar como embalados</button>
        <button type="button" class="lt-btn" id="pdf-lote" aria-disabled="${nSel === 0}">PDF do lote</button>
        <button type="button" class="lt-btn" id="pdf-fotos" aria-disabled="${nSel === 0}">PDF das fotos</button>
        <button type="button" class="lt-btn" id="gerar-lote" aria-disabled="${nSel === 0}">Gerar etiquetas</button>
        <button type="button" class="lt-btn" id="imprimir-lote" aria-disabled="${nSel === 0}">Imprimir etiquetas</button>
      </div>
    </div>
    <span style="font-size: 13px; color: #6B7A90; margin-top: -10px">Com os checklists e os itens de "Importante" marcados, o envio fica Embalado. "Marcar como embalados" marca tudo dos selecionados de uma vez. "Gerar etiquetas" gera as dos selecionados pela forma escolhida em cada cartão; depois "Imprimir etiquetas". Na impressão você escolhe quantas por folha ou salva em PDF.</span>

    ${L.envios.map(card).join('') || '<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 32px; text-align: center; color: #6B7A90">Este lote não tem envios.</div>'}`;

  $('#todos').onclick = () => { if (all) sel.clear(); else L.envios.forEach((e) => sel.add(e.id)); desenhar(); };
  $$('[data-sel]').forEach((b) => b.onclick = () => { const n = Number(b.dataset.sel); if (sel.has(n)) sel.delete(n); else sel.add(n); desenhar(); });
  const marcar = async (envioId, chave, marcado, redesenhar) => {
    const e = L.envios.find((v) => v.id === envioId);
    const r = await api(`/producao/envios/${e.id}/checklist`, { metodo: 'PUT', corpo: { chave, marcado } });
    e.checklist = r.checklist;
    const virou = r.status !== e.status;
    e.status = r.status;
    if (virou || redesenhar) { const y = scrollY; desenhar(); scrollTo(0, y); }
    if (virou && r.status === 'embalado') avisar(`${e.codigo} embalado`);
  };
  $$('[data-chk]').forEach((x) => x.onchange = async () => {
    try { await marcar(Number(x.dataset.envio), x.dataset.chk, x.checked, false); } catch (err) { x.checked = !x.checked; avisar(err.message, true); }
  });
  $$('[data-imp]').forEach((b) => b.onclick = async () => {
    try { await marcar(Number(b.dataset.envio), b.dataset.imp, b.getAttribute('aria-pressed') !== 'true', true); } catch (err) { avisar(err.message, true); }
  });
  $$('[data-tirar]').forEach((b) => b.onclick = async () => {
    const e = L.envios.find((v) => v.id === Number(b.dataset.tirar));
    if (!(await confirmar(`Tirar ${e.codigo} do lote?`, 'O envio volta para a fila de produção e entra num próximo lote. Os checklists marcados são zerados.', 'Tirar do lote'))) return;
    try {
      const r = await api(`/producao/envios/${e.id}/tirar`, { metodo: 'POST' });
      if (r.lote_apagado) { avisar('Lote vazio apagado'); location.href = '/painel/fila'; return; }
      avisar(`${e.codigo} voltou para a fila`);
      sel.delete(e.id);
      carregar();
    } catch (err) { avisar(err.message, true); }
  });
  const imprimir = (tipo, ids) => window.open(`/painel/imprimir?tipo=${tipo}&lote=${L.id}&envios=${ids.join(',')}`, '_blank');
  const selecionados = () => L.envios.filter((e) => sel.has(e.id)).map((e) => e.id);
  $('#pdf-lote').onclick = () => { const ids = selecionados(); if (ids.length) imprimir('lote', ids); };
  $('#pdf-fotos').onclick = () => { const ids = selecionados(); if (ids.length) imprimir('fotos', ids); };
  // Gerar etiquetas em massa: cada envio pela forma escolhida no cartão (frete do Melhor Envio ou logística própria).
  $('#gerar-lote').onclick = () => {
    const escolhidos = L.envios.filter((e) => sel.has(e.id));
    if (!escolhidos.length) return;
    const embalados = escolhidos.filter((e) => e.status === 'embalado');
    const viaMe = embalados.filter((e) => e.logistica === 'melhor_envio' && e.me_servico_id);
    const semNome = embalados.filter((e) => e.logistica === 'propria' && !(e.entregador || '').trim());
    const propria = embalados.filter((e) => e.logistica === 'propria' && (e.entregador || '').trim());
    const semForma = embalados.filter((e) => !viaMe.includes(e) && e.logistica !== 'propria');
    const faltam = escolhidos.filter((e) => e.status === 'em_producao');
    const total = viaMe.reduce((t, e) => t + Number(e.me_valor || 0), 0);
    const lista = (arr) => arr.map((e) => h(e.codigo)).join(', ');
    const j = abrirJanela({
      titulo: 'Gerar etiquetas',
      conteudo: `<div style="display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.5">
          ${viaMe.length ? `<span><b>${viaMe.length}</b> pelo Melhor Envio: <b>${dinheiro(total)}</b> descontados do saldo da carteira.</span>` : ''}
          ${propria.length ? `<span><b>${propria.length}</b> pela logística própria.</span>` : ''}
          ${semNome.length ? `<span style="color: #9A3A1E">Logística própria sem o nome do motoboy: ${lista(semNome)}. Preencha no cartão do envio; ${semNome.length === 1 ? 'fica' : 'ficam'} de fora agora.</span>` : ''}
          ${semForma.length ? `<span style="color: #9A3A1E">Sem forma de envio escolhida: ${lista(semForma)}. Ficam de fora.</span>` : ''}
          ${faltam.length ? `<span style="color: #9A3A1E">Ainda não embalados: ${lista(faltam)}. Ficam de fora.</span>` : ''}
          <span style="color: #4A5D78; font-size: 13px">Os envios passam para Enviado. Depois, clique em "Imprimir etiquetas".</span>
        </div>`,
      rodape: `<button type="button" class="btn leve" data-fechar>Voltar</button><button type="button" class="btn" id="et-ok" ${viaMe.length + propria.length ? '' : 'disabled'}>Gerar ${viaMe.length + propria.length}</button>`,
    });
    $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));
    $('#et-ok', j.el).onclick = async () => {
      const bt = $('#et-ok', j.el); bt.disabled = true; bt.textContent = 'Gerando…';
      try {
        const r = await api(`/producao/lotes/${L.id}/gerar-etiquetas`, { metodo: 'POST', corpo: { envio_ids: [...viaMe, ...propria].map((e) => e.id) } });
        j.fechar();
        const msg = [`${r.geradas.length} etiqueta(s) gerada(s)`];
        if (r.erros.length) msg.push(`${r.erros.length} com erro: ${r.erros.map((x) => `${x.codigo} (${x.motivo})`).join('; ')}`);
        if (r.lote_fechado) msg.push(`todos os envios do ${L.codigo} foram despachados e o lote fechou`);
        avisar(msg.join(' · '), r.erros.length > 0);
        carregar();
      } catch (err) { bt.disabled = false; bt.textContent = 'Tentar de novo'; avisar(err.message, true); }
    };
  };
  // Imprimir etiquetas: as já geradas entre os selecionados. Logística própria no nosso modelo; Melhor Envio no formato deles.
  $('#imprimir-lote').onclick = () => {
    const escolhidos = L.envios.filter((e) => sel.has(e.id) && ['enviado', 'entregue'].includes(e.status));
    const proprias = escolhidos.filter((e) => e.logistica === 'propria').map((e) => e.id);
    const viaMe = escolhidos.filter((e) => e.logistica === 'melhor_envio').map((e) => e.id);
    if (!sel.size) return;
    if (!proprias.length && !viaMe.length) { avisar('Nenhum dos selecionados tem etiqueta gerada. Use "Gerar etiquetas" antes.', true); return; }
    if (proprias.length) imprimir('etiquetas', proprias);
    if (viaMe.length) {
      const janela = window.open('about:blank', '_blank');
      api('/producao/melhor-envio/imprimir', { metodo: 'POST', corpo: { envio_ids: viaMe } })
        .then((r) => { if (janela) janela.location.href = r.url; }).catch((err) => { if (janela) janela.close(); avisar(err.message, true); });
    }
  };
  $$('[data-imprimir]').forEach((b) => b.onclick = () => imprimir('etiquetas', [Number(b.dataset.imprimir)]));
  $$('[data-propria]').forEach((b) => b.onclick = async () => {
    const e = L.envios.find((v) => v.id === Number(b.dataset.propria));
    try { await api(`/producao/envios/${e.id}/logistica`, { metodo: 'PUT', corpo: { logistica: 'propria', entregador: e.entregador } }); e.logistica = 'propria'; const y = scrollY; desenhar(); scrollTo(0, y); $(`[data-entregador="${e.id}"]`)?.focus(); } catch (err) { avisar(err.message, true); }
  });
  $$('[data-entregador]').forEach((x) => {
    const e = L.envios.find((v) => v.id === Number(x.dataset.entregador));
    x.oninput = () => { e.entregador = x.value; const g = $(`[data-gerar="${e.id}"]`); const ok = e.status === 'embalado' && e.pode_despachar && x.value.trim(); g.setAttribute('aria-disabled', String(!ok)); g.style.cssText = g.style.cssText.replace(/border:[^;]*;|background:[^;]*;|color:[^;]*;|cursor:[^;]*;/g, '') + (ok ? 'border: 0; background: #1E3A5F; color: #FDF9EF; cursor: pointer;' : 'border: 1.5px solid #ECE6D8; background: #FFFFFF; color: #8A95A6; cursor: default;'); };
    x.onchange = () => api(`/producao/envios/${e.id}/logistica`, { metodo: 'PUT', corpo: { logistica: 'propria', entregador: x.value } }).catch((err) => avisar(err.message, true));
  });
  $$('[data-frete]').forEach((b) => b.onclick = async () => {
    const e = L.envios.find((v) => v.id === Number(b.dataset.frete));
    const o = COTACOES[e.id].opcoes.find((x) => x.id === Number(b.dataset.servico));
    try {
      await api(`/producao/envios/${e.id}/logistica`, { metodo: 'PUT', corpo: { logistica: 'melhor_envio', servico: o } });
      Object.assign(e, { logistica: 'melhor_envio', me_servico_id: o.id, me_servico: o.nome, me_valor: o.preco, me_prazo_dias: o.prazo });
      const y = scrollY; desenhar(); scrollTo(0, y);
    } catch (err) { avisar(err.message, true); }
  });
  $$('[data-recotar]').forEach((b) => b.onclick = () => cotarTodos([Number(b.dataset.recotar)]));
  $$('[data-imprimir-me]').forEach((b) => b.onclick = async () => {
    const janela = window.open('about:blank', '_blank');
    try { const r = await api('/producao/melhor-envio/imprimir', { metodo: 'POST', corpo: { envio_ids: [Number(b.dataset.imprimirMe)] } }); if (janela) janela.location.href = r.url; } catch (err) { if (janela) janela.close(); avisar(err.message, true); }
  });
  $$('[data-gerar]').forEach((b) => b.onclick = async () => {
    const e = L.envios.find((v) => v.id === Number(b.dataset.gerar));
    if (b.getAttribute('aria-disabled') === 'true') { if (b.title) avisar(b.title, true); return; }
    if (e.logistica === 'melhor_envio' && !(await confirmar(`Gerar a etiqueta de ${e.codigo} no Melhor Envio?`, `Frete <b>${h(e.me_servico || '')}</b>${e.me_valor ? ` de <b>${dinheiro(e.me_valor)}</b>` : ''}. O valor é descontado do saldo da carteira do Melhor Envio.`, 'Gerar etiqueta'))) return;
    b.setAttribute('aria-disabled', 'true'); b.textContent = 'Gerando…';
    try {
      const r = await api(`/producao/envios/${e.id}/etiqueta`, { metodo: 'POST', corpo: { logistica: e.logistica, entregador: e.entregador } });
      avisar(r.lote_fechado ? `Etiqueta gerada. Todos os envios do ${L.codigo} foram despachados: o lote fechou.` : `Etiqueta de ${e.codigo} gerada. Clique em Imprimir etiqueta.`);
      await carregar();
    } catch (err) { avisar(err.message, true); carregar(); }
  });
  $$('[data-desfazer]').forEach((b) => b.onclick = async () => {
    const e = L.envios.find((v) => v.id === Number(b.dataset.desfazer));
    if (!(await confirmar(`Desfazer a etiqueta de ${e.codigo}?`, 'O envio volta para Embalado e o lote volta para Lotes em andamento.', 'Desfazer'))) return;
    try { await api(`/producao/envios/${e.id}/desfazer-etiqueta`, { metodo: 'POST' }); avisar('Etiqueta desfeita'); carregar(); } catch (err) { avisar(err.message, true); }
  });
  $('#embalar').onclick = async () => {
    const ids = L.envios.filter((e) => sel.has(e.id)).map((e) => e.id);
    if (!ids.length) return;
    if (!(await confirmar(`Marcar ${ids.length === 1 ? '1 envio' : `${ids.length} envios`} como embalados?`, 'Os checklists e os itens de "Importante" dos envios selecionados ficam todos marcados.', 'Marcar como embalados'))) return;
    try { await api(`/producao/lotes/${L.id}/embalar`, { metodo: 'POST', corpo: { envio_ids: ids } }); sel.clear(); avisar('Envios embalados'); carregar(); } catch (err) { avisar(err.message, true); }
  };
}

async function carregar() {
  const y = scrollY;
  L = await api(`/producao/lotes/${id}`);
  document.title = `Lote ${L.codigo} · Painel Faz e Conta`;
  desenhar();
  scrollTo(0, y);
  cotarTodos();
}

carregar().catch((e) => { main.innerHTML = `<p style="color: #9A3A1E">${h(e.message)}</p>`; });
