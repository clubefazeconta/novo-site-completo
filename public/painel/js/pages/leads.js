import { api, h, $, $$, montarPagina, avisar, abrirJanela, paginacao, dinheiro, dataHoraBR, dataBR, lerForm, copiar, debounce, pessoa, opcoesGenero, cpfFormatado, ICONE } from '/painel/js/core.js';

const main = montarPagina('leads', 'Leads');
const estado = { aba: 'nao', pagina: 1, busca: '' };
const TEMPS = [['', 'Definir'], ['frio', 'Frio'], ['morno', 'Morno'], ['quente', 'Quente'], ['perdido', 'Perdido']];
const ESTILO_TEMP = {
  '': 'border:1px dashed #DCD3BF;background:#fff;color:#6B7A90;',
  frio: 'border:1px solid #BFDDF2;background:#EAF5FC;color:#2A5F8E;',
  morno: 'border:1px solid #F3DC9A;background:#FBEFC9;color:#6B4E00;',
  quente: 'border:1px solid #F6B9A5;background:#FDE3D9;color:#9A3A1E;',
  perdido: 'border:1px solid #DCD3BF;background:#EDEBE6;color:#55525F;',
};
const PAROU = { endereco: 'Endereço', pagamento: 'Pagamento' };

main.innerHTML = `<div class="cabeca"><div><h1>Leads</h1><p class="sub" style="margin:2px 0 0">Quem preencheu "Meus dados" no carrinho. A temperatura é a equipe que marca.</p></div>
    <label class="busca">${ICONE.busca}<input id="busca" aria-label="Buscar lead" placeholder="Buscar por nome, CPF, e-mail ou WhatsApp"></label></div>
  <div class="abas" role="tablist" id="abas"></div>
  <div id="tabela"></div><nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((e) => { estado.busca = e.target.value; estado.pagina = 1; carregar(); }));

function linkStatus(l) {
  if (l.link_pago_em) return '<span class="tag ok">Pago</span>';
  if (l.link_expira_em) {
    const dias = Math.ceil((new Date(l.link_expira_em) - Date.now()) / 86400000);
    return dias > 0 ? `<span class="tag am">Vence em ${dias} dia${dias > 1 ? 's' : ''}</span>` : '<span class="tag off">Link vencido</span>';
  }
  return l.email_cadastro_enviado_em ? '<span class="mini">E-mail enviado</span>' : '<span class="mini">—</span>';
}
const obsTag = (o) => (o ? `<span class="tag am" style="display:flex;width:fit-content;margin-top:4px;font-weight:500;white-space:normal">${h(o)}</span>` : '');

async function carregar() {
  const r = await api(`/leads?aba=${estado.aba}&pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}`);
  $('#abas').innerHTML = [['nao', 'Não pagos', r.contagens.nao], ['conv', 'Convertidos', r.contagens.conv], ['perd', 'Perdidos', r.contagens.perd]]
    .map(([id, n, c]) => `<button type="button" role="tab" data-aba="${id}" aria-selected="${estado.aba === id}">${n} · ${c}</button>`).join('');
  $$('#abas button').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.pagina = 1; carregar(); });

  let html;
  if (estado.aba === 'nao') {
    html = `<table class="t" style="min-width:1120px"><thead><tr><th>Entrou em</th><th>Nome</th><th>Temperatura</th><th>WhatsApp</th><th>Membros</th><th>Parou em</th><th>Link</th><th></th></tr></thead><tbody>
      ${r.itens.map((l) => `<tr><td>${dataHoraBR(l.criado_em)}</td><td><b>${h(l.nome)}</b>${obsTag(l.observacoes)}</td>
        <td><select data-temp="${l.id}" aria-label="Temperatura de ${h(l.nome)}" style="${ESTILO_TEMP[l.temperatura || '']}border-radius:8px;padding:6px 8px;font:600 13px Inter,sans-serif;cursor:pointer">${TEMPS.map(([v, n]) => `<option value="${v}"${(l.temperatura || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
        <td>${h(l.whatsapp || '—')}</td><td>${l.membros} membros</td><td>${PAROU[l.etapa]}</td><td>${linkStatus(l)}</td>
        <td class="acoes"><button class="link" data-ed="${l.id}">Editar</button> <button class="btn esc pq" data-link="${l.id}" data-nome="${h(l.nome)}">Gerar link</button></td></tr>`).join('') || '<tr><td colspan="8" class="vazio">Nenhum lead aqui.</td></tr>'}</tbody></table>`;
  } else if (estado.aba === 'conv') {
    html = `<table class="t" style="min-width:860px"><thead><tr><th>Entrou em</th><th>Nome</th><th>Pagou em</th><th>Como pagou</th><th>Assinatura</th></tr></thead><tbody>
      ${r.itens.map((l) => `<tr><td>${dataBR(l.criado_em)}</td><td><b>${h(l.nome)}</b></td><td>${dataBR(l.convertido_em)}</td>
        <td>${l.link_pago_em ? 'Link gerado pela equipe' : 'Carrinho'}</td><td>${l.assinatura ? `<b>${h(l.assinatura)}</b>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhum lead convertido ainda.</td></tr>'}</tbody></table>`;
  } else {
    html = `<table class="t" style="min-width:900px"><thead><tr><th>Entrou em</th><th>Nome</th><th>WhatsApp</th><th>Perdido em</th><th></th></tr></thead><tbody>
      ${r.itens.map((l) => `<tr><td>${dataBR(l.criado_em)}</td><td><b>${h(l.nome)}</b>${obsTag(l.observacoes)}</td><td>${h(l.whatsapp || '—')}</td><td>${dataBR(l.perdido_em)}</td>
        <td class="acoes"><button class="link" data-ed="${l.id}">Editar</button> <button class="btn sec pq" data-voltar="${l.id}">Voltar para não pagos</button></td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhum lead perdido.</td></tr>'}</tbody></table>
      <p class="mini" style="margin:10px 0 0">Se um lead perdido pagar, ele vai sozinho para Convertidos.</p>`;
  }
  $('#tabela').innerHTML = `<div class="tabela-wrap">${html}</div>`;
  paginacao($('#pg'), { pagina: estado.pagina, total: r.total, ir: (p) => { estado.pagina = p; carregar(); } });

  $$('[data-temp]').forEach((s) => s.onchange = async () => {
    try { await api(`/leads/${s.dataset.temp}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: s.value || null } }); avisar(s.value === 'perdido' ? 'Lead movido para Perdidos' : 'Temperatura salva'); carregar(); } catch (e) { avisar(e.message, true); }
  });
  $$('[data-voltar]').forEach((b) => b.onclick = async () => { await api(`/leads/${b.dataset.voltar}/temperatura`, { metodo: 'PATCH', corpo: { temperatura: null } }); avisar('Lead voltou para Não pagos'); carregar(); });
  $$('[data-ed]').forEach((b) => b.onclick = () => editar(b.dataset.ed));
  $$('[data-link]').forEach((b) => b.onclick = () => gerarLink(b.dataset.link, b.dataset.nome));
}

