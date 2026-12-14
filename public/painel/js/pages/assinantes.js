import { api, h, $, $$, montarPagina, avisar, abrirJanela, paginacao, dinheiro, lerForm, debounce, cpfFormatado, ICONE, opcoesGenero, pessoa, dataBR } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Assinantes');
const estado = { aba: new URLSearchParams(location.search).get('aba') === 'assinaturas' ? 'assinaturas' : 'assinantes', filtro: null, pagina: 1, busca: '' };
const OK = 'background: #E3F2EA; color: #24704B;', PEN = 'background: #FDE3D9; color: #9A3A1E;', OFF = 'background: #EDEBE6; color: #55525F;';
const tag = (st, t) => `<span style="${st} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">${t}</span>`;
const SIT = { ok: tag(OK, 'Ativo'), pen: tag(PEN, 'Pagamento pendente'), off: tag(OFF, 'Inativo') };
const STATUS = { ativa: tag(OK, 'Ativa'), aguardando_pagamento: tag(PEN, 'Aguardando pagamento'), cancelada: tag(OFF, 'Cancelada') };
const TH = 'padding: 12px 8px; font-weight: 600';
const TD = 'padding: 12px 8px';
const totais = { assinantes: null, assinaturas: null };

main.style.gap = '18px';
main.innerHTML = `
  <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between">
    <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Assinantes</h1>
    <button type="button" id="existente" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 11px 18px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Cadastrar assinante existente</button>
  </div>
  <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between">
    <div role="tablist" aria-label="Visão" id="abas" style="display: flex; gap: 4px; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
    <label style="display: flex; align-items: center; gap: 8px; background: #FFFFFF; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 0 12px; min-width: 300px">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>
      <input id="busca" aria-label="Buscar" placeholder="Nome, CPF, e-mail, WhatsApp, C1001 ou A1001" style="flex: 1 1 auto; border: 0; background: transparent; padding: 11px 0; font-family: inherit; font-size: 14px; color: #1E3A5F; outline: none">
    </label>
  </div>
  <div role="group" aria-label="Resumo e filtro" id="cards" style="display: flex; flex-wrap: wrap; gap: 12px"></div>
  <div id="filtro" style="display: contents"></div>
  <div id="tabela"></div>
  <nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((e) => { estado.busca = e.target.value; estado.pagina = 1; carregar(); }));
$('#existente').onclick = cadastrarExistente;

async function carregar() {
  const ehA = estado.aba === 'assinantes';
  const outra = ehA ? 'assinaturas' : 'assinantes';
  const [r, o] = await Promise.all([
    api(`/${estado.aba}?pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}${estado.filtro ? '&filtro=' + estado.filtro : ''}`),
    totais[outra] === null ? api(`/${outra}?pagina=1`) : null,
  ]);
  totais[estado.aba] = r.contagens.ok + r.contagens.pen + r.contagens.off;
  if (o) totais[outra] = o.contagens.ok + o.contagens.pen + o.contagens.off;
  $('#abas').innerHTML = [['assinantes', 'Assinantes'], ['assinaturas', 'Assinaturas']].map(([id, n]) => `<button type="button" role="tab" data-aba="${id}" aria-selected="${estado.aba === id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 16px; border-radius: 7px; cursor: pointer">${n} · ${totais[id]}</button>`).join('');
  $$('#abas button').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.filtro = null; estado.pagina = 1; history.replaceState(null, '', `?aba=${estado.aba}`); carregar(); });
  const defs = ehA
    ? [['ok', 'Assinantes ativos', '#3E9B6B'], ['pen', 'Com pendência', '#E0603E'], ['off', 'Inativos', '#9A97A3']]
    : [['ok', 'Assinaturas ativas', '#3E9B6B'], ['pen', 'Com pendência', '#E0603E'], ['off', 'Canceladas', '#9A97A3']];
  $('#cards').innerHTML = defs.map(([id, n, cor]) => `<button type="button" data-f="${id}" aria-pressed="${estado.filtro === id}" style="${estado.filtro === id ? 'border: 2px solid #1E3A5F; background: #EAF5FC;' : 'border: 1px solid #ECE6D8; background: #FFFFFF;'} flex: 1 1 220px; text-align: left; border-radius: 14px; padding: 16px 18px; font-family: inherit; color: #1E3A5F; cursor: pointer; display: flex; flex-direction: column; gap: 4px">
      <span style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #4A5D78"><span aria-hidden="true" style="background: ${cor}; width: 10px; height: 10px; border-radius: 50%"></span>${n}</span>
      <span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 32px; line-height: 1.1">${r.contagens[id]}</span></button>`).join('');
  $$('#cards [data-f]').forEach((b) => b.onclick = () => { estado.filtro = estado.filtro === b.dataset.f ? null : b.dataset.f; estado.pagina = 1; carregar(); });
  const atual = defs.find((d) => d[0] === estado.filtro);
  $('#filtro').innerHTML = atual ? `<div style="display: flex; gap: 10px; align-items: center; font-size: 14px; margin-top: -6px"><span>Filtrando: <b>${atual[1]}</b></span><button type="button" id="limpar" style="border: 0; background: transparent; color: #1E3A5F; text-decoration: underline; font-family: inherit; font-size: 14px; cursor: pointer; padding: 0">Limpar filtro</button></div>` : '';
  $('#limpar')?.addEventListener('click', () => { estado.filtro = null; estado.pagina = 1; carregar(); });

  const cab = (cols, min) => `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto"><table style="width: 100%; min-width: ${min}px; border-collapse: collapse; font-size: 14px"><thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">${cols.map((c, i) => `<th style="${i === 0 ? 'padding: 12px 14px; font-weight: 600' : TH}">${c}</th>`).join('')}</tr></thead><tbody>`;
  const vazio = (n, t) => `<tr style="border-top: 1px solid #F0EBDF"><td colspan="${n}" style="padding: 28px; text-align: center; color: #6B7A90">${t}</td></tr>`;
  $('#tabela').innerHTML = ehA
    ? cab(['Assinante', 'CPF', 'E-mail', 'WhatsApp', 'Assinaturas', 'Situação'], 900) + (r.itens.map((s) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 12px 14px"><a href="/painel/assinante?id=${s.id}" style="font-weight: 600">${h(s.nome)}</a> <span style="color: #6B7A90">· ${h(s.codigo)}</span></td>
        <td style="${TD}">${h(cpfFormatado(s.cpf))}</td><td style="${TD}">${h(s.email)}</td><td style="${TD}">${h(s.whatsapp || '—')}</td><td style="${TD}">${s.assinaturas}</td><td style="${TD}">${SIT[s.situacao]}</td></tr>`).join('') || vazio(6, 'Nenhum assinante.'))
      + '</tbody></table></div><span style="font-size: 13px; color: #6B7A90; margin-top: 10px; display: block">Ativo: tem pelo menos uma assinatura ativa. Pagamento pendente: a cobrança falhou. Inativo: todas as assinaturas canceladas.</span>'
    : cab(['Assinatura', 'Assinante', 'Status', 'Pagamento', 'Valor mensal', 'Membros', 'Jornada', 'Cupom'], 1080) + (r.itens.map((a) => `<tr style="border-top: 1px solid #F0EBDF">
        <td style="padding: 12px 14px"><a href="/painel/assinatura?id=${a.id}" style="font-weight: 600">${h(a.codigo)}</a></td><td style="${TD}">${h(a.nome)}</td><td style="${TD}">${STATUS[a.status]}</td>
        <td style="${TD}">${a.dia_pagamento ? 'Dia ' + a.dia_pagamento : '—'}</td><td style="${TD}">${dinheiro(a.valor_mensal)}</td><td style="${TD}">${a.membros}</td>
        <td style="${TD}">${a.status === 'cancelada' ? `Parou na Box ${Math.max(0, a.proxima_box_numero - 1)}` : `Próxima: Box ${a.proxima_box_numero}`}</td>
        <td style="${TD}">${a.cupom ? `${h(a.cupom)}${a.parceiro ? ` · ${h(a.parceiro)}` : ''}` : '—'}</td></tr>`).join('') || vazio(8, 'Nenhuma assinatura.')) + '</tbody></table></div>';
  paginacao($('#pg'), { pagina: estado.pagina, total: r.total, ir: (p) => { estado.pagina = p; carregar(); } });
}

async function cadastrarExistente() {
  const [cores, boxes] = await Promise.all([api('/config/cores'), api('/boxes')]);
  const membros = [{ nome: '', nascimento: '', genero: 'nao_informado' }, { nome: '', nascimento: '', genero: 'nao_informado' }];
  const antigos = [];
  const j = abrirJanela({
    titulo: 'Cadastrar assinante existente', subtitulo: 'Para quem já assina e paga pelo Asaas. Nada é cobrado de novo.', largo: true,
    conteudo: `<div class="grupo"><span class="titulo">1. Assinatura no Asaas</span>
        <div style="display: flex; gap: 8px; align-items: flex-end; flex-wrap: wrap">
          <div style="flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><label for="cad-asaas" style="font-size: 12px; color: #4A5D78">CPF ou e-mail usado no Asaas</label><input id="cad-asaas" style="border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 11px 12px; font-family: inherit; font-size: 15px; color: #1E3A5F"></div>
          <button type="button" id="buscar-asaas" style="border: 1.5px solid #1E3A5F; background: #FFFFFF; color: #1E3A5F; padding: 11px 16px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Buscar no Asaas</button>
        </div>
        <div id="res-asaas"></div>
        <div class="campos"><label class="campo"><span>Código da assinatura no Asaas</span><input name="asaas_assinatura_id"></label>
          <label class="campo"><span>Código do cliente no Asaas</span><input name="asaas_cliente_id"></label></div>
        <div class="campos"><label class="campo"><span>Valor mensal que paga hoje (R$)</span><input name="valor_mensal" inputmode="decimal"></label>
          <label class="campo"><span>Dia do pagamento</span><input name="dia_pagamento" type="number" min="1" max="31"></label></div>
        <span class="mini">A busca só lê o Asaas, não altera nada. O valor atual fica mantido.</span></div>
      <div class="grupo"><span class="titulo">2. Assinante</span>
        <div class="campos"><label class="campo"><span>Nome</span><input name="nome"></label><label class="campo"><span>CPF</span><input name="cpf" inputmode="numeric"></label></div>
        <div class="campos"><label class="campo"><span>E-mail</span><input name="email" type="email"></label><label class="campo"><span>WhatsApp</span><input name="whatsapp"></label></div></div>
      <div class="grupo"><span class="titulo">3. Membros</span><div id="mem" class="grupo"></div><button type="button" class="btn leve pq" id="addm" style="align-self:flex-start;border-style:dashed">+ Membro extra</button></div>
      <div class="grupo"><span class="titulo">4. Endereço e caderno</span>
        <div class="campos"><label class="campo" style="flex:0 0 140px"><span>CEP</span><input name="cep" inputmode="numeric"></label><label class="campo"><span>Rua</span><input name="rua"></label><label class="campo" style="flex:0 0 100px"><span>Número</span><input name="numero"></label></div>
        <div class="campos"><label class="campo"><span>Complemento</span><input name="complemento"></label><label class="campo"><span>Bairro</span><input name="bairro"></label></div>
        <div class="campos"><label class="campo"><span>Cidade</span><input name="cidade"></label><label class="campo" style="flex:0 0 90px"><span>UF</span><input name="uf" maxlength="2"></label>
          <label class="campo"><span>Cor do caderno</span><select name="cor_diario_id"><option value="">—</option>${cores.map((c) => `<option value="${c.id}">${h(c.nome)}</option>`).join('')}</select></label></div></div>
      <div class="grupo"><span class="titulo">5. Onde a família está na jornada</span>
        <div class="campos"><label class="campo"><span>Última box da jornada recebida</span><select name="ultima_box"><option value="0">Nenhuma ainda</option>${boxes.jornada.map((b) => `<option value="${b.numero}">Box ${b.numero}</option>`).join('')}</select></label>
          <label class="campo"><span>Meses de assinatura pagos</span><input name="meses_pagos" type="number" min="0" value="0"></label></div>
        <span class="mini">Os meses contam para o ciclo do caderno (novo Caderno Faz e Conta nos meses 13, 25…).</span></div>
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
  const preencher = (nome, valor) => { const el = $(`[name="${nome}"]`, j.el); if (el && valor !== undefined && valor !== null && valor !== '') el.value = valor; };
  // CEP: com 8 dígitos, busca no ViaCEP e completa rua, bairro, cidade e UF (mantém o que já tinha se o ViaCEP não trouxer).
  const campoCep = $('[name="cep"]', j.el);
  const buscarCep = async () => {
    const d = campoCep.value.replace(/\D/g, '');
    if (d.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`).then((x) => x.json());
      if (r.erro) { avisar('CEP não encontrado. Preencha o endereço à mão.', true); return; }
      for (const [k, v] of [['rua', r.logradouro], ['bairro', r.bairro], ['cidade', r.localidade], ['uf', r.uf]]) { const el = $(`[name="${k}"]`, j.el); if (el && v) el.value = v; }
      if (!$('[name="numero"]', j.el).value) $('[name="numero"]', j.el).focus();
    } catch { /* sem busca automática: preenche à mão */ }
  };
  if (campoCep) {
    campoCep.maxLength = 9;
    campoCep.addEventListener('input', () => {
      const d = campoCep.value.replace(/\D/g, '').slice(0, 8);
      campoCep.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
      if (d.length === 8) buscarCep();
    });
  }
  const usarAssinatura = (c, x) => {
    preencher('asaas_cliente_id', c.id);
    for (const k of ['nome', 'email', 'cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf']) preencher(k, c[k]);
    if (c.cep && (!c.bairro || !c.cidade || !c.uf)) buscarCep();
    preencher('cpf', cpfFormatado(c.cpf));
    preencher('whatsapp', c.whatsapp);
    if (c.nome && !membros[0].nome) { membros[0].nome = c.nome.split(' ')[0]; desenhar(); }
    if (x) {
      preencher('asaas_assinatura_id', x.id);
      preencher('valor_mensal', Number(x.valor).toFixed(2).replace('.', ','));
      preencher('dia_pagamento', Number(String(x.proximo_vencimento).slice(8, 10)));
    }
  };
  let ambienteBusca = null;
  const FORMA = { CREDIT_CARD: 'cartão', PIX: 'Pix', BOLETO: 'boleto', UNDEFINED: 'a definir' };
  const descAss = (x) => `${dinheiro(x.valor)}/mês · próximo vencimento ${dataBR(x.proximo_vencimento)} · ${FORMA[x.forma] || x.forma}${x.ciclo !== 'MONTHLY' ? ' · ciclo ' + x.ciclo : ''}`;
  $('#buscar-asaas', j.el).onclick = async () => {
    const termo = $('#cad-asaas', j.el).value.trim();
    const res = $('#res-asaas', j.el);
    const caixa = (cor, html) => { res.innerHTML = `<div style="${cor} border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.5">${html}</div>`; };
    const VERDE = 'background: #E3F2EA; color: #24704B;', AMAR = 'background: #FFF3CF; color: #7A5A00;', VERM = 'background: #FDE3D9; color: #9A3A1E;';
    caixa('background: #FAF7EF; color: #4A5D78;', 'Buscando no Asaas…');
    try {
      const r = await api(`/asaas/buscar?termo=${encodeURIComponent(termo)}`);
      ambienteBusca = r.ambiente;
      const aviso = r.ambiente === 'sandbox' ? '<b>Buscando no sandbox</b> (a chave de produção ainda não está no Railway). ' : '';
      if (!r.clientes.length) return caixa(AMAR, `${aviso}Nenhum cliente com esse ${termo.includes('@') ? 'e-mail' : 'CPF'} no Asaas.`);
      const opcoes = r.clientes.flatMap((c) => c.assinaturas.map((x) => ({ c, x })));
      if (!opcoes.length) { usarAssinatura(r.clientes[0]); return caixa(AMAR, `${aviso}Cliente encontrado (${h(r.clientes[0].nome)}), mas sem assinatura ativa no Asaas. Preenchi os dados da pessoa.`); }
      const livres = opcoes.filter((o) => !o.x.ja_cadastrada);
      if (!livres.length) return caixa(VERM, `${aviso}Essa assinatura já está cadastrada no sistema como ${opcoes.map((o) => h(o.x.ja_cadastrada)).join(', ')}.`);
      if (livres.length === 1) { usarAssinatura(livres[0].c, livres[0].x); return caixa(VERDE, `${aviso}Assinatura encontrada: ${h(livres[0].c.nome)} · ${descAss(livres[0].x)}. Preenchi os campos abaixo; confira antes de cadastrar.`); }
      caixa(AMAR, `${aviso}Essa pessoa tem ${livres.length} assinaturas ativas. Escolha qual cadastrar:<div style="display: flex; flex-direction: column; gap: 6px; margin-top: 8px">${livres.map((o, i) => `<button type="button" data-op="${i}" style="text-align: left; border: 1.5px solid #DCD3BF; background: #FFFFFF; color: #1E3A5F; padding: 9px 12px; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer">${h(o.x.descricao || o.x.id)} · ${descAss(o.x)}</button>`).join('')}</div>`);
      $$('[data-op]', res).forEach((b) => b.onclick = () => { const o = livres[Number(b.dataset.op)]; usarAssinatura(o.c, o.x); caixa(VERDE, `${aviso}Assinatura escolhida: ${descAss(o.x)}. Preenchi os campos abaixo; confira antes de cadastrar.`); });
    } catch (e) { caixa(VERM, h(e.message)); }
  };
  $('#cad-asaas', j.el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#buscar-asaas', j.el).click(); } };
  $('#addm', j.el).onclick = () => { membros.push({ nome: '', nascimento: '', genero: 'nao_informado' }); desenhar(); };
  $('#adda', j.el).onclick = () => { antigos.push({}); desenhar(); };
  $('#salvar', j.el).onclick = async () => {
    const d = lerForm(j.el);
    try {
      const a = await api('/assinantes/existente', { metodo: 'POST', corpo: { ...d, membros, envios_antigos: antigos, asaas_ambiente: ambienteBusca } });
      if (String(d.asaas_assinatura_id || '').startsWith('sub_')) await api(`/assinaturas/${a.id}/puxar-cobrancas`, { metodo: 'POST' }).catch(() => {});
      j.fechar(); avisar(`Assinatura ${a.codigo} cadastrada`); location.href = `/painel/assinatura?id=${a.id}`;
    } catch (e) { avisar(e.message, true); }
  };
}

carregar().catch((e) => avisar(e.message, true));
