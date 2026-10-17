import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, dataBR, lerForm } from '/painel/js/core.js';

const main = montarPagina('boxes', 'Boxes');
let aba = 'jornada';
let dados;
const X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

async function carregar() {
  dados = await api('/boxes');
  render();
}

function render() {
  const lista = aba === 'jornada' ? dados.jornada : dados.tematicas;
  main.innerHTML = `<div class="cabeca"><div><h1>Boxes</h1><p class="sub" style="margin:2px 0 0">Editar uma box vale para os próximos envios. O histórico de quem já recebeu não muda.</p></div>
      <button class="btn" id="nova">${aba === 'jornada' ? `Nova box da jornada` : 'Nova box temática'}</button></div>
    ${dados.faltando.map((f) => `<div class="aviso pen" role="alert"><b>Cadastre a Box ${f.numero}:</b> ${f.familias} família(s) recebem essa box na próxima cobrança${f.primeira_data ? `, a primeira em ${dataBR(f.primeira_data)}` : ''}.</div>`).join('')}
    <div class="abas" role="tablist"><button type="button" role="tab" data-aba="jornada" aria-selected="${aba === 'jornada'}">Jornada · ${dados.jornada.length}</button>
      <button type="button" role="tab" data-aba="tematica" aria-selected="${aba === 'tematica'}">Temáticas · ${dados.tematicas.length}</button></div>
    <div class="tabela-wrap"><table class="t" style="min-width:900px"><thead><tr>
      <th>${aba === 'jornada' ? 'Box' : 'Temática'}</th>${aba === 'tematica' ? '<th>Janela de pagamento</th>' : ''}<th>Capítulo da vida</th><th>Atividade</th><th>Checklist</th><th>Caixa</th><th>Envios</th><th></th></tr></thead><tbody>
      ${lista.map((b) => `<tr><td><b>${aba === 'jornada' ? 'Box ' + b.numero : h(b.nome)}</b></td>
        ${aba === 'tematica' ? `<td>${dataBR(b.janela_inicio, true)} a ${dataBR(b.janela_fim, true)}</td>` : ''}
        <td>${h(b.capitulo)}</td><td>${h(b.atividade)}</td><td>${b.checklist.length} itens</td>
        <td class="mini">${b.comprimento_cm ? `${Number(b.comprimento_cm)}×${Number(b.largura_cm)}×${Number(b.altura_cm)} cm · ${Number(b.peso_kg || 0).toLocaleString('pt-BR')} kg + ${Number(b.peso_extra_membro_kg).toLocaleString('pt-BR')}/extra` : '<span class="tag am">sem medidas</span>'}</td>
        <td>${b.envios}</td>
        <td class="acoes"><button class="link" data-ed="${b.id}">Editar</button>${b.envios ? '' : ` <button class="x" data-del="${b.id}" aria-label="Excluir">${X}</button>`}</td></tr>`).join('')
        || `<tr><td colspan="8" class="vazio">Nenhuma box ${aba === 'jornada' ? 'da jornada' : 'temática'} cadastrada.</td></tr>`}
    </tbody></table></div>
    ${aba === 'tematica' ? '<p class="mini" style="margin:0">Quem paga dentro da janela recebe a temática e a jornada pausa naquele mês. A janela deve ter cerca de 1 mês.</p>' : ''}`;
  $$('[data-aba]').forEach((b) => b.onclick = () => { aba = b.dataset.aba; render(); });
  $('#nova').onclick = () => janela({ tipo: aba, numero: dados.proximo_numero });
  $$('[data-ed]').forEach((b) => b.onclick = () => janela([...dados.jornada, ...dados.tematicas].find((x) => x.id == b.dataset.ed)));
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir box?', 'Ela ainda não foi enviada para nenhuma família.', 'Excluir', true))) return;
    try { await api(`/boxes/${b.dataset.del}`, { metodo: 'DELETE' }); carregar(); } catch (e) { avisar(e.message, true); }
  });
}

function janela(b) {
  const tem = b.tipo === 'tematica';
  const n = (v) => (v === null || v === undefined ? '' : String(Number(v)).replace('.', ','));
  const j = abrirJanela({
    titulo: b.id ? 'Editar box' : (tem ? 'Nova box temática' : `Nova box da jornada`), largo: true,
    conteudo: `${tem
      ? `<div class="campos"><label class="campo"><span>Nome</span><input name="nome" value="${h(b.nome || '')}" placeholder="Ex.: Natal 2026"></label>
          <label class="campo"><span>Janela: de</span><input type="date" name="janela_inicio" value="${h(String(b.janela_inicio || '').slice(0, 10))}"></label>
          <label class="campo"><span>até</span><input type="date" name="janela_fim" value="${h(String(b.janela_fim || '').slice(0, 10))}"></label></div>`
      : `<label class="campo" style="max-width:200px"><span>Número na jornada</span><input type="number" min="1" name="numero" value="${h(b.numero || '')}"></label>`}
      <div class="campos"><label class="campo"><span>Capítulo da vida</span><input name="capitulo" value="${h(b.capitulo || '')}" placeholder="Ex.: Quando tudo começou"></label>
        <label class="campo"><span>Atividade</span><input name="atividade" value="${h(b.atividade || '')}" placeholder="Ex.: Pintura em tela"></label></div>
      <label class="campo"><span>Checklist da atividade (um item por linha)</span><textarea name="checklist">${h((b.checklist || []).join('\n'))}</textarea></label>
      <div class="grupo"><span class="titulo">Caixa, para o Melhor Envio</span>
        <div class="campos">
          <label class="campo" style="flex:1 1 110px"><span>Comprimento (cm)</span><input name="comprimento_cm" inputmode="decimal" value="${n(b.comprimento_cm)}"></label>
          <label class="campo" style="flex:1 1 110px"><span>Largura (cm)</span><input name="largura_cm" inputmode="decimal" value="${n(b.largura_cm)}"></label>
          <label class="campo" style="flex:1 1 110px"><span>Altura (cm)</span><input name="altura_cm" inputmode="decimal" value="${n(b.altura_cm)}"></label>
          <label class="campo" style="flex:1 1 130px"><span>Peso com 2 membros (kg)</span><input name="peso_kg" inputmode="decimal" value="${n(b.peso_kg)}"></label>
          <label class="campo" style="flex:1 1 150px"><span>Peso extra por membro extra (kg)</span><input name="peso_extra_membro_kg" inputmode="decimal" value="${n(b.peso_extra_membro_kg)}"></label>
        </div>
        <p class="mini" style="margin:0">Na cotação do frete, o sistema soma o peso extra de cada membro além dos 2.</p></div>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  $('#salvar', j.el).onclick = async () => {
    const d = lerForm(j.el);
    d.tipo = b.tipo;
    d.checklist = d.checklist.split('\n').map((s) => s.trim()).filter(Boolean);
    try {
      const r = await api(b.id ? `/boxes/${b.id}` : '/boxes', { metodo: b.id ? 'PUT' : 'POST', corpo: d });
      j.fechar(); avisar(r.aviso || 'Box salva', !!r.aviso); carregar();
    } catch (err) { avisar(err.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));
