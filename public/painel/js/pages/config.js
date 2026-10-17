import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, paginacao, dinheiro, dataBR, enviarImagem, lerForm, copiar } from '/painel/js/core.js';

const main = montarPagina('config', 'Configurações');
const ABAS = [
  ['precos', 'Preços'], ['cores', 'Cores do diário'], ['promocoes', 'Promoções'], ['cupons', 'Cupons'],
  ['comissoes', 'Comissões'], ['pesquisa', 'Pesquisa'], ['embalagem', 'Embalagem'], ['emails', 'E-mails'],
];
let aba = new URLSearchParams(location.search).get('aba') || 'precos';

main.innerHTML = `<h1>Configurações</h1>
  <div class="abas" role="tablist" aria-label="Seções">${ABAS.map(([id, n]) => `<button type="button" role="tab" data-aba="${id}">${n}</button>`).join('')}</div>
  <section id="conteudo" class="grupo"></section>`;
const conteudo = $('#conteudo');
$$('[data-aba]').forEach((b) => b.addEventListener('click', () => { aba = b.dataset.aba; history.replaceState(null, '', `?aba=${aba}`); render(); }));

function render() {
  $$('[data-aba]').forEach((b) => b.setAttribute('aria-selected', b.dataset.aba === aba ? 'true' : 'false'));
  conteudo.innerHTML = '<p class="carregando">Carregando…</p>';
  ({ precos, cores, promocoes, cupons, comissoes, pesquisa, embalagem, emails })[aba]().catch((e) => avisar(e.message, true));
}

const X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const statusTag = (s) => ({ ativa: '<span class="tag ok">Ativa</span>', ativo: '<span class="tag ok">Ativo</span>', agendada: '<span class="tag am">Agendada</span>', encerrada: '<span class="tag off">Encerrada</span>', encerrado: '<span class="tag off">Encerrado</span>' }[s] || s);

// ---------- Preços ----------
async function precos() {
  const p = await api('/config/precos');
  conteudo.innerHTML = `<form class="card" id="fp" style="max-width: 640px">
      <h2>Preços</h2>
      <div class="campos">
        <label class="campo"><span>Plano mensal (2 membros inclusos), R$</span><input name="preco_plano" inputmode="decimal" value="${h(p.preco_plano || '')}"></label>
        <label class="campo"><span>Cada membro extra, R$/mês</span><input name="valor_membro_extra" inputmode="decimal" value="${h(p.valor_membro_extra)}"></label>
      </div>
      <p class="mini" style="margin:0">Mudar o preço vale só para novas assinaturas. Quem já assina mantém o valor que tem. Membro extra incluído depois entra pelo valor atual.</p>
      <button class="btn" style="align-self:flex-end">Salvar preços</button></form>`;
  $('#fp').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/config/precos', { metodo: 'PUT', corpo: lerForm(e.target) }); avisar('Preços salvos'); } catch (err) { avisar(err.message, true); }
  });
}

