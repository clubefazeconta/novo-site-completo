// Envios: a caminho (atrasados primeiro) e histórico de entregues.
import { api, h, $, $$, montarPagina, avisar, paginacao, debounce, hojeISO } from '/painel/js/core.js';

const main = montarPagina('envios', 'Envios');
const estado = { aba: 'preparo', pagina: 1, busca: '' };
const TH = 'padding: 12px 8px; font-weight: 600';
const TD = 'padding: 12px 8px';
const TAG = 'padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px';
const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '—');
const logistica = (e) => (e.logistica === 'propria' ? 'Logística própria' : e.me_servico || 'Melhor Envio');
const rastreio = (e) => (e.logistica === 'propria' ? h(e.entregador || '—')
  : e.rastreio ? `<a href="https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(e.rastreio)}" target="_blank" rel="noopener">${h(e.rastreio)}</a>` : '—');
function situacao(e) {
  const prev = String(e.previsao_entrega || '').slice(0, 10);
  if (prev && prev < hojeISO()) {
    const dias = Math.round((new Date(`${hojeISO()}T12:00:00Z`) - new Date(`${prev}T12:00:00Z`)) / 864e5);
    return `<span style="${TAG}; background: #FDE3D9; color: #9A3A1E">Atrasado ${dias} dia${dias > 1 ? 's' : ''}</span>`;
  }
  return `<span style="${TAG}; background: #E1EFFB; color: #2A5F8E">Em trânsito</span>`;
}

main.style.gap = '18px';
main.innerHTML = `
  <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Envios</h1>
  <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between">
    <div role="tablist" aria-label="Envios" id="abas" style="display: flex; gap: 4px; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
    <label style="display: flex; align-items: center; gap: 8px; background: #FFFFFF; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 0 12px; min-width: 300px">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>
      <input id="busca" aria-label="Buscar envio" placeholder="Nome, #1031, A1001 ou rastreio" style="flex: 1 1 auto; border: 0; background: transparent; padding: 11px 0; font-family: inherit; font-size: 14px; color: #1E3A5F; outline: none">
    </label>
  </div>
  <div id="tabela"></div>
  <span id="nota" style="font-size: 13px; color: #6B7A90; margin-top: -8px"></span>
  <nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((ev) => { estado.busca = ev.target.value; estado.pagina = 1; carregar(); }));

async function carregar() {
  try {
    const r = await api(`/producao/envios?aba=${estado.aba}&pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}`);
    $('#abas').innerHTML = [['preparo', `Em preparação · ${r.preparo}`], ['caminho', `A caminho · ${r.caminho}`], ['historico', 'Histórico']].map(([id, n]) => `<button type="button" role="tab" aria-selected="${estado.aba === id}" data-aba="${id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 16px; border-radius: 7px; cursor: pointer">${n}</button>`).join('');
    $$('[data-aba]').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.pagina = 1; carregar(); });
    if (estado.aba === 'preparo') return desenharPreparo(r);
    const caminho = estado.aba === 'caminho';
    const cols = caminho ? ['Envio', 'Assinante', 'Assinatura', 'Box', 'Enviado em', 'Logística', 'Rastreio', 'Previsão', 'Situação'] : ['Envio', 'Assinante', 'Assinatura', 'Box', 'Enviado em', 'Entregue em', 'Logística', 'Rastreio'];
    const linhas = r.itens.map((e) => {
      const atrasado = caminho && e.previsao_entrega && String(e.previsao_entrega).slice(0, 10) < hojeISO();
      const base = `<td style="${TD}; padding-left: 14px; font-weight: 600">${h(e.codigo)}</td><td style="${TD}"><a href="/painel/assinante?id=${e.assinante_id}">${h(e.assinante)}</a></td><td style="${TD}"><a href="/painel/assinatura?id=${e.assinatura_id}" style="font-weight: 600">${h(e.assinatura)}</a></td><td style="${TD}">${h(e.box)}</td><td style="${TD}">${dm(e.enviado_em)}</td>`;
      return `<tr style="border-top: 1px solid #F0EBDF${atrasado ? '; background: #FFF6F2' : ''}">${base}${caminho
        ? `<td style="${TD}">${logistica(e)}</td><td style="${TD}">${rastreio(e)}</td><td style="${TD}">${dm(e.previsao_entrega)}</td><td style="${TD}; white-space: nowrap">${situacao(e)}${e.logistica === 'propria' ? ` <button type="button" data-entregue="${e.id}" data-cod="${h(e.codigo)}" style="margin-left: 8px; border: 1px solid #3E9B6B; background: #FFFFFF; color: #24704B; padding: 5px 12px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Entregue</button>` : ''}</td>`
        : `<td style="${TD}">${dm(e.entregue_em)}</td><td style="${TD}">${logistica(e)}</td><td style="${TD}">${rastreio(e)}</td>`}</tr>`;
    }).join('') || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="${cols.length}" style="padding: 28px; text-align: center; color: #6B7A90">${estado.busca ? 'Nenhum envio encontrado.' : caminho ? 'Nenhum envio a caminho.' : 'Nenhum envio entregue ainda.'}</td></tr>`;
    $('#tabela').innerHTML = `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
      <table style="width: 100%; min-width: ${caminho ? 1100 : 1000}px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">${cols.map((c, i) => `<th style="${TH}${i === 0 ? '; padding-left: 14px' : ''}">${c}</th>`).join('')}</tr></thead>
        <tbody>${linhas}</tbody></table></div>`;
    $('#nota').textContent = caminho ? 'Logística própria: o rastreio é o nome escrito no lote, a previsão é 2 dias úteis contados a partir do dia útil seguinte ao envio, e nessa data vira Entregue e passa para o Histórico (ou antes, pelo botão Entregue). Atrasados aparecem primeiro, em destaque.' : '';
    $$('[data-entregue]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { await api(`/producao/envios/${b.dataset.entregue}/entregue`, { metodo: 'POST' }); avisar(`${b.dataset.cod} marcado como entregue`); carregar(); } catch (err) { avisar(err.message, true); b.disabled = false; }
    });
    paginacao($('#pg'), { pagina: estado.pagina, total: r.total, sufixo: caminho ? 'atrasados primeiro' : 'mais recentes primeiro', ir: (n) => { estado.pagina = n; carregar(); } });
  } catch (e) { avisar(e.message, true); }
}

