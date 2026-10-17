import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, paginacao } from '/painel/js/core.js';

const main = montarPagina('boxes', 'Boxes');
const estado = { aba: 'jornada', pagina: 1 };
let dados;

const X14 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const X16 = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const BTN_EDITAR = 'border: 0; background: transparent; color: #1E3A5F; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer';
const BTN_X = 'width: 34px; height: 34px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle';
const TH = 'padding: 12px 8px; font-weight: 600';
const TD = 'padding: 12px 8px';
const INPUT = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 15px; color: #1E3A5F';
const INPUT_PQ = 'border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F';

const num = (v) => Number(v).toLocaleString('pt-BR');
const dm = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

function caixa(b) {
  if (!b.comprimento_cm || !b.largura_cm || !b.altura_cm) return `<td style="${TD}; color: #9A3A1E; font-weight: 600">Falta caixa</td>`;
  if (!b.peso_kg) return `<td style="${TD}; color: #9A3A1E; font-weight: 600">Falta peso</td>`;
  return `<td style="${TD}">${num(b.comprimento_cm)}×${num(b.largura_cm)}×${num(b.altura_cm)} cm · ${num(b.peso_kg)} kg</td>`;
}
function diasJanela(b) {
  return Math.round((new Date(b.janela_fim + 'T12:00:00') - new Date(b.janela_inicio + 'T12:00:00')) / 86400000) + 1;
}
function statusTematica(b) {
  const t = hoje();
  if (b.janela_fim < t) return '<span style="background: #EDEBE6; color: #55525F; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Encerrada</span>';
  if (b.janela_inicio > t) return '<span style="background: #FBEFC9; color: #6B4E00; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Agendada</span>';
  return '<span style="background: #E3F2EA; color: #24704B; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">Ativa</span>';
}

async function carregar() {
  dados = await api('/boxes');
  render();
}