// ---------- Cores ----------
async function cores() {
  const lista = await api('/config/cores');
  conteudo.innerHTML = `<div class="barra"><div><h2>Cores do diário</h2><p class="mini" style="margin:4px 0 0">A foto aparece no carrinho quando a família escolhe a cor.</p></div>
      <button class="btn" id="nova">Nova cor</button></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px">
      ${lista.map((c) => `<div class="card" style="padding:14px;gap:10px">
          <div style="aspect-ratio:4/3;border-radius:10px;background:${h(c.hex)};overflow:hidden;display:flex;align-items:center;justify-content:center">${c.foto_id ? `<img src="/arquivos/${c.foto_id}" alt="Diário ${h(c.nome)}" style="width:100%;height:100%;object-fit:cover">` : '<span class="mini" style="color:#1E3A5F">sem foto</span>'}</div>
          <div style="display:flex;align-items:center;gap:8px"><span class="ponto" style="background:${h(c.hex)};width:14px;height:14px;border:1px solid #0002"></span><b style="flex:1">${h(c.nome)}</b>${c.ativa ? '' : '<span class="tag off">Inativa</span>'}</div>
          <div class="mini">${c.usos} família(s) escolheram</div>
          <div style="display:flex;justify-content:space-between"><button class="link" data-ed="${c.id}">Editar</button>${c.usos ? '' : `<button class="x" data-del="${c.id}" aria-label="Excluir ${h(c.nome)}">${X}</button>`}</div>
        </div>`).join('') || '<p class="vazio">Nenhuma cor cadastrada.</p>'}
    </div>`;
  $('#nova').onclick = () => janelaCor();
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaCor(lista.find((c) => c.id == b.dataset.ed)));
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir cor?', 'A cor sai do carrinho e da lista.', 'Excluir', true))) return;
    try { await api(`/config/cores/${b.dataset.del}`, { metodo: 'DELETE' }); cores(); } catch (e) { avisar(e.message, true); }
  });
}
function janelaCor(c = {}) {
  let fotoId = c.foto_id || null;
  const j = abrirJanela({
    titulo: c.id ? 'Editar cor' : 'Nova cor',
    conteudo: `<div class="campos">
        <label class="campo"><span>Nome</span><input name="nome" value="${h(c.nome || '')}" placeholder="Ex.: Azul celeste"></label>
        <label class="campo" style="flex:0 0 140px"><span>Cor</span><input type="color" name="hex" value="${h(c.hex || '#8CC9F0')}" style="height:44px;padding:4px"></label></div>
      <div class="campo"><span>Foto do diário nessa cor</span>
        <div id="prev" style="aspect-ratio:4/3;max-width:260px;border-radius:10px;background:#FAF7EF;border:1px dashed #DCD3BF;overflow:hidden;display:flex;align-items:center;justify-content:center">${fotoId ? `<img src="/arquivos/${fotoId}" alt="" style="width:100%;height:100%;object-fit:cover">` : '<span class="mini">sem foto</span>'}</div>
        <input type="file" accept="image/*" id="foto"></div>
      <label class="check"><input type="checkbox" name="ativa" ${c.ativa === false ? '' : 'checked'}> Aparece no carrinho</label>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  $('#foto', j.el).onchange = async (e) => {
    try {
      const r = await enviarImagem(e.target.files[0]);
      fotoId = r.id;
      $('#prev', j.el).innerHTML = `<img src="${r.url}" alt="" style="width:100%;height:100%;object-fit:cover">`;
    } catch (err) { avisar(err.message, true); }
  };
  $('#salvar', j.el).onclick = async () => {
    const d = lerForm(j.el);
    try {
      await api(c.id ? `/config/cores/${c.id}` : '/config/cores', { metodo: c.id ? 'PUT' : 'POST', corpo: { ...d, foto_id: fotoId } });
      j.fechar(); avisar('Cor salva'); cores();
    } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Promoções ----------
let pgPromo = 1;
const TIPO_PROMO = { membro_gratis: 'Membro extra grátis', desconto_valor: 'Desconto em R$', desconto_percentual: 'Desconto em %', brinde: 'Brinde' };
function descPromo(p) {
  if (p.tipo === 'membro_gratis') return `${p.qtd_membros} membro(s) extra grátis`;
  if (p.tipo === 'desconto_valor') return `${dinheiro(p.valor)} de desconto`;
  if (p.tipo === 'desconto_percentual') return `${Number(p.valor)}% de desconto`;
  return `Brinde: ${h(p.brinde_frase)}`;
}
async function promocoes() {
  const r = await api(`/config/promocoes?pagina=${pgPromo}`);
  conteudo.innerHTML = `<div class="barra"><div><h2>Promoções</h2><p class="mini" style="margin:4px 0 0">Somam com cupom; a promoção é aplicada antes.</p></div><button class="btn" id="nova">Nova promoção</button></div>
    <div class="tabela-wrap"><table class="t" style="min-width:900px"><thead><tr><th>Nome</th><th>O que dá</th><th>Vale para</th><th>Período</th><th>Usos</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.itens.map((p) => `<tr><td><b>${h(p.nome)}</b></td><td>${descPromo(p)}</td><td>${p.aplica_em === 'todas' ? 'Todas as mensalidades' : 'Primeiro mês'}</td>
        <td>${dataBR(p.inicio, true)} – ${p.fim ? dataBR(p.fim, true) : 'sem fim'}</td><td>${p.usos}</td><td>${statusTag(p.status)}</td>
        <td class="acoes"><button class="link" data-ed="${p.id}">Editar</button>${p.status !== 'encerrada' ? ` <button class="link" data-enc="${p.id}">Encerrar</button>` : ''}${p.usos ? '' : ` <button class="x" data-del="${p.id}" aria-label="Excluir">${X}</button>`}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhuma promoção.</td></tr>'}
    </tbody></table></div><nav id="pg"></nav>`;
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
  const j = abrirJanela({
    titulo: p.id ? 'Editar promoção' : 'Nova promoção',
    subtitulo: p.id ? 'Editar vale daqui pra frente. Nada muda para quem já assinou.' : '',
    conteudo: `<label class="campo"><span>Nome</span><input name="nome" value="${h(p.nome || '')}" placeholder="Ex.: Lançamento"></label>
      <label class="campo"><span>Tipo</span><select name="tipo">${Object.entries(TIPO_PROMO).map(([v, n]) => `<option value="${v}"${p.tipo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="campos" id="cv"><label class="campo" data-t="desconto_valor desconto_percentual"><span>Valor do desconto</span><input name="valor" inputmode="decimal" value="${h(p.valor ?? '')}"></label>
        <label class="campo" data-t="membro_gratis"><span>Quantos membros extras grátis</span><input name="qtd_membros" type="number" min="1" value="${h(p.qtd_membros ?? 1)}"></label></div>
      <div data-t="brinde" class="grupo"><label class="campo"><span>Frase do brinde (aparece no site)</span><input name="brinde_frase" value="${h(p.brinde_frase || '')}"></label>
        <div class="campo"><span>Imagem do brinde</span><div id="pimg">${imgId ? `<img src="/arquivos/${imgId}" alt="" style="max-width:160px;border-radius:8px">` : ''}</div><input type="file" accept="image/*" id="img"></div></div>
      <div class="campos"><label class="campo"><span>Começa em</span><input type="date" name="inicio" value="${h(String(p.inicio || '').slice(0, 10))}"></label>
        <label class="campo"><span>Termina em (opcional)</span><input type="date" name="fim" value="${h(String(p.fim || '').slice(0, 10))}"></label></div>
      <div class="campo"><span>Vale para</span><div style="display:flex;gap:18px">
        <label class="check"><input type="radio" name="aplica_em" value="primeiro_mes" ${p.aplica_em !== 'todas' ? 'checked' : ''}> Primeiro mês</label>
        <label class="check"><input type="radio" name="aplica_em" value="todas" ${p.aplica_em === 'todas' ? 'checked' : ''}> Todas as mensalidades</label></div></div>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  const sel = $('[name=tipo]', j.el);
  const vis = () => $$('[data-t]', j.el).forEach((el) => { el.hidden = !el.dataset.t.split(' ').includes(sel.value); });
  sel.onchange = vis; vis();
  $('#img', j.el).onchange = async (e) => {
    try { const r = await enviarImagem(e.target.files[0]); imgId = r.id; $('#pimg', j.el).innerHTML = `<img src="${r.url}" alt="" style="max-width:160px;border-radius:8px">`; } catch (err) { avisar(err.message, true); }
  };
  $('#salvar', j.el).onclick = async () => {
    try {
      await api(p.id ? `/config/promocoes/${p.id}` : '/config/promocoes', { metodo: p.id ? 'PUT' : 'POST', corpo: { ...lerForm(j.el), brinde_imagem_id: imgId } });
      j.fechar(); avisar('Promoção salva'); promocoes();
    } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Cupons ----------
let pgCupom = 1;
async function cupons() {
  const [r, parceiros] = await Promise.all([api(`/config/cupons?pagina=${pgCupom}`), api('/parceiros?pagina=1&todos=1')]);
  conteudo.innerHTML = `<div class="barra"><div><h2>Cupons</h2><p class="mini" style="margin:4px 0 0">Um cupom por parceiro. Cupom interno não tem comissão (ex.: tráfego pago).</p></div><button class="btn" id="novo">Novo cupom</button></div>
    <div class="tabela-wrap"><table class="t" style="min-width:980px"><thead><tr><th>Código</th><th>Dono</th><th>Desconto</th><th>Vale para</th><th>Usos</th><th>Validade</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.itens.map((c) => `<tr><td><b class="mono" style="font-size:13px;color:#1E3A5F">${h(c.codigo)}</b></td><td>${c.parceiro_nome ? h(c.parceiro_nome) : 'Interno'}</td>
        <td>${c.tipo_desconto === 'percentual' ? Number(c.valor) + '%' : dinheiro(c.valor)}</td><td>${c.aplica_em === 'todas' ? 'Todas' : 'Primeiro mês'}</td>
        <td>${c.usos}${c.limite_usos ? ' / ' + c.limite_usos : ''}</td><td>${c.validade ? dataBR(c.validade, true) : '—'}</td><td>${statusTag(c.status)}</td>
        <td class="acoes"><button class="link" data-link="${h(c.codigo)}">Copiar link</button> <button class="link" data-ed="${c.id}">Editar</button>${c.status !== 'encerrado' ? ` <button class="link" data-enc="${c.id}">Encerrar</button>` : ''}${c.usos ? '' : ` <button class="x" data-del="${c.id}" aria-label="Excluir">${X}</button>`}</td></tr>`).join('') || '<tr><td colspan="8" class="vazio">Nenhum cupom.</td></tr>'}
    </tbody></table></div><nav id="pg"></nav>`;
  paginacao($('#pg'), { pagina: pgCupom, total: r.total, ir: (p) => { pgCupom = p; cupons(); } });
  $('#novo').onclick = () => janelaCupom({}, parceiros.itens);
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaCupom(r.itens.find((c) => c.id == b.dataset.ed), parceiros.itens));
  $$('[data-link]').forEach((b) => b.onclick = () => copiar(`${location.origin}/?cupom=${encodeURIComponent(b.dataset.link)}`, 'Link com o cupom copiado'));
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
  const j = abrirJanela({
    titulo: c.id ? 'Editar cupom' : 'Novo cupom',
    subtitulo: c.id ? 'Editar vale daqui pra frente. Nada muda para quem já assinou.' : '',
    conteudo: `<div class="campos"><label class="campo"><span>Código</span><input name="codigo" value="${h(c.codigo || '')}" style="text-transform:uppercase"></label>
        <label class="campo"><span>Dono</span><select name="parceiro_id"><option value="">Interno (sem comissão)</option>${parceiros.map((p) => `<option value="${p.id}"${c.parceiro_id == p.id ? ' selected' : ''}>${h(p.nome)}</option>`).join('')}</select></label></div>
      <div class="campos"><label class="campo"><span>Desconto em</span><select name="tipo_desconto"><option value="percentual"${c.tipo_desconto !== 'valor' ? ' selected' : ''}>%</option><option value="valor"${c.tipo_desconto === 'valor' ? ' selected' : ''}>R$</option></select></label>
        <label class="campo"><span>Valor</span><input name="valor" inputmode="decimal" value="${h(c.valor ?? '')}"></label></div>
      <div class="campos"><label class="campo"><span>Limite de usos (opcional)</span><input name="limite_usos" type="number" min="1" value="${h(c.limite_usos ?? '')}"></label>
        <label class="campo"><span>Validade (opcional)</span><input type="date" name="validade" value="${h(String(c.validade || '').slice(0, 10))}"></label></div>
      <div class="campo"><span>Vale para</span><div style="display:flex;gap:18px">
        <label class="check"><input type="radio" name="aplica_em" value="primeiro_mes" ${c.aplica_em !== 'todas' ? 'checked' : ''}> Primeiro mês</label>
        <label class="check"><input type="radio" name="aplica_em" value="todas" ${c.aplica_em === 'todas' ? 'checked' : ''}> Todas as mensalidades</label></div></div>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  $('#salvar', j.el).onclick = async () => {
    try {
      await api(c.id ? `/config/cupons/${c.id}` : '/config/cupons', { metodo: c.id ? 'PUT' : 'POST', corpo: lerForm(j.el) });
      j.fechar(); avisar('Cupom salvo'); cupons();
    } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Comissões ----------
async function comissoes() {
  const c = await api('/config/comissoes');
  const NOMES = { parceiro: 'Parceiro', embaixador1: 'Embaixador 1', embaixador2: 'Embaixador 2' };
  conteudo.innerHTML = `<form class="card" id="fc" style="max-width:720px"><h2>Comissões</h2>
      ${Object.entries(NOMES).map(([k, n]) => `<div class="campos" style="align-items:flex-end"><b style="flex:0 0 130px;padding-bottom:12px">${n}</b>
        <label class="campo" style="flex:0 0 120px"><span>Percentual</span><input name="${k}_pct" inputmode="decimal" value="${h(c[k]?.percentual ?? '')}"></label>
        <label class="campo"><span>De quais mensalidades</span><select name="${k}_regra"><option value="primeira"${c[k]?.regra === 'primeira' ? ' selected' : ''}>Só a primeira</option><option value="todas"${c[k]?.regra === 'todas' ? ' selected' : ''}>Todas as pagas</option></select></label></div>`).join('')}
      <p class="mini" style="margin:0">A comissão sai do valor pago pela família. Mudanças valem só para famílias que assinarem depois: cada família fica com a regra do dia em que assinou.</p>
      <button class="btn" style="align-self:flex-end">Salvar comissões</button></form>`;
  $('#fc').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(e.target);
    const corpo = {};
    for (const k of Object.keys(NOMES)) corpo[k] = { percentual: d[`${k}_pct`], regra: d[`${k}_regra`] };
    try { await api('/config/comissoes', { metodo: 'PUT', corpo }); avisar('Comissões salvas'); } catch (err) { avisar(err.message, true); }
  });
}

// ---------- Pesquisa ----------
const TIPO_PERG = { nota: 'Nota de 1 a 5', texto: 'Texto livre', sim_nao: 'Sim ou não', multipla: 'Múltipla escolha', unica: 'Escolha única', foto: 'Envio de foto' };
async function pesquisa() {
  const lista = await api('/config/perguntas');
  conteudo.innerHTML = `<div class="barra"><div><h2>Perguntas da pesquisa</h2><p class="mini" style="margin:4px 0 0">A foto enviada numa pergunta de foto vai impressa na próxima box. Cada resposta guarda a pergunta como estava.</p></div><button class="btn" id="nova">Nova pergunta</button></div>
    <div class="grupo">${lista.map((p, i) => `<div class="card" style="flex-direction:row;align-items:center;gap:14px;padding:14px 16px">
        <div style="display:flex;flex-direction:column"><button class="link" data-sobe="${i}" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>▲</button><button class="link" data-desce="${i}" aria-label="Descer" ${i === lista.length - 1 ? 'disabled' : ''}>▼</button></div>
        <div style="flex:1"><b>${h(p.texto)}</b><div class="mini">${TIPO_PERG[p.tipo]}${p.opcoes.length ? ' · ' + p.opcoes.map(h).join(', ') : ''}${p.obrigatoria ? ' · obrigatória' : ''}</div></div>
        ${p.ativa ? '<span class="tag ok">Ativa</span>' : '<span class="tag off">Inativa</span>'}
        <button class="link" data-ed="${p.id}">Editar</button><button class="x" data-del="${p.id}" aria-label="Excluir">${X}</button></div>`).join('') || '<p class="vazio card">Nenhuma pergunta.</p>'}</div>`;
  const mover = async (i, d) => { const ids = lista.map((p) => p.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; await api('/config/perguntas-ordem', { metodo: 'PUT', corpo: { ids } }); pesquisa(); };
  $$('[data-sobe]').forEach((b) => b.onclick = () => mover(Number(b.dataset.sobe), -1));
  $$('[data-desce]').forEach((b) => b.onclick = () => mover(Number(b.dataset.desce), 1));
  $('#nova').onclick = () => janelaPergunta();
  $$('[data-ed]').forEach((b) => b.onclick = () => janelaPergunta(lista.find((p) => p.id == b.dataset.ed)));
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Excluir pergunta?', 'As respostas antigas continuam guardadas.', 'Excluir', true))) return;
    await api(`/config/perguntas/${b.dataset.del}`, { metodo: 'DELETE' }); pesquisa();
  });
}
function janelaPergunta(p = {}) {
  const j = abrirJanela({
    titulo: p.id ? 'Editar pergunta' : 'Nova pergunta',
    conteudo: `<label class="campo"><span>Pergunta</span><input name="texto" value="${h(p.texto || '')}"></label>
      <label class="campo"><span>Tipo de resposta</span><select name="tipo">${Object.entries(TIPO_PERG).map(([v, n]) => `<option value="${v}"${p.tipo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="campo" id="op"><span>Opções (uma por linha)</span><textarea name="opcoes">${h((p.opcoes || []).join('\n'))}</textarea></label>
      <label class="check"><input type="checkbox" name="obrigatoria" ${p.obrigatoria ? 'checked' : ''}> Resposta obrigatória</label>
      <label class="check"><input type="checkbox" name="ativa" ${p.ativa === false ? '' : 'checked'}> Ativa</label>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  const sel = $('[name=tipo]', j.el);
  const vis = () => { $('#op', j.el).hidden = !['multipla', 'unica'].includes(sel.value); };
  sel.onchange = vis; vis();
  $('#salvar', j.el).onclick = async () => {
    const d = lerForm(j.el);
    d.opcoes = d.opcoes.split('\n').map((s) => s.trim()).filter(Boolean);
    try { await api(p.id ? `/config/perguntas/${p.id}` : '/config/perguntas', { metodo: p.id ? 'PUT' : 'POST', corpo: d }); j.fechar(); avisar('Pergunta salva'); pesquisa(); } catch (err) { avisar(err.message, true); }
  };
}

// ---------- Embalagem ----------
async function embalagem() {
  const lista = await api('/config/embalagem');
  conteudo.innerHTML = `<div class="card" style="max-width:560px"><h2>Checklist de embalagem</h2><p class="mini" style="margin:0">Aparece em todos os envios, junto com o checklist da atividade da box.</p>
      <div class="grupo">${lista.map((i) => `<div class="linha-membro"><span class="nome">${h(i.item)}</span><button class="x" data-del="${i.id}" aria-label="Excluir ${h(i.item)}">${X}</button></div>`).join('')}</div>
      <form id="fe" style="display:flex;gap:8px"><input class="entrada" name="item" placeholder="Novo item" style="flex:1"><button class="btn">Adicionar</button></form></div>`;
  $$('[data-del]').forEach((b) => b.onclick = async () => { await api(`/config/embalagem/${b.dataset.del}`, { metodo: 'DELETE' }); embalagem(); });
  $('#fe').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/config/embalagem', { metodo: 'POST', corpo: lerForm(e.target) }); embalagem(); } catch (err) { avisar(err.message, true); }
  });
}

// ---------- E-mails ----------
async function emails() {
  const lista = await api('/config/emails');
  conteudo.innerHTML = `<div><h2>E-mails automáticos</h2><p class="mini" style="margin:4px 0 0">Campos preenchidos sozinhos: {nome}, {link_pagamento}, {link_painel}, {rastreio}, {prazo_pesquisa}, {link_pesquisa}, {codigo}.</p></div>
    <div class="tabela-wrap"><table class="t" style="min-width:760px"><thead><tr><th>E-mail</th><th>Quando sai</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lista.map((e) => `<tr><td><b>${h(e.nome)}</b></td><td class="sub">${h(e.quando)}</td>
        <td><span style="display:inline-flex;align-items:center;gap:6px"><span class="ponto" style="background:${e.ativo ? '#3E9B6B' : '#B8B0A0'}"></span>${e.ativo ? 'Ativo' : 'Inativo'}</span></td>
        <td class="acoes"><button class="link" data-ed="${e.chave}">Editar</button></td></tr>`).join('')}
    </tbody></table></div>`;
  $$('[data-ed]').forEach((b) => b.onclick = () => {
    const e = lista.find((x) => x.chave === b.dataset.ed);
    const j = abrirJanela({
      titulo: e.nome, subtitulo: h(e.quando), largo: true,
      conteudo: `<label class="campo"><span>Assunto</span><input name="assunto" value="${h(e.assunto)}"></label>
        <label class="campo"><span>Texto</span><textarea name="corpo" style="min-height:220px">${h(e.corpo)}</textarea></label>
        ${e.chave === 'codigo_acesso' ? '<p class="mini" style="margin:0">Este e-mail é do sistema e fica sempre ativo.</p>' : `<label class="check"><input type="checkbox" name="ativo" ${e.ativo ? 'checked' : ''}> Ativo</label>`}`,
      rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
    });
    $('#salvar', j.el).onclick = async () => {
      try { await api(`/config/emails/${e.chave}`, { metodo: 'PUT', corpo: lerForm(j.el) }); j.fechar(); avisar('E-mail salvo'); emails(); } catch (err) { avisar(err.message, true); }
    };
  });
}

render();
