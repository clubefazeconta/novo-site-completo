import { api, h, $, $$, montarPagina, avisar, abrirJanela, confirmar, dinheiro, dataBR, lerForm, params, pessoa, opcoesGenero, idade, ICONE } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Ficha da assinatura');
const { id } = params();
const STATUS = { ativa: '<span class="tag ok">Ativa</span>', aguardando_pagamento: '<span class="tag pen">Aguardando pagamento</span>', cancelada: '<span class="tag off">Cancelada</span>' };
const ENVIO = { pagamento_confirmado: ['Pagamento confirmado', 'az'], em_producao: ['Em produção', 'am'], embalado: ['Embalado', 'am'], enviado: ['Enviado', 'az'], entregue: ['Entregue', 'ok'] };
const COB = { prevista: ['Próxima cobrança', 'off'], paga: ['Paga', 'ok'], recusada: ['Recusada', 'pen'], vencida_sem_resposta: ['Vencida sem resposta', 'am'] };

const boxNome = (e) => (e.box_tipo === 'tematica' ? h(e.box_nome) : e.box_numero ? `Box ${e.box_numero}` : '—');

async function carregar() {
  const a = await api(`/assinaturas/${id}`);
  const cancelada = a.status === 'cancelada';
  main.innerHTML = `<a class="voltar" href="/painel/assinantes?aba=assinaturas">‹ Assinantes</a>
    <section class="card" style="flex-direction:row;flex-wrap:wrap;gap:14px 24px;align-items:center;justify-content:space-between">
      <div class="grupo" style="gap:4px"><div style="display:flex;gap:10px;align-items:center"><h1 style="font-size:28px">${h(a.codigo)}</h1>${STATUS[a.status]}</div>
        <span class="sub"><a href="/painel/assinante?id=${a.assinante_id}"><b>${h(a.nome)} · ${h(a.assinante_codigo)}</b></a> · desde ${dataBR(a.criado_em, true)}${a.dia_pagamento ? ` · pagamento todo dia ${a.dia_pagamento}` : ''} · ${dinheiro(a.valor_mensal)}/mês</span>
        <span class="mini">Assinatura no Asaas: <span class="mono" style="color:#1E3A5F">${h(a.asaas_assinatura_id || 'não vinculada')}</span>${a.origem === 'existente' ? ' · cadastrada como assinante existente' : ''}</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${cancelada ? '<button class="btn" id="reativar">Reativar</button>' : '<button class="btn sec" id="link" title="Entra junto com a integração do Asaas" aria-disabled="true">Gerar link de pagamento</button><button class="btn sec" id="cancelar" style="border-color:#C24E2E;color:#9A3A1E">Cancelar assinatura</button>'}
      </div></section>
    ${cancelada ? `<div class="aviso am">Cancelada em ${dataBR(a.cancelada_em, true)}${a.motivo_cancelamento ? ` · motivo: ${h(a.motivo_cancelamento)}` : ''}. Ao reativar, a jornada e o ciclo do diário continuam de onde pararam.</div>` : ''}
    <div class="colunas">
      <div style="flex:1 1 640px;min-width:0" class="grupo">
        <section class="card"><h2>Histórico de envios</h2><div class="tabela-wrap" style="border:0"><table class="t" style="min-width:680px">
          <thead><tr><th>Envio</th><th>Box</th><th>Pagamento</th><th>Envio</th><th>Rastreio</th><th>Status</th><th>Pesquisa</th></tr></thead><tbody>
          ${a.envios.map((e) => `<tr><td><b>${h(e.codigo)}</b></td><td>${boxNome(e)}${e.atividade ? ` · <span class="mini">${h(e.atividade)}</span>` : ''}</td><td>${dataBR(e.pago_em)}</td><td>${dataBR(e.enviado_em)}</td>
            <td>${e.logistica === 'propria' ? h(e.entregador || 'Logística própria') : e.rastreio ? `<a href="https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(e.rastreio)}" target="_blank" rel="noopener">${h(e.rastreio)}</a>` : '—'}</td>
            <td><span class="tag ${ENVIO[e.status][1]}">${ENVIO[e.status][0]}</span></td>
            <td>${e.respostas ? `<button class="link" data-resp="${e.id}" data-cod="${h(e.codigo)}">Ver resposta</button>` : e.antigo ? '<span class="mini">Prazo encerrado</span>' : '<span class="mini">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhum envio ainda.</td></tr>'}
          </tbody></table></div></section>
        <section class="card"><h2>Pagamentos</h2><div class="tabela-wrap" style="border:0"><table class="t" style="min-width:620px">
          <thead><tr><th>Data</th><th>Cobrança no Asaas</th><th>Valor</th><th>Desconto</th><th>Situação</th><th>Envio</th></tr></thead><tbody>
          ${a.cobrancas.map((c) => `<tr><td>${dataBR(c.pago_em || c.vencimento, true)}</td><td class="mono">${h(c.asaas_cobranca_id || '—')}</td><td>${dinheiro(c.valor_pago ?? c.valor_cheio)}</td>
            <td>${Number(c.desconto) ? dinheiro(c.desconto) : '—'}</td><td><span class="tag ${COB[c.situacao][1]}">${COB[c.situacao][0]}</span></td><td>${h(c.envio || '—')}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Os pagamentos aparecem aqui quando o Asaas estiver conectado.</td></tr>'}
          </tbody></table></div></section>
      </div>
      <div style="flex:1 1 340px;min-width:0" class="grupo">
        <section class="card"><div class="barra"><h2>Membros</h2>${cancelada ? '' : '<button class="link" id="addm">+ Adicionar</button>'}</div>
          <div class="grupo" style="gap:8px">${a.membros.map((m) => `<div class="linha-membro">${pessoa(m.genero)}<span class="nome"><b>${h(m.nome)}</b>${m.nascimento ? ` · ${idade(m.nascimento)} anos` : ''} <span class="mini">${m.tipo === 'extra' ? '· extra' : m.tipo === 'crianca' ? '· criança' : '· adulto'}</span></span>
            <button class="link" data-edm="${m.id}">Editar</button>${m.tipo === 'extra' && !cancelada ? `<button class="x" data-rmm="${m.id}" aria-label="Remover ${h(m.nome)}">${ICONE.x}</button>` : ''}</div>`).join('')}</div>
          <span class="mini">Membro extra: + valor do membro extra a partir da próxima cobrança. Remover reduz também a partir da próxima.</span></section>
        <section class="card"><div class="barra"><h2>Endereço</h2><button class="link" id="ende">Editar</button></div>
          <span style="line-height:1.55">${a.rua ? `${h(a.rua)}, ${h(a.numero)}${a.complemento ? ', ' + h(a.complemento) : ''}<br>${h(a.bairro)} · ${h(a.cidade)}/${h(a.uf)} · ${h(String(a.cep || '').replace(/^(\d{5})(\d{3})$/, '$1-$2'))}` : '<span class="mini">Sem endereço</span>'}</span>
          <span class="mini">A mudança vale para envios que ainda não foram despachados.</span></section>
        <section class="card"><div class="barra"><h2>Cor do diário</h2><button class="link" id="cor">Trocar</button></div>
          <div style="display:flex;gap:10px;align-items:center">${a.cor_hex ? `<span class="ponto" style="width:22px;height:22px;border-radius:6px;background:${h(a.cor_hex)}"></span>` : ''}${h(a.cor_nome || 'Não escolhida')}</div>
          <span class="mini">Jornada: próxima é a Box ${a.proxima_box_numero} · ${a.meses_pagos} mês(es) pagos (novo diário nos meses 1, 13, 25…).</span></section>
        <section class="card"><h2>Cupom</h2><span>${a.cupom ? `<b class="mono" style="font-size:13px;color:#1E3A5F">${h(a.cupom)}</b>${a.parceiro ? ' · ' + h(a.parceiro) : ' · interno'} · ${a.cupom_tipo === 'percentual' ? Number(a.cupom_valor) + '%' : dinheiro(a.cupom_valor)} ${a.cupom_aplica_em === 'todas' ? 'em todas' : 'no 1º mês'}` : '<span class="mini">Sem cupom</span>'}</span></section>
        <section class="card"><h2>Observações</h2><textarea class="entrada" id="obs" rows="4" placeholder="Anotações internas sobre a família">${h(a.observacoes || '')}</textarea>
          <button class="btn leve pq" id="salvarobs" style="align-self:flex-end">Salvar observações</button></section>
      </div>
    </div>`;

  $('#salvarobs').onclick = async () => { await api(`/assinaturas/${id}/observacoes`, { metodo: 'PUT', corpo: { observacoes: $('#obs').value } }); avisar('Observações salvas'); };
  $('#link')?.addEventListener('click', () => avisar('O link de pagamento entra junto com a integração do Asaas.'));
  $('#cancelar')?.addEventListener('click', () => {
    const j = abrirJanela({
      titulo: `Cancelar ${a.codigo}?`,
      conteudo: `<p style="margin:0;line-height:1.55">A recorrência é encerrada e não haverá novas cobranças. Box que já foi paga continua sendo produzida e enviada.</p>
        <label class="campo"><span>Motivo (opcional)</span><input name="motivo"></label>`,
      rodape: '<button class="btn leve" data-fechar>Voltar</button><button class="btn perigo" id="ok">Cancelar assinatura</button>',
    });
    $('#ok', j.el).onclick = async () => { try { await api(`/assinaturas/${id}/cancelar`, { metodo: 'POST', corpo: lerForm(j.el) }); j.fechar(); avisar('Assinatura cancelada'); carregar(); } catch (e) { avisar(e.message, true); } };
  });
  $('#reativar')?.addEventListener('click', async () => {
    if (!(await confirmar(`Reativar ${a.codigo}?`, 'A jornada e o ciclo do diário continuam de onde pararam.', 'Reativar'))) return;
    try { await api(`/assinaturas/${id}/reativar`, { metodo: 'POST' }); avisar('Assinatura reativada'); carregar(); } catch (e) { avisar(e.message, true); }
  });
  const janelaMembro = (m) => {
    const j = abrirJanela({
      titulo: m ? 'Editar membro' : 'Adicionar membro',
      conteudo: `<label class="campo"><span>Nome</span><input name="nome" value="${h(m?.nome || '')}"></label>
        <div class="campos"><label class="campo"><span>Data de nascimento</span><input type="date" name="nascimento" value="${h(m?.nascimento ? String(m.nascimento).slice(0, 10) : '')}"></label>
          <label class="campo"><span>Gênero</span><select name="genero">${opcoesGenero(m?.genero)}</select></label></div>
        ${m ? '' : `<div class="aviso am">A mensalidade passa de ${dinheiro(a.valor_mensal)} para ${dinheiro(a.valor_mensal)} + valor do membro extra, a partir da próxima cobrança.</div>`}`,
      rodape: `<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="ok">${m ? 'Salvar' : 'Adicionar'}</button>`,
    });
    $('#ok', j.el).onclick = async () => {
      try {
        await api(m ? `/assinaturas/${id}/membros/${m.id}` : `/assinaturas/${id}/membros`, { metodo: m ? 'PUT' : 'POST', corpo: lerForm(j.el) });
        j.fechar(); avisar('Membro salvo'); carregar();
      } catch (e) { avisar(e.message, true); }
    };
  };
  $('#addm')?.addEventListener('click', () => janelaMembro());
  $$('[data-edm]').forEach((b) => b.onclick = () => janelaMembro(a.membros.find((m) => m.id == b.dataset.edm)));
  $$('[data-rmm]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Remover membro?', 'A mensalidade diminui a partir da próxima cobrança.', 'Remover', true))) return;
    try { await api(`/assinaturas/${id}/membros/${b.dataset.rmm}`, { metodo: 'DELETE' }); carregar(); } catch (e) { avisar(e.message, true); }
  });
  $('#ende').onclick = () => {
    const j = abrirJanela({
      titulo: 'Endereço',
      conteudo: `<div class="campos"><label class="campo" style="flex:0 0 140px"><span>CEP</span><input name="cep" value="${h(a.cep || '')}"></label><label class="campo"><span>Rua</span><input name="rua" value="${h(a.rua || '')}"></label></div>
        <div class="campos"><label class="campo" style="flex:0 0 110px"><span>Número</span><input name="numero" value="${h(a.numero || '')}"></label><label class="campo"><span>Complemento</span><input name="complemento" value="${h(a.complemento || '')}"></label></div>
        <div class="campos"><label class="campo"><span>Bairro</span><input name="bairro" value="${h(a.bairro || '')}"></label><label class="campo"><span>Cidade</span><input name="cidade" value="${h(a.cidade || '')}"></label><label class="campo" style="flex:0 0 80px"><span>UF</span><input name="uf" maxlength="2" value="${h(a.uf || '')}"></label></div>`,
      rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="ok">Salvar</button>',
    });
    $('#ok', j.el).onclick = async () => { try { await api(`/assinaturas/${id}/endereco`, { metodo: 'PUT', corpo: lerForm(j.el) }); j.fechar(); avisar('Endereço salvo'); carregar(); } catch (e) { avisar(e.message, true); } };
  };
  $('#cor').onclick = async () => {
    const cores = await api('/config/cores');
    const j = abrirJanela({
      titulo: 'Cor do diário', conteudo: `<label class="campo"><span>Cor</span><select name="cor_diario_id">${cores.map((c) => `<option value="${c.id}"${a.cor_diario_id == c.id ? ' selected' : ''}>${h(c.nome)}</option>`).join('')}</select></label>
        <span class="mini">Vale para o próximo diário.</span>`,
      rodape: '<button class="btn leve" data-fechar>Cancelar</button><button class="btn" id="ok">Salvar</button>',
    });
    $('#ok', j.el).onclick = async () => { await api(`/assinaturas/${id}/cor`, { metodo: 'PUT', corpo: lerForm(j.el) }); j.fechar(); carregar(); };
  };
  $$('[data-resp]').forEach((b) => b.onclick = async () => {
    const rs = await api(`/envios/${b.dataset.resp}/respostas`);
    abrirJanela({
      titulo: `Pesquisa · ${b.dataset.cod}`,
      conteudo: rs.map((r) => `<div><div class="mini">${h(r.pergunta_texto)}</div>${r.foto_id ? `<img src="/arquivos/${r.foto_id}" alt="Foto enviada" style="max-width:220px;border-radius:10px;margin-top:6px">` : `<b>${h(Array.isArray(r.resposta) ? r.resposta.join(', ') : r.resposta === true ? 'Sim' : r.resposta === false ? 'Não' : r.resposta)}</b>`}</div>`).join(''),
    });
  });
}

carregar().catch((e) => avisar(e.message, true));