function render() {
  const ehJ = estado.aba === 'jornada';
  const jornada = [...dados.jornada].sort((a, b) => b.numero - a.numero);
  const pagJ = jornada.slice((estado.pagina - 1) * 10, estado.pagina * 10);
  const falta = dados.faltando[0];
  main.style.gap = '20px';
  main.innerHTML = `
    <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between">
      <div style="display: flex; flex-direction: column; gap: 2px">
        <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Boxes</h1>
        <span style="color: #4A5D78; font-size: 14px">A atividade é surpresa: nada daqui aparece para a família</span>
      </div>
      <button type="button" id="nova" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 12px 20px; border-radius: 10px; font-family: inherit; font-size: 15px; font-weight: 600; cursor: pointer">${ehJ ? 'Nova box da jornada' : 'Nova box temática'}</button>
    </div>

    <div role="tablist" aria-label="Tipo de box" style="display: flex; gap: 4px; align-self: flex-start; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px">
      ${[['jornada', 'Jornada'], ['tematicas', 'Temáticas']].map(([id, n]) => `<button type="button" role="tab" data-aba="${id}" aria-selected="${estado.aba === id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 16px; border-radius: 7px; cursor: pointer">${n}</button>`).join('')}
    </div>

    ${ehJ ? `<div style="display: flex; flex-direction: column; gap: 16px">
        ${falta ? `<div role="status" style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; background: #FDE3D9; color: #7A2E17; border-radius: 12px; padding: 14px 18px">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"></path><path d="M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg>
          <span style="flex: 1 1 320px; font-size: 14px"><b>Cadastre a Box ${falta.numero}.</b> ${falta.primeira_data ? `A primeira família chega nela no pagamento de ${dm(falta.primeira_data)}.` : `${falta.familias} família(s) chegam nela na próxima cobrança.`}</span>
          <button type="button" id="cadfalta" style="border: 0; background: #7A2E17; color: #FFFFFF; padding: 9px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Cadastrar Box ${falta.numero}</button>
        </div>` : ''}
        <div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
          <table style="width: 100%; min-width: 980px; border-collapse: collapse; font-size: 14px">
            <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">
              <th style="padding: 12px 14px; font-weight: 600">Box</th><th style="${TH}">Capítulo da vida</th><th style="${TH}">Atividade</th><th style="${TH}">Checklist</th><th style="${TH}">Caixa</th><th style="${TH}">Famílias que receberam</th><th style="${TH}; text-align: right">Ações</th>
            </tr></thead>
            <tbody>
              ${pagJ.map((b) => `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px 14px; font-weight: 600">Box ${b.numero}</td><td style="${TD}">${h(b.capitulo)}</td><td style="${TD}">${h(b.atividade)}</td><td style="${TD}">${b.checklist.length} ${b.checklist.length === 1 ? 'item' : 'itens'}</td>${caixa(b)}<td style="${TD}">${b.envios}</td>
                <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${b.id}" style="${BTN_EDITAR}">Editar</button>${b.envios ? '' : `<button type="button" data-del="${b.id}" aria-label="Excluir Box ${b.numero}" title="Excluir" style="${BTN_X}">${X16}</button>`}</td></tr>`).join('')
                || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="7" style="padding: 28px; text-align: center; color: #6B7A90">Nenhuma box da jornada cadastrada.</td></tr>`}
            </tbody>
          </table>
        </div>
        <nav id="pg"></nav>
        <span style="font-size: 13px; color: #6B7A90">O X só aparece em box que nenhuma família recebeu.</span>
      </div>`
    : `<div style="display: flex; flex-direction: column; gap: 16px">
        <div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
          <table style="width: 100%; min-width: 980px; border-collapse: collapse; font-size: 14px">
            <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">
              <th style="padding: 12px 14px; font-weight: 600">Box temática</th><th style="${TH}">Capítulo e atividade</th><th style="${TH}">Janela de pagamento</th><th style="${TH}">Caixa</th><th style="${TH}">Status</th><th style="${TH}; text-align: right">Ações</th>
            </tr></thead>
            <tbody>
              ${dados.tematicas.map((b) => { const d = diasJanela(b); const ok = d >= 28 && d <= 31; return `<tr style="border-top: 1px solid #F0EBDF"><td style="padding: 12px 14px; font-weight: 600">${h(b.nome)}</td><td style="${TD}">${h(b.capitulo)} · ${h(b.atividade)}</td>
                <td style="${TD}">${dm(b.janela_inicio)} a ${dm(b.janela_fim)} ${ok ? `<span style="color: #6B7A90">· ${d} dias</span>` : `<span style="color: #9A3A1E; font-weight: 600">· ${d} dias, ${d < 28 ? 'curta' : 'longa'} demais</span>`}</td>${caixa(b)}<td style="${TD}">${statusTematica(b)}</td>
                <td style="padding: 8px; text-align: right; white-space: nowrap"><button type="button" data-ed="${b.id}" style="${BTN_EDITAR}">Editar</button>${b.envios ? '' : `<button type="button" data-del="${b.id}" aria-label="Excluir ${h(b.nome)}" title="Excluir" style="${BTN_X}">${X16}</button>`}</td></tr>`; }).join('')
                || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="6" style="padding: 28px; text-align: center; color: #6B7A90">Nenhuma box temática cadastrada.</td></tr>`}
            </tbody>
          </table>
        </div>
        <span style="font-size: 13px; color: #6B7A90">Quem paga dentro da janela recebe a temática, e a jornada pausa naquele mês. A janela deve ter cerca de 1 mês para cada família cair nela exatamente uma vez.</span>
      </div>`}`;

  if (ehJ) paginacao($('#pg'), { pagina: estado.pagina, total: jornada.length, sufixo: 'da box mais nova para a mais antiga', ir: (p) => { estado.pagina = p; render(); } });
  $$('[data-aba]').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.pagina = 1; render(); });
  $('#nova').onclick = () => janela(ehJ ? { tipo: 'jornada', numero: dados.proximo_numero } : { tipo: 'tematica' });
  $('#cadfalta')?.addEventListener('click', () => janela({ tipo: 'jornada', numero: dados.proximo_numero }));
  $$('[data-ed]').forEach((b) => b.onclick = () => janela([...dados.jornada, ...dados.tematicas].find((x) => x.id == b.dataset.ed)));
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir box?', 'Ela ainda não foi enviada para nenhuma família.', 'Excluir', true))) return;
    try { await api(`/boxes/${b.dataset.del}`, { metodo: 'DELETE' }); avisar('Box excluída'); carregar(); } catch (e) { avisar(e.message, true); }
  });
}

