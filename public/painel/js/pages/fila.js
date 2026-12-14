// Fila de produção: envios esperando um lote, separados em "Pronta pra envio" (pagamento confirmado) e "Aguardar"; e os lotes em andamento.
import { api, h, $, $$, montarPagina, avisar, hojeISO } from '/painel/js/core.js';

const main = montarPagina('fila', 'Fila de produção');
const estado = { aba: new URLSearchParams(location.search).get('aba') === 'lotes' ? 'lotes' : 'fila', box: 'todas', sel: new Set() };
let FILA = null;
let LOTES = null;

const BOLO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16c2 1.5 4 1.5 7 0s5-1.5 7 0M12 12V8"></path></svg>';
const COR_ANIV = { feminino: 'background: #F9D3DF; color: #8A2E55;', masculino: 'background: #D9EEFB; color: #1E3A5F;', nao_informado: 'background: #E9E6DF; color: #4A4A4A;' };
const TAG_ALERTA = 'background: #FDE3D9; color: #9A3A1E; padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px';
const CHK = 'width: 17px; height: 17px; accent-color: #1E3A5F';

const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '—');
const amanha = () => { const d = new Date(`${hojeISO()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
function prazo(iso) {
  const p = String(iso).slice(0, 10);
  if (p < hojeISO()) return `<span style="${TAG_ALERTA}">Vencido ${dm(p)}</span>`;
  if (p === hojeISO()) return `<span style="${TAG_ALERTA}">Hoje</span>`;
  if (p === amanha()) return `<span style="${TAG_ALERTA}">Amanhã</span>`;
  return dm(p);
}
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

main.style.gap = '18px';
main.innerHTML = `
  <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between">
    <div style="display: flex; flex-direction: column; gap: 2px">
      <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Fila de produção</h1>
      <span id="sub" style="color: #4A5D78; font-size: 14px"></span>
    </div>
    <div id="acoes" style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center"></div>
  </div>
  <div role="tablist" aria-label="Produção" id="abas" style="display: flex; gap: 4px; align-self: flex-start; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
  <div id="conteudo" style="display: flex; flex-direction: column; gap: 18px"><p style="color: #6B7A90">Carregando…</p></div>`;

function abas() {
  const t = [['fila', `Na fila · ${FILA ? FILA.total : '…'}`], ['lotes', `Lotes em andamento · ${LOTES ? LOTES.length : '…'}`]];
  $('#abas').innerHTML = t.map(([id, n]) => `<button type="button" role="tab" aria-selected="${estado.aba === id}" data-aba="${id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 16px; border-radius: 7px; cursor: pointer">${n}</button>`).join('');
  $$('[data-aba]').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; history.replaceState(null, '', estado.aba === 'lotes' ? '?aba=lotes' : location.pathname); desenhar(); });
}

function acoes() {
  const el = $('#acoes');
  if (estado.aba !== 'fila') { el.innerHTML = ''; return; }
  const n = estado.sel.size;
  el.innerHTML = `<span style="font-size: 14px; color: #4A5D78">${n ? plural(n, 'selecionado', 'selecionados') : 'Selecione envios da mesma box'}</span>
    <button type="button" id="criar" ${n ? '' : 'aria-disabled="true"'} style="font-family: inherit; font-weight: 600; font-size: 15px; border: 0; background: ${n ? '#F47C5A' : '#F0EBDF'}; color: ${n ? '#1E3A5F' : '#8A95A6'}; padding: 12px 20px; border-radius: 10px; cursor: ${n ? 'pointer' : 'default'}">Criar lote${n ? ` com ${n}` : ''}</button>`;
  $('#criar').onclick = async () => {
    if (!n) return;
    try {
      const l = await api('/producao/lotes', { metodo: 'POST', corpo: { envio_ids: [...estado.sel] } });
      location.href = `/painel/lote?id=${l.id}`;
    } catch (e) { avisar(e.message, true); }
  };
}

function aniv(a) {
  return `<span style="display: inline-flex; align-items: center; gap: 5px; ${COR_ANIV[a.genero] || COR_ANIV.nao_informado} padding: 2px 9px; border-radius: 6px; font-weight: 600; font-size: 13px; white-space: nowrap">${BOLO}${h(a.nome)}, ${a.idade_atual} ${a.idade_atual === 1 ? 'ano' : 'anos'}</span>`;
}

const PAG = { aguardando: ['Aguardando', '#FBEFC9', '#6B4E00'], atraso: ['Em atraso', '#FDE3D9', '#9A3A1E'], confirmado: ['Confirmado', '#E3F2EA', '#24704B'],
  recusado: ['Recusado', '#FDE3D9', '#9A3A1E'], estornado: ['Estornado', '#EDEBE6', '#9A3A1E'] };
const pagamento = (e) => { const [t, bg, cor] = PAG[e.financeiro] || [e.financeiro, '#EDEBE6', '#55525F']; return `<span style="padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px; white-space: nowrap; background: ${bg}; color: ${cor}">${t}${e.financeiro === 'confirmado' && e.pago_em ? ` ${dm(e.pago_em)}` : ''}</span>`; };

function desenharFila() {
  const c = $('#conteudo');
  if (!FILA.total) {
    c.innerHTML = '<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 32px; text-align: center; color: #6B7A90">Nenhum envio esperando lote. Quando uma mensalidade estiver prevista para os próximos 30 dias, o envio aparece aqui, mesmo antes do pagamento.</div>';
    return;
  }
  const filtros = [{ chave: 'todas', rotulo: 'Todas', n: FILA.total }, ...FILA.boxes];
  const itens = FILA.itens;
  const prontas = itens.filter((e) => e.financeiro === 'confirmado');
  const aguardar = itens.filter((e) => e.financeiro !== 'confirmado');
  const secao = (grupo, titulo, sub, lista, vazio) => `
    <section style="display: flex; flex-direction: column; gap: 10px">
      <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px"><h2 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 22px">${titulo}</h2><span style="font-size: 14px; color: #4A5D78">${plural(lista.length, 'envio', 'envios')} · ${sub}</span></div>
      ${lista.length ? `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
      <table style="width: 100%; min-width: 980px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">
          <th style="padding: 12px 14px; width: 32px"><input type="checkbox" data-todos="${grupo}" aria-label="Selecionar todos de ${titulo}" ${lista.every((e) => estado.sel.has(e.id)) ? 'checked' : ''} style="${CHK}"></th>
          <th style="padding: 12px 8px; font-weight: 600">Prazo</th><th style="padding: 12px 8px; font-weight: 600">Vencimento</th><th style="padding: 12px 8px; font-weight: 600">Pagamento</th><th style="padding: 12px 8px; font-weight: 600">Envio</th>
          <th style="padding: 12px 8px; font-weight: 600">Assinante</th><th style="padding: 12px 8px; font-weight: 600">Membros</th><th style="padding: 12px 8px; font-weight: 600">Box</th><th style="padding: 12px 8px; font-weight: 600">Aniversário</th>
        </tr></thead>
        <tbody>
          ${lista.map((e) => `<tr style="border-top: 1px solid #F0EBDF">
            <td style="padding: 12px 14px"><input type="checkbox" data-sel="${e.id}" aria-label="Selecionar ${h(e.codigo)}" ${estado.sel.has(e.id) ? 'checked' : ''} style="${CHK}"></td>
            <td style="padding: 12px 8px">${prazo(e.prazo)}</td>
            <td style="padding: 12px 8px">${dm(e.vencimento || e.pago_em)}</td>
            <td style="padding: 12px 8px">${pagamento(e)}</td>
            <td style="padding: 12px 8px; font-weight: 600">${h(e.codigo)}</td>
            <td style="padding: 12px 8px"><a href="/painel/assinatura?id=${e.assinatura_id}">${h(e.assinante)}</a></td>
            <td style="padding: 12px 8px">${plural(e.adultos, 'adulto', 'adultos')} · ${plural(e.criancas, 'criança', 'crianças')}</td>
            <td style="padding: 12px 8px">${e.box_id ? h(e.box) : `<span style="${TAG_ALERTA}">Box ${e.jornada_numero} a definir</span>`}${e.diario ? ` · caderno ${h(e.diario.toLowerCase())}` : ''}${e.ocorrencia ? `<div style="font-size: 12.5px; color: #9A3A1E; margin-top: 4px">⚠ ${h(e.ocorrencia)}</div>` : ''}</td>
            <td style="padding: 12px 8px">${e.aniversarios.length ? `<span style="display: flex; flex-wrap: wrap; gap: 4px">${e.aniversarios.map(aniv).join('')}</span>` : '<span style="color: #4A5D78">—</span>'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>` : `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 22px; text-align: center; color: #6B7A90">${vazio}</div>`}
    </section>`;
  c.innerHTML = `
    <div role="group" aria-label="Filtrar pela box" style="display: flex; flex-wrap: wrap; align-self: flex-start; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px">
      ${filtros.map((f) => `<button type="button" data-box="${h(f.chave)}" aria-pressed="${estado.box === f.chave}" style="display: inline-flex; align-items: center; font-family: inherit; font-size: 14px; border: 0; padding: 8px 12px 8px 14px; border-radius: 7px; cursor: pointer; ${estado.box === f.chave ? 'font-weight: 600; background: #1E3A5F; color: #FDF9EF;' : `font-weight: 500; background: transparent; color: ${f.chave === 'definir' ? '#9A3A1E' : '#1E3A5F'};`}">${h(f.rotulo)}<span style="display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; margin-left: 8px; box-sizing: border-box; border-radius: 99px; font-size: 12px; font-weight: 700; ${estado.box === f.chave ? 'background: #FDF9EF; color: #1E3A5F;' : f.chave === 'definir' ? 'background: #FDE3D9; color: #9A3A1E;' : 'background: #F0EBDF; color: #1E3A5F;'}">${f.n}</span></button>`).join('')}
    </div>
    ${estado.box === 'definir' ? '<div role="status" style="background: #FFF3CF; color: #7A5A00; border-radius: 12px; padding: 10px 14px; font-size: 14px">Estes envios ainda não têm box: a box da jornada com esse número não foi cadastrada. Cadastre em <a href="/painel/boxes">Boxes</a> e eles passam para a box certa sozinhos.</div>' : ''}
    ${secao('prontas', 'Pronta pra envio', 'pagamento confirmado', prontas, 'Nenhum envio com pagamento confirmado aqui.')}
    ${secao('aguardar', 'Aguardar', 'pagamento ainda não confirmado (dá para preparar, mas só sai depois do pagamento)', aguardar, 'Nenhum envio aguardando pagamento.')}
    <span style="font-size: 13px; color: #6B7A90; margin-top: -6px">O prazo é a data do pagamento + 5 dias úteis (enquanto não pagou, conta do vencimento). Dá para preparar antes do pagamento, mas a box só sai com o pagamento confirmado. O lote é de uma box só: filtre pela box, selecione e crie o lote.</span>`;
  $$('[data-box]').forEach((b) => b.onclick = () => { estado.box = b.dataset.box; estado.sel.clear(); carregarFila(); });
  $$('[data-sel]').forEach((x) => x.onchange = () => { const id = Number(x.dataset.sel); if (x.checked) estado.sel.add(id); else estado.sel.delete(id); desenhar(); });
  $$('[data-todos]').forEach((x) => x.onchange = (ev) => { (x.dataset.todos === 'prontas' ? prontas : aguardar).forEach((e) => (ev.target.checked ? estado.sel.add(e.id) : estado.sel.delete(e.id))); desenhar(); });
}

function desenharLotes() {
  const c = $('#conteudo');
  if (!LOTES.length) {
    c.innerHTML = '<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 32px; text-align: center; color: #6B7A90">Nenhum lote em andamento.</div>';
    return;
  }
  c.innerHTML = `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px">
      ${LOTES.map((l) => {
        const pct = l.total ? Math.round((l.embalados / l.total) * 100) : 0;
        let alerta = '';
        if (l.prazo_aberto) {
          const p = String(l.prazo_aberto).slice(0, 10);
          if (p < hojeISO()) alerta = 'Prazo vencido';
          else if (p === hojeISO()) alerta = 'Prazo vence hoje';
          else if (p === amanha()) alerta = 'Prazo vence amanhã';
        }
        if (!l.total) {
          return `<div style="color: #1E3A5F; background: #FFFFFF; border: 1px dashed #DCD3BF; border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px"><span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 24px">${h(l.codigo)}</span><span style="font-size: 13px; color: #4A5D78">criado em ${new Date(l.criado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })}</span></div>
          <span style="font-size: 15px; font-weight: 600">${h(l.box)} · lote vazio</span>
          <span style="font-size: 13px; color: #4A5D78">Os envios saíram deste lote. Ele pode ser excluído.</span>
          <button type="button" data-excluir-lote="${l.id}" data-codigo="${h(l.codigo)}" style="align-self: flex-start; border: 1.5px solid #E5684B; background: #FFFFFF; color: #9A3A1E; padding: 8px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Excluir lote</button>
        </div>`;
        }
        return `<a href="/painel/lote?id=${l.id}" style="text-decoration: none; color: #1E3A5F; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px"><span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 24px">${h(l.codigo)}</span><span style="font-size: 13px; color: #4A5D78">criado em ${new Date(l.criado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })}</span></div>
          <span style="font-size: 15px; font-weight: 600">${h(l.box)} · ${plural(l.total, 'envio', 'envios')}</span>
          <div style="display: flex; flex-direction: column; gap: 6px">
            <div role="progressbar" aria-valuemin="0" aria-valuemax="${l.total}" aria-valuenow="${l.embalados}" aria-label="Embalados" style="height: 8px; border-radius: 99px; background: #F0EBDF; overflow: hidden"><div style="width: ${pct}%; height: 100%; background: #3E9B6B; border-radius: 99px"></div></div>
            <span style="font-size: 13px; color: #4A5D78">${l.embalados} de ${l.total} embalados</span>
          </div>
          ${alerta ? `<span style="align-self: flex-start; ${TAG_ALERTA}; padding: 3px 10px">${alerta}</span>` : ''}
        </a>`;
      }).join('')}
    </div>
    <span style="font-size: 13px; color: #6B7A90">Clique num lote para continuar de onde parou. O progresso dos checklists fica salvo.</span>`;
  c.querySelectorAll('[data-excluir-lote]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try {
      await api(`/producao/lotes/${b.dataset.excluirLote}`, { metodo: 'DELETE' });
      avisar(`Lote ${b.dataset.codigo} excluído`);
      LOTES = await api('/producao/lotes');
      desenhar();
    } catch (err) { avisar(err.message, true); b.disabled = false; }
  });
}

function desenhar() {
  abas();
  acoes();
  $('#sub').textContent = estado.aba === 'fila'
    ? (FILA ? `${plural(FILA.itens.filter((e) => e.financeiro === 'confirmado').length, 'envio pronto', 'envios prontos')} pra envio · ${plural(FILA.itens.filter((e) => e.financeiro !== 'confirmado').length, 'aguardando', 'aguardando')} pagamento` : '')
    : 'Clique num lote para continuar de onde parou';
  if (estado.aba === 'fila' && FILA) desenharFila();
  if (estado.aba === 'lotes' && LOTES) desenharLotes();
}

async function carregarFila() {
  FILA = await api(`/producao/fila?box=${encodeURIComponent(estado.box)}`);
  desenhar();
}

Promise.all([api(`/producao/fila?box=todas`), api('/producao/lotes')])
  .then(([f, l]) => { FILA = f; LOTES = l; desenhar(); })
  .catch((e) => avisar(e.message, true));