async function editar(id) {
  const [l, cores] = await Promise.all([api(`/leads/${id}`), api('/config/cores')]);
  let membros = l.membros.map((m) => ({ ...m, nascimento: m.nascimento ? String(m.nascimento).slice(0, 10) : '' }));
  let editando = null;
  let novo = null;
  const j = abrirJanela({
    titulo: 'Editar lead', largo: true,
    conteudo: `<div class="campos"><label class="campo"><span>Nome</span><input name="nome" value="${h(l.nome)}"></label>
        <label class="campo" style="flex:1 1 160px"><span>CPF</span><input name="cpf" inputmode="numeric" value="${h(cpfFormatado(l.cpf))}"></label></div>
      <div class="campos"><label class="campo"><span>WhatsApp</span><input name="whatsapp" value="${h(l.whatsapp || '')}"></label>
        <label class="campo"><span>E-mail</span><input name="email" type="email" value="${h(l.email)}"></label></div>
      <div class="campos"><label class="campo"><span>Temperatura</span><select name="temperatura">${TEMPS.map(([v, n]) => `<option value="${v}"${(l.temperatura || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="campo"><span>Cor do diário</span><select name="cor_diario_id"><option value="">—</option>${cores.map((c) => `<option value="${c.id}"${l.cor_diario_id == c.id ? ' selected' : ''}>${h(c.nome)}</option>`).join('')}</select></label></div>
      <label class="campo"><span>Observações</span><textarea name="observacoes" placeholder="Ex.: Pediu para chamar depois do dia 20">${h(l.observacoes || '')}</textarea>
        <span class="mini">Só a equipe vê. Fica só no lead; não passa para a assinatura.</span></label>
      <div class="grupo"><span class="titulo">Membros</span><div id="mem" class="grupo"></div>
        <button type="button" class="btn leve pq" id="addm" style="align-self:flex-start;border-style:dashed">+ Adicionar membro</button>
        <span class="mini">O adulto e a criança são obrigatórios. Cada extra soma o valor do membro extra por mês.</span></div>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  const desenhar = () => {
    $('#mem', j.el).innerHTML = membros.map((m, i) => (editando === i
      ? `<div class="grupo" style="border:1.5px solid #1E3A5F;border-radius:10px;padding:12px;background:#FAF7EF">
          <div class="campos"><label class="campo"><span>Nome</span><input data-f="nome" value="${h(m.nome)}"></label>
          <label class="campo" style="flex:1 1 140px"><span>Nascimento</span><input type="date" data-f="nascimento" value="${h(m.nascimento)}"></label>
          <label class="campo" style="flex:1 1 160px"><span>Gênero</span><select data-f="genero">${opcoesGenero(m.genero)}</select></label></div>
          <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn leve pq" data-cancel>Cancelar</button><button type="button" class="btn esc pq" data-ok>OK</button></div></div>`
      : `<div class="linha-membro">${pessoa(m.genero)}<span class="nome">${h(m.nome || 'Novo membro')} · ${m.nascimento ? dataBR(m.nascimento, true) : '—'}${i === 0 ? ' · adulto' : i === 1 ? ' · criança' : ' · extra'}</span>
          <button type="button" class="link" data-edm="${i}">Editar</button>${i >= 2 ? `<button type="button" class="x" data-rm="${i}" aria-label="Remover">${ICONE.x}</button>` : ''}</div>`)).join('');
    $$('[data-edm]', j.el).forEach((b) => b.onclick = () => { editando = Number(b.dataset.edm); desenhar(); });
    $$('[data-rm]', j.el).forEach((b) => b.onclick = () => { membros.splice(Number(b.dataset.rm), 1); editando = null; desenhar(); });
    const ok = $('[data-ok]', j.el);
    if (ok) {
      ok.onclick = () => { const box = ok.closest('.grupo'); $$('[data-f]', box).forEach((el) => { membros[editando][el.dataset.f] = el.value; }); editando = null; novo = null; desenhar(); };
      $('[data-cancel]', j.el).onclick = () => { if (novo === editando) membros.splice(editando, 1); editando = null; novo = null; desenhar(); };
    }
  };
  desenhar();
  $('#addm', j.el).onclick = () => { membros.push({ nome: '', nascimento: '', genero: 'nao_informado' }); editando = novo = membros.length - 1; desenhar(); };
  $('#salvar', j.el).onclick = async () => {
    if (editando !== null) return avisar('Termine de editar o membro (OK ou Cancelar).', true);
    try { await api(`/leads/${id}`, { metodo: 'PUT', corpo: { ...lerForm(j.el), membros } }); j.fechar(); avisar('Lead salvo'); carregar(); } catch (e) { avisar(e.message, true); }
  };
}

async function gerarLink(id, nome) {
  const cupons = (await api('/config/cupons?pagina=1')).itens.filter((c) => c.status === 'ativo');
  const j = abrirJanela({
    titulo: 'Link de pagamento', subtitulo: h(nome),
    conteudo: `<div class="grupo"><span class="titulo">Desconto</span><div class="abas" id="desc" style="align-self:stretch">
        <button type="button" data-d="nenhum" aria-pressed="true">Sem desconto</button><button type="button" data-d="cupom">Cupom cadastrado</button><button type="button" data-d="avulso">Desconto avulso</button></div></div>
      <label class="campo" data-v="cupom" hidden><span>Cupom</span><select name="cupom_id">${cupons.map((c) => `<option value="${c.id}">${h(c.codigo)} · ${c.tipo_desconto === 'percentual' ? Number(c.valor) + '%' : dinheiro(c.valor)} · ${c.aplica_em === 'todas' ? 'todas' : '1º mês'}</option>`).join('') || '<option value="">Nenhum cupom ativo</option>'}</select></label>
      <div data-v="avulso" class="grupo" hidden><div class="campos"><label class="campo"><span>Valor do desconto</span><input name="valor" inputmode="decimal"></label>
          <label class="campo" style="flex:0 0 120px"><span>Em</span><select name="tipo"><option value="percentual">%</option><option value="valor">R$</option></select></label></div>
        <div style="display:flex;gap:18px"><label class="check"><input type="radio" name="aplica_em" value="primeiro_mes" checked> Só o primeiro mês</label><label class="check"><input type="radio" name="aplica_em" value="todas"> Todas as mensalidades</label></div></div>
      <div id="valores" class="card" style="background:#FAF7EF;border:0;padding:14px 16px;gap:6px"></div>
      <div id="pronto" class="grupo" hidden></div>`,
    rodape: '<button class="btn leve" data-fechar>Fechar</button><button class="btn" id="gerar">Gerar link</button>',
  });
  let modo = 'nenhum';
  const corpo = () => ({ desconto: modo, ...lerForm(j.el) });
  const previa = debounce(async () => {
    try {
      const c = await api(`/leads/${id}/previa`, { metodo: 'POST', corpo: corpo() });
      $('#valores', j.el).innerHTML = `<div style="display:flex;justify-content:space-between"><span>Primeira mensalidade</span><b>${dinheiro(c.primeira.valor)}</b></div>
        <div style="display:flex;justify-content:space-between;color:#4A5D78"><span>Depois, todo mês</span><span>${dinheiro(c.seguintes.valor)}</span></div>`;
    } catch (e) { $('#valores', j.el).innerHTML = `<span class="mini">${h(e.message)}</span>`; }
  }, 250);
  $$('#desc button', j.el).forEach((b) => b.onclick = () => {
    modo = b.dataset.d;
    $$('#desc button', j.el).forEach((x) => x.setAttribute('aria-pressed', x === b));
    $$('[data-v]', j.el).forEach((el) => { el.hidden = el.dataset.v !== modo; });
    previa();
  });
  j.el.addEventListener('input', previa);
  previa();
  $('#gerar', j.el).onclick = async () => {
    try {
      const r = await api(`/leads/${id}/link`, { metodo: 'POST', corpo: corpo() });
      $('#pronto', j.el).hidden = false;
      $('#pronto', j.el).innerHTML = `<span class="titulo">Link gerado · vale 7 dias</span>
        <div style="display:flex;gap:8px"><input class="entrada mono" readonly value="${h(r.url)}" style="flex:1"><button class="btn sec pq" id="cl">Copiar link</button></div>
        <button class="btn esc pq" id="cw" style="align-self:flex-start">Copiar mensagem para o WhatsApp</button>
        <span class="mini">O link abre o carrinho já preenchido, na etapa de endereço, com o desconto aplicado.</span>`;
      $('#cl', j.el).onclick = () => copiar(r.url, 'Link copiado');
      $('#cw', j.el).onclick = () => copiar(r.mensagem, 'Mensagem copiada');
      $('#gerar', j.el).hidden = true;
      carregar();
    } catch (e) { avisar(e.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));
