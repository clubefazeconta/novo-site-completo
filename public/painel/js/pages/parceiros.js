import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, paginacao, dinheiro, dataBR, lerForm, copiar, params, hojeISO } from '/painel/js/core.js';

const main = montarPagina('parceiros', 'Parceiros');
const TIPO = { parceiro: 'Parceiro', embaixador1: 'Embaixador 1', embaixador2: 'Embaixador 2' };
let pagina = 1;

async function lista() {
  const r = await api(`/parceiros?pagina=${pagina}`);
  main.innerHTML = `<div class="cabeca"><div><h1>Parceiros</h1><p class="sub" style="margin:2px 0 0">Comissão fechada por mês (dia 1 ao último dia), pela data em que o pagamento da família foi confirmado.</p></div>
      <button class="btn" id="novo">Novo parceiro</button></div>
    <div class="tabela-wrap"><table class="t" style="min-width:860px"><thead><tr><th>Parceiro</th><th>Tipo</th><th>Cupom</th><th>Famílias ativas</th><th>Comissão do mês</th><th></th></tr></thead><tbody>
      ${r.itens.map((p) => `<tr><td><b>${h(p.nome)}</b><div class="mini">${h(p.email || '')}</div></td><td>${TIPO[p.tipo]}</td>
        <td>${p.cupom ? `<span class="mono" style="color:#1E3A5F;font-size:13px">${h(p.cupom)}</span>` : '<span class="tag am">sem cupom</span>'}</td>
        <td>${p.familias_ativas}</td><td>${dinheiro(p.comissao_mes_atual)} <span class="mini">em andamento</span></td>
        <td class="acoes"><a class="link" href="?id=${p.id}">Ver</a> <button class="link" data-ed="${p.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum parceiro cadastrado.</td></tr>'}
    </tbody></table></div><nav id="pg"></nav>
    <p class="mini" style="margin:0">O cupom do parceiro é criado em Configurações › Cupons.</p>`;
  paginacao($('#pg'), { pagina, total: r.total, ir: (p) => { pagina = p; lista(); } });
  $('#novo').onclick = () => janela({}, lista);
  $$('[data-ed]').forEach((b) => b.onclick = () => janela(r.itens.find((p) => p.id == b.dataset.ed), lista));
}

function janela(p, depois) {
  const j = abrirJanela({
    titulo: p.id ? 'Editar parceiro' : 'Novo parceiro',
    subtitulo: p.id ? 'Mudar o tipo vale só para famílias que assinarem depois da mudança.' : '',
    conteudo: `<label class="campo"><span>Nome</span><input name="nome" value="${h(p.nome || '')}"></label>
      <div class="campos"><label class="campo"><span>E-mail</span><input name="email" type="email" value="${h(p.email || '')}"></label>
        <label class="campo"><span>WhatsApp</span><input name="whatsapp" value="${h(p.whatsapp || '')}"></label></div>
      <div class="campos"><label class="campo"><span>CPF ou CNPJ</span><input name="documento" value="${h(p.documento || '')}"></label>
        <label class="campo"><span>Chave Pix</span><input name="chave_pix" value="${h(p.chave_pix || '')}"></label></div>
      <label class="campo"><span>Tipo</span><select name="tipo">${Object.entries(TIPO).map(([v, n]) => `<option value="${v}"${p.tipo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`,
    rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="salvar">Salvar</button>',
  });
  $('#salvar', j.el).onclick = async () => {
    try { await api(p.id ? `/parceiros/${p.id}` : '/parceiros', { metodo: p.id ? 'PUT' : 'POST', corpo: lerForm(j.el) }); j.fechar(); avisar('Parceiro salvo'); depois(); } catch (e) { avisar(e.message, true); }
  };
}

