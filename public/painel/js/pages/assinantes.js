import { api, h, $, $$, montarPagina, avisar, abrirJanela, paginacao, dinheiro, lerForm, debounce, cpfFormatado, ICONE, opcoesGenero, pessoa, dataBR } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Assinantes');
const estado = { aba: new URLSearchParams(location.search).get('aba') === 'assinaturas' ? 'assinaturas' : 'assinantes', filtro: null, pagina: 1, busca: '' };
const SIT = { ok: '<span class="tag ok">Ativo</span>', pen: '<span class="tag pen">Pagamento pendente</span>', off: '<span class="tag off">Inativo</span>' };
const STATUS = { ativa: '<span class="tag ok">Ativa</span>', aguardando_pagamento: '<span class="tag pen">Aguardando pagamento</span>', cancelada: '<span class="tag off">Cancelada</span>' };

main.innerHTML = `<div class="cabeca"><h1>Assinantes</h1><button class="btn sec" id="existente">Cadastrar assinante existente</button></div>
  <div class="barra"><div class="abas" role="tablist" id="abas"></div>
    <label class="busca">${ICONE.busca}<input id="busca" aria-label="Buscar" placeholder="Nome, CPF, e-mail, WhatsApp, C1001 ou A1001"></label></div>
  <div class="kpis" id="cards" role="group" aria-label="Resumo e filtro"></div>
  <div id="filtro"></div>
  <div id="tabela"></div><nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((e) => { estado.busca = e.target.value; estado.pagina = 1; carregar(); }));
$('#existente').onclick = cadastrarExistente;

async function carregar() {
  const r = await api(`/${estado.aba}?pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}${estado.filtro ? '&filtro=' + estado.filtro : ''}`);
  const ehA = estado.aba === 'assinantes';
  $('#abas').innerHTML = `<button type="button" role="tab" data-aba="assinantes" aria-selected="${ehA}">Assinantes</button><button type="button" role="tab" data-aba="assinaturas" aria-selected="${!ehA}">Assinaturas</button>`;
  $$('#abas button').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.filtro = null; estado.pagina = 1; history.replaceState(null, '', `?aba=${estado.aba}`); carregar(); });
  const defs = ehA
    ? [['ok', 'Assinantes ativos', '#3E9B6B'], ['pen', 'Com pendência', '#E0603E'], ['off', 'Inativos', '#9A97A3']]
    : [['ok', 'Assinaturas ativas', '#3E9B6B'], ['pen', 'Com pendência', '#E0603E'], ['off', 'Canceladas', '#9A97A3']];
  $('#cards').innerHTML = defs.map(([id, n, cor]) => `<button type="button" class="kpi" data-f="${id}" aria-pressed="${estado.filtro === id}"><span class="l"><span class="ponto" style="background:${cor}"></span>${n}</span><span class="n">${r.contagens[id]}</span></button>`).join('');
  $$('#cards [data-f]').forEach((b) => b.onclick = () => { estado.filtro = estado.filtro === b.dataset.f ? null : b.dataset.f; estado.pagina = 1; carregar(); });
  const atual = defs.find((d) => d[0] === estado.filtro);
  $('#filtro').innerHTML = atual ? `<div style="display:flex;gap:10px;align-items:center;margin-top:-6px">Filtrando: <b>${atual[1]}</b> <button class="link" id="limpar">Limpar filtro</button></div>` : '';
  $('#limpar')?.addEventListener('click', () => { estado.filtro = null; carregar(); });

  $('#tabela').innerHTML = `<div class="tabela-wrap">${ehA
    ? `<table class="t" style="min-width:900px"><thead><tr><th>Assinante</th><th>CPF</th><th>E-mail</th><th>WhatsApp</th><th>Assinaturas</th><th>Situação</th></tr></thead><tbody>
      ${r.itens.map((s) => `<tr><td><a href="/painel/assinante?id=${s.id}"><b>${h(s.nome)}</b></a> <span class="mini">· ${h(s.codigo)}</span></td><td>${h(cpfFormatado(s.cpf))}</td>
        <td>${h(s.email)}</td><td>${h(s.whatsapp || '—')}</td><td>${s.assinaturas}</td><td>${SIT[s.situacao]}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum assinante.</td></tr>'}</tbody></table>`
    : `<table class="t" style="min-width:1080px"><thead><tr><th>Assinatura</th><th>Assinante</th><th>Status</th><th>Pagamento</th><th>Valor mensal</th><th>Membros</th><th>Jornada</th><th>Cupom</th></tr></thead><tbody>
      ${r.itens.map((a) => `<tr><td><a href="/painel/assinatura?id=${a.id}"><b>${h(a.codigo)}</b></a></td><td><a href="/painel/assinante?id=${a.assinante_id}">${h(a.nome)}</a></td>
        <td>${STATUS[a.status]}</td><td>${a.dia_pagamento ? 'Dia ' + a.dia_pagamento : '—'}</td><td>${dinheiro(a.valor_mensal)}</td><td>${a.membros}</td>
        <td>${a.status === 'cancelada' ? `Parou na Box ${a.proxima_box_numero - 1}` : `Próxima: Box ${a.proxima_box_numero}`}</td>
        <td>${a.cupom ? `<span class="mono">${h(a.cupom)}</span>${a.parceiro ? ` <span class="mini">· ${h(a.parceiro)}</span>` : ''}` : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="vazio">Nenhuma assinatura.</td></tr>'}</tbody></table>`}</div>
    ${ehA ? '<p class="mini" style="margin:10px 0 0">Ativo: tem pelo menos uma assinatura ativa. Pagamento pendente: uma cobrança falhou. Inativo: todas as assinaturas canceladas.</p>' : ''}`;
  paginacao($('#pg'), { pagina: estado.pagina, total: r.total, ir: (p) => { estado.pagina = p; carregar(); } });
}

async function cadastrarExistente() {
  const [cores, boxes] = await Promise.all([api('/config/cores'), api('/boxes')]);
  const membros = [{ nome: '', nascimento: '', genero: 'nao_informado' }, { nome: '', nascimento: '', genero: 'nao_informado' }];
  const antigos = [];
  const j = abrirJanela({
    titulo: 'Cadastrar assinante existente', subtitulo: 'Para quem já assina e paga pelo Asaas. Nada é cobrado de novo.', largo: true,
    conteudo: `<div class="grupo"><span class="titulo">1. Assinatura no Asaas</span>
        <div class="campos"><label class="campo"><span>Código da assinatura no Asaas</span><input name="asaas_assinatura_id"></label>
          <label class="campo"><span>Código do cliente no Asaas</span><input name="asaas_cliente_id"></label></div>
        <div class="campos"><label class="campo"><span>Valor mensal que paga hoje (R$)</span><input name="valor_mensal" inputmode="decimal"></label>
          <label class="campo"><span>Dia do pagamento</span><input name="dia_pagamento" type="number" min="1" max="31"></label></div>
        <span class="mini">A busca automática no Asaas entra junto com a integração do Asaas. Por enquanto, copie os códigos do painel do Asaas. O valor atual fica mantido.</span></div>
      <div class="grupo"><span class="titulo">2. Assinante</span>
        <div class="campos"><label class="campo"><span>Nome</span><input name="nome"></label><label class="campo"><span>CPF</span><input name="cpf" inputmode="numeric"></label></div>
        <div class="campos"><label class="campo"><span>E-mail</span><input name="email" type="email"></label><label class="campo"><span>WhatsApp</span><input name="whatsapp"></label></div></div>
      <div class="grupo"><span class="titulo">3. Membros</span><div id="mem" class="grupo"></div><button type="button" class="btn leve pq" id="addm" style="align-self:flex-start;border-style:dashed">+ Membro extra</button></div>
      <div class="grupo"><span class="titulo">4. Endereço e diário</span>
        <div class="campos"><label class="campo" style="flex:0 0 140px"><span>CEP</span><input name="cep" inputmode="numeric"></label><label class="campo"><span>Rua</span><input name="rua"></label><label class="campo" style="flex:0 0 100px"><span>Número</span><input name="numero"></label></div>
        <div class="campos"><label class="campo"><span>Complemento</span><input name="complemento"></label><label class="campo"><span>Bairro</span><input name="bairro"></label></div>
        <div class="campos"><label class="campo"><span>Cidade</span><input name="cidade"></label><label class="campo" style="flex:0 0 90px"><span>UF</span><input name="uf" maxlength="2"></label>
          <label class="campo"><span>Cor do diário</span><select name="cor_diario_id"><option value="">—</option>${cores.map((c) => `<option value="${c.id}">${h(c.nome)}</option>`).join('')}</select></label></div></div>
      <div class="grupo"><span class="titulo">5. Onde a família está na jornada</span>
        <div class="campos"><label class="campo"><span>Última box da jornada recebida</span><select name="ultima_box"><option value="0">Nenhuma ainda</option>${boxes.jornada.map((b) => `<option value="${b.numero}">Box ${b.numero}</option>`).join('')}</select></label>
          <label class="campo"><span>Meses de assinatura pagos</span><input name="meses_pagos" type="number" min="0" value="0"></label></div>
        <span class="mini">Os meses contam para o ciclo do diário (novo diário nos meses 13, 25…).</span></div>
      <div class="grupo"><span class="titulo">6. Envios antigos <span class="mini" style="font-weight:400">(opcional)</span></span><div id="ant" class="grupo"></div>
        <button type="button" class="btn leve pq" id="adda" style="align-self:flex-start;border-style:dashed">+ Adicionar envio antigo</button>
        <span class="mini">Para a família ver o histórico no painel. Entram como Entregue, com a pesquisa encerrada.</span></div>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Cadastrar</button>',
  });
  const opBoxes = [...boxes.jornada.map((b) => [b.id, 'Box ' + b.numero]), ...boxes.tematicas.map((b) => [b.id, b.nome])];
  const desenhar = () => {
    $('#mem', j.el).innerHTML = membros.map((m, i) => `<div class="campos" style="align-items:flex-end">
        <b style="flex:0 0 70px;padding-bottom:12px">${i === 0 ? 'Adulto' : i === 1 ? 'Criança' : 'Extra'}</b>
        <label class="campo"><span>Nome</span><input data-m="${i}" data-f="nome" value="${h(m.nome)}"></label>
        <label class="campo" style="flex:0 0 160px"><span>Nascimento</span><input type="date" data-m="${i}" data-f="nascimento" value="${h(m.nascimento)}"></label>
        <label class="campo" style="flex:0 0 190px"><span>Gênero</span><select data-m="${i}" data-f="genero">${opcoesGenero(m.genero)}</select></label>
        ${i >= 2 ? `<button type="button" class="x" data-rm="${i}" aria-label="Remover" style="margin-bottom:6px">${ICONE.x}</button>` : '<span style="width:32px"></span>'}</div>`).join('');
    $('#ant', j.el).innerHTML = antigos.map((a, i) => `<div class="campos" style="align-items:flex-end;border:1px solid #ECE6D8;border-radius:10px;padding:10px">
        <label class="campo" style="flex:1 1 130px"><span>Box</span><select data-a="${i}" data-f="box_id"><option value="">—</option>${opBoxes.map(([id, n]) => `<option value="${id}"${a.box_id == id ? ' selected' : ''}>${h(n)}</option>`).join('')}</select></label>
        <label class="campo" style="flex:1 1 140px"><span>Pagamento</span><input type="date" data-a="${i}" data-f="pago_em" value="${h(a.pago_em || '')}"></label>
        <label class="campo" style="flex:1 1 140px"><span>Envio</span><input type="date" data-a="${i}" data-f="enviado_em" value="${h(a.enviado_em || '')}"></label>
        <label class="campo" style="flex:1 1 140px"><span>Rastreio</span><input data-a="${i}" data-f="rastreio" value="${h(a.rastreio || '')}"></label>
        <label class="campo" style="flex:1 1 100px"><span>Valor</span><input data-a="${i}" data-f="valor" inputmode="decimal" value="${h(a.valor || '')}"></label>
        <button type="button" class="x" data-rma="${i}" aria-label="Remover" style="margin-bottom:6px">${ICONE.x}</button></div>`).join('');
    $$('[data-m]', j.el).forEach((el) => el.oninput = el.onchange = () => { membros[el.dataset.m][el.dataset.f] = el.value; });
    $$('[data-a]', j.el).forEach((el) => el.oninput = el.onchange = () => { antigos[el.dataset.a][el.dataset.f] = el.value; });
    $$('[data-rm]', j.el).forEach((b) => b.onclick = () => { membros.splice(Number(b.dataset.rm), 1); desenhar(); });
    $$('[data-rma]', j.el).forEach((b) => b.onclick = () => { antigos.splice(Number(b.dataset.rma), 1); desenhar(); });
  };
  desenhar();
  $('#addm', j.el).onclick = () => { membros.push({ nome: '', nascimento: '', genero: 'nao_informado' }); desenhar(); };
  $('#adda', j.el).onclick = () => { antigos.push({}); desenhar(); };
  $('#salvar', j.el).onclick = async () => {
    const d = lerForm(j.el);
    try {
      const a = await api('/assinantes/existente', { metodo: 'POST', corpo: { ...d, membros, envios_antigos: antigos } });
      j.fechar(); avisar(`Assinatura ${a.codigo} cadastrada`); location.href = `/painel/assinatura?id=${a.id}`;
    } catch (e) { avisar(e.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));