// Em preparação: envios pagos que ainda não saíram (na fila, em produção num lote ou embalados).
const ETAPA = {
  pagamento_confirmado: ['Na fila', 'background: #EDEBE6; color: #55525F;'],
  em_producao: ['Em produção', 'background: #FBEFC9; color: #6B4E00;'],
  embalado: ['Embalado', 'background: #E3F2EA; color: #24704B;'],
};
function desenharPreparo(r) {
  const cols = ['Envio', 'Assinante', 'Assinatura', 'Box', 'Pagamento', 'Prazo', 'Etapa', 'Lote'];
  const linhas = r.itens.map((e) => {
    const p = String(e.prazo || '').slice(0, 10);
    const vencido = p && p < hojeISO();
    const [et, cor] = ETAPA[e.status] || [e.status, ''];
    return `<tr style="border-top: 1px solid #F0EBDF${vencido ? '; background: #FFF6F2' : ''}">
      <td style="${TD}; padding-left: 14px; font-weight: 600">${h(e.codigo)}</td>
      <td style="${TD}"><a href="/painel/assinante?id=${e.assinante_id}">${h(e.assinante)}</a></td>
      <td style="${TD}"><a href="/painel/assinatura?id=${e.assinatura_id}" style="font-weight: 600">${h(e.assinatura)}</a></td>
      <td style="${TD}">${e.box_id ? h(e.box) : `<span style="${TAG}; background: #FDE3D9; color: #9A3A1E">Box ${e.jornada_numero} a definir</span>`}</td>
      <td style="${TD}">${dm(e.pago_em)}</td>
      <td style="${TD}">${vencido ? `<span style="${TAG}; background: #FDE3D9; color: #9A3A1E">Vencido ${dm(p)}</span>` : dm(p)}</td>
      <td style="${TD}"><span style="${TAG}; ${cor}">${et}</span></td>
      <td style="${TD}">${e.lote_id ? `<a href="/painel/lote?id=${e.lote_id}" style="font-weight: 600">${h(e.lote)}</a>` : `<a href="/painel/fila">Fila</a>`}</td>
    </tr>`;
  }).join('') || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="${cols.length}" style="padding: 28px; text-align: center; color: #6B7A90">${estado.busca ? 'Nenhum envio encontrado.' : 'Nenhum envio em preparação.'}</td></tr>`;
  $('#tabela').innerHTML = `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
    <table style="width: 100%; min-width: 1000px; border-collapse: collapse; font-size: 14px">
      <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">${cols.map((c, i) => `<th style="${TH}${i === 0 ? '; padding-left: 14px' : ''}">${c}</th>`).join('')}</tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  $('#nota').textContent = 'Envios pagos que ainda não saíram, do prazo mais curto para o mais longo. A produção é feita na Fila de produção; clique no lote para continuar.';
  paginacao($('#pg'), { pagina: estado.pagina, total: r.total, sufixo: 'prazo mais curto primeiro', ir: (n) => { estado.pagina = n; carregar(); } });
}

carregar();