const mesNome = (iso) => { const t = new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const STATUS_MES = { em_andamento: '<span class="tag az">Em andamento</span>', pendente: '<span class="tag am">Pendente</span>', pago: '<span class="tag ok">Pago</span>' };
const regraTxt = (r) => (r ? `${Number(r.percentual)}% · ${r.regra === 'primeira' ? 'só a 1ª mensalidade' : 'todas as mensalidades'}` : '—');

async function detalhe(id) {
  const p = await api(`/parceiros/${id}`);
  main.innerHTML = `<a class="voltar" href="/painel/parceiros">‹ Parceiros</a>
    <div class="cabeca"><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><h1>${h(p.nome)}</h1><span class="tag az">${TIPO[p.tipo]}</span>
        ${p.cupom ? `<span class="mono" style="background:#FAF7EF;border:1px solid #ECE6D8;padding:3px 9px;border-radius:6px;color:#1E3A5F">${h(p.cupom)}</span>` : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${p.cupom ? '<button class="btn" id="link">Copiar link do parceiro</button>' : ''}<button class="btn leve" id="ed">Editar parceiro</button></div></div>
    <section class="card"><div class="campos" style="gap:16px 40px">
      ${[['E-mail', p.email], ['WhatsApp', p.whatsapp], ['CPF ou CNPJ', p.documento]].map(([l, v]) => `<div><div class="mini">${l}</div><b style="font-weight:500">${h(v || '—')}</b></div>`).join('')}
      <div><div class="mini">Chave Pix</div><b style="font-weight:500">${h(p.chave_pix || '—')}</b> ${p.chave_pix ? '<button class="btn leve pq" id="pix">Copiar</button>' : ''}</div></div></section>
    <section class="card"><h2>Comissões por mês</h2>
      <div class="tabela-wrap" style="border:0"><table class="t" style="min-width:700px"><thead><tr><th>Mês</th><th>Famílias</th><th>Pagamentos</th><th>Comissão</th><th>Status</th><th></th></tr></thead><tbody>
        ${p.meses.map((m) => `<tr><td><button class="link" data-mes="${m.mes}">${mesNome(m.mes)}</button></td><td>${m.familias}</td><td>${m.pagamentos}</td>
          <td><b>${dinheiro(m.valor)}</b></td><td>${STATUS_MES[m.status]}${m.pago_em ? ` <span class="mini">em ${dataBR(m.pago_em, true)}</span>` : ''}</td>
          <td class="acoes">${m.status === 'pendente' ? `<button class="btn pq" data-pagar="${m.mes}" data-valor="${m.valor}">Registrar pagamento</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Ainda não há pagamentos com o cupom deste parceiro.</td></tr>'}
      </tbody></table></div></section>
    <section class="card"><h2>Quem usou o cupom</h2>
      <div class="tabela-wrap" style="border:0"><table class="t" style="min-width:700px"><thead><tr><th>Assinante</th><th>Assinatura</th><th>Assinou em</th><th>Status</th><th>Regra de comissão</th></tr></thead><tbody>
        ${p.familias.map((f) => `<tr><td>${h(f.nome)} <span class="mini">· ${h(f.assinante_codigo)}</span></td><td><a href="/painel/assinatura?id=${f.id}">${h(f.codigo)}</a></td>
          <td>${dataBR(f.criado_em, true)}</td><td>${({ ativa: '<span class="tag ok">Ativa</span>', aguardando_pagamento: '<span class="tag pen">Aguardando pagamento</span>', cancelada: '<span class="tag off">Cancelada</span>' })[f.status]}</td>
          <td class="mini">${regraTxt(f.regra_comissao)}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Ninguém usou o cupom ainda.</td></tr>'}
      </tbody></table></div></section>`;
  $('#ed').onclick = () => janela(p, () => detalhe(id));
  $('#link')?.addEventListener('click', () => copiar(`${location.origin}/?cupom=${encodeURIComponent(p.cupom)}`, 'Link do parceiro copiado'));
  $('#pix')?.addEventListener('click', () => copiar(p.chave_pix, 'Chave Pix copiada'));
  $$('[data-mes]').forEach((b) => b.onclick = async () => {
    const itens = await api(`/parceiros/${id}/meses/${b.dataset.mes}`);
    abrirJanela({
      titulo: `Comissão de ${mesNome(b.dataset.mes)}`, largo: true,
      conteudo: `<div class="tabela-wrap"><table class="t"><thead><tr><th>Assinante</th><th>Assinatura</th><th>Pago em</th><th>Valor pago</th><th>Comissão</th></tr></thead><tbody>
        ${itens.map((i) => `<tr><td>${h(i.assinante)}</td><td>${h(i.assinatura)}</td><td>${dataBR(i.pago_em, true)}</td><td>${dinheiro(i.valor_pago)}</td><td><b>${dinheiro(i.comissao)}</b>${Number(i.comissao) === 0 ? ' <span class="mini">(só a 1ª)</span>' : ''}</td></tr>`).join('')}
        </tbody></table></div>`,
    });
  });
  $$('[data-pagar]').forEach((b) => b.onclick = () => {
    const j = abrirJanela({
      titulo: 'Registrar pagamento', subtitulo: `${mesNome(b.dataset.pagar)} · ${dinheiro(b.dataset.valor)}`,
      conteudo: `<div class="campos"><label class="campo"><span>Data do pagamento</span><input type="date" name="pago_em" value="${hojeISO()}"></label>
          <label class="campo"><span>Valor pago</span><input name="valor" inputmode="decimal" value="${Number(b.dataset.valor).toFixed(2)}"></label></div>
        <label class="campo"><span>Observação</span><textarea name="observacao" placeholder="Ex.: Pix enviado"></textarea></label>`,
      rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="ok">Registrar</button>',
    });
    $('#ok', j.el).onclick = async () => {
      try { await api(`/parceiros/${id}/meses/${b.dataset.pagar}/pagar`, { metodo: 'POST', corpo: lerForm(j.el) }); j.fechar(); avisar('Pagamento registrado'); detalhe(id); } catch (e) { avisar(e.message, true); }
    };
  });
}

const { id } = params();
(id ? detalhe(id) : lista()).catch((e) => avisar(e.message, true));