function janela(b) {
  const tem = b.tipo === 'tematica';
  const n = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)).replace('.', ','));
  let itens = (b.checklist || []).slice();
  if (!itens.length) itens = [''];
  const titulo = b.id ? 'Editar box' : tem ? 'Nova box temática' : 'Nova box da jornada';
  const j = abrirJanela({
    titulo,
    conteudo: `
      ${tem ? `<div style="display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; flex-direction: column; gap: 6px"><label for="bx-nome" style="font-size: 14px; font-weight: 600">Nome da temática</label><input id="bx-nome" name="nome" value="${h(b.nome || '')}" placeholder="Ex: Natal 2026" style="${INPUT}"></div>
          <div style="display: flex; flex-wrap: wrap; gap: 12px">
            <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 6px"><label for="bx-ini" style="font-size: 14px; font-weight: 600">Pagamentos a partir de</label><input id="bx-ini" name="janela_inicio" type="date" value="${h(String(b.janela_inicio || '').slice(0, 10))}" style="${INPUT}; padding: 11px 14px"></div>
            <div style="flex: 1 1 180px; display: flex; flex-direction: column; gap: 6px"><label for="bx-fim" style="font-size: 14px; font-weight: 600">até</label><input id="bx-fim" name="janela_fim" type="date" value="${h(String(b.janela_fim || '').slice(0, 10))}" style="${INPUT}; padding: 11px 14px"></div>
          </div>
          <span id="janela-info" style="font-size: 12px; font-weight: 600"></span>
        </div>`
      : `<div style="display: flex; align-items: center; gap: 10px; background: #FAF7EF; border-radius: 10px; padding: 12px 14px; font-size: 14px"><b>Box ${h(b.numero)}</b><span style="color: #6B7A90">· o número segue a sequência da jornada</span></div>`}

      <div style="display: flex; flex-wrap: wrap; gap: 12px">
        <div style="flex: 1 1 240px; display: flex; flex-direction: column; gap: 6px"><label for="bx-cap" style="font-size: 14px; font-weight: 600">Capítulo da vida</label><input id="bx-cap" name="capitulo" value="${h(b.capitulo || '')}" placeholder="Ex: Meu brinquedo de infância" style="${INPUT}"></div>
        <div style="flex: 1 1 240px; display: flex; flex-direction: column; gap: 6px"><label for="bx-atv" style="font-size: 14px; font-weight: 600">Atividade</label><input id="bx-atv" name="atividade" value="${h(b.atividade || '')}" placeholder="Ex: Garrafa sensorial" style="${INPUT}"></div>
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px">
        <span style="font-size: 14px; font-weight: 600">Checklist da atividade</span>
        <span style="font-size: 12px; color: #6B7A90">O que vai na caixa desta box. O checklist de embalagem é o mesmo para todas e fica em Configurações.</span>
        <div id="itens" style="display: flex; flex-direction: column; gap: 8px"></div>
        <button type="button" id="additem" style="align-self: flex-start; border: 1px dashed #DCD3BF; background: #FAF7EF; color: #1E3A5F; padding: 9px 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">+ Adicionar item</button>
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px">
        <span style="font-size: 14px; font-weight: 600">Caixa, para o Melhor Envio</span>
        <span style="font-size: 12px; color: #6B7A90; margin-top: -4px">Ex.: família com 4 membros = 0,8 + 2 × 0,15 = 1,1 kg na cotação do frete.</span>
        <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end">
          <div style="flex: 1 1 110px; display: flex; flex-direction: column; gap: 4px"><label for="bx-c" style="font-size: 12px; color: #4A5D78">Comprimento (cm)</label><input id="bx-c" name="comprimento_cm" inputmode="decimal" value="${n(b.comprimento_cm)}" style="${INPUT_PQ}"></div>
          <div style="flex: 1 1 110px; display: flex; flex-direction: column; gap: 4px"><label for="bx-l" style="font-size: 12px; color: #4A5D78">Largura (cm)</label><input id="bx-l" name="largura_cm" inputmode="decimal" value="${n(b.largura_cm)}" style="${INPUT_PQ}"></div>
          <div style="flex: 1 1 110px; display: flex; flex-direction: column; gap: 4px"><label for="bx-a" style="font-size: 12px; color: #4A5D78">Altura (cm)</label><input id="bx-a" name="altura_cm" inputmode="decimal" value="${n(b.altura_cm)}" style="${INPUT_PQ}"></div>
          <div style="flex: 1 1 110px; display: flex; flex-direction: column; gap: 4px"><label for="bx-p" style="font-size: 12px; color: #4A5D78">Peso com 2 membros (kg)</label><input id="bx-p" name="peso_kg" inputmode="decimal" value="${n(b.peso_kg)}" style="${INPUT_PQ}"></div>
          <div style="flex: 1 1 130px; display: flex; flex-direction: column; gap: 4px"><label for="bx-pe" style="font-size: 12px; color: #4A5D78">Peso extra por membro extra (kg)</label><input id="bx-pe" name="peso_extra_membro_kg" inputmode="decimal" value="${n(b.peso_extra_membro_kg)}" style="${INPUT_PQ}"></div>
        </div>
      </div>`,
    rodape: `<button type="button" data-fechar style="border: 1px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 500; cursor: pointer">Cancelar</button>
      <button type="button" id="salvar" style="border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">${b.id ? 'Salvar alterações' : 'Criar box'}</button>`,
  });
  $$('[data-fechar]', j.el).forEach((x) => x.addEventListener('click', j.fechar));

  const desenharItens = () => {
    $('#itens', j.el).innerHTML = itens.map((it, i) => `<div style="display: flex; gap: 8px; align-items: center"><span aria-hidden="true" style="color: #A39B88">⋮⋮</span>
      <input data-item="${i}" aria-label="Item ${i + 1} do checklist" value="${h(it)}" placeholder="Item da atividade" style="flex: 1 1 auto; min-width: 0; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; color: #1E3A5F">
      <button type="button" data-rm="${i}" aria-label="Remover item ${i + 1}" style="width: 36px; height: 36px; border: 0; background: transparent; color: #9A3A1E; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center">${X14}</button></div>`).join('');
    $$('[data-item]', j.el).forEach((el) => el.oninput = () => { itens[el.dataset.item] = el.value; });
    $$('[data-rm]', j.el).forEach((el) => el.onclick = () => { itens.splice(Number(el.dataset.rm), 1); desenharItens(); });
  };
  desenharItens();
  $('#additem', j.el).onclick = () => { itens.push(''); desenharItens(); $$('[data-item]', j.el).pop().focus(); };

  if (tem) {
    const info = () => {
      const ini = $('#bx-ini', j.el).value, fim = $('#bx-fim', j.el).value, el = $('#janela-info', j.el);
      if (!ini || !fim) { el.textContent = ''; return; }
      const d = Math.round((new Date(fim + 'T12:00:00') - new Date(ini + 'T12:00:00')) / 86400000) + 1;
      const ok = d >= 28 && d <= 31;
      el.style.color = ok ? '#24704B' : '#9A3A1E';
      el.textContent = ok ? `Janela de ${d} dias · cada família cai nela uma vez` : `Janela de ${d} dias · com cerca de 1 mês, cada família cai nela exatamente uma vez`;
    };
    $('#bx-ini', j.el).oninput = info; $('#bx-fim', j.el).oninput = info; info();
  }

  $('#salvar', j.el).onclick = async () => {
    const d = {};
    $$('[name]', j.el).forEach((el) => { d[el.name] = el.value; });
    d.tipo = b.tipo;
    if (!tem) d.numero = b.numero;
    d.checklist = itens.map((s) => s.trim()).filter(Boolean);
    try {
      const r = await api(b.id ? `/boxes/${b.id}` : '/boxes', { metodo: b.id ? 'PUT' : 'POST', corpo: d });
      j.fechar(); avisar(r.aviso || (b.id ? 'Box salva' : 'Box criada'), !!r.aviso); carregar();
    } catch (err) { avisar(err.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));
