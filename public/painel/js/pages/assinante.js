import { api, h, $, montarPagina, avisar, lerForm, params, cpfFormatado } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Ficha do assinante');
const { id } = params();
const SIT = { ok: '<span class="tag ok">Ativo</span>', pen: '<span class="tag pen">Pagamento pendente</span>', off: '<span class="tag off">Inativo</span>' };
const STATUS = { ativa: '<span class="tag ok">Ativa</span>', aguardando_pagamento: '<span class="tag pen">Aguardando pagamento</span>', cancelada: '<span class="tag off">Cancelada</span>' };

async function carregar() {
  const s = await api(`/assinantes/${id}`);
  main.style.maxWidth = '1150px';
  main.innerHTML = `<a class="voltar" href="/painel/assinantes">‹ Assinantes</a>
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><h1>${h(s.nome)}</h1><span class="sub">${h(s.codigo)}</span>${SIT[s.situacao]}
      <span class="mini">· Cliente no Asaas: <span class="mono" style="color:#1E3A5F">${h(s.asaas_cliente_id || 'não vinculado')}</span></span></div>
    <form class="card" id="f"><h2>Dados pessoais</h2>
      <div class="campos"><label class="campo"><span>Nome completo</span><input name="nome" value="${h(s.nome)}"></label><label class="campo"><span>CPF</span><input name="cpf" value="${h(cpfFormatado(s.cpf))}"></label></div>
      <div class="campos"><label class="campo"><span>E-mail</span><input name="email" type="email" value="${h(s.email)}"></label><label class="campo"><span>WhatsApp</span><input name="whatsapp" value="${h(s.whatsapp || '')}"></label></div>
      <ul class="mini" style="margin:0;padding-left:18px"><li>O e-mail é o login do painel do assinante. Ao trocar, o código de acesso passa a ir para o novo e-mail.</li><li>O sistema não deixa salvar um CPF que já pertence a outro assinante.</li></ul>
      <button class="btn" style="align-self:flex-end">Salvar alterações</button></form>
    <section class="card"><h2>Assinaturas</h2>
      ${s.assinaturas.map((a) => `<a href="/painel/assinatura?id=${a.id}" style="text-decoration:none;color:inherit;border:1px solid #ECE6D8;border-radius:12px;padding:14px 16px;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;justify-content:space-between">
        <span><b>${h(a.codigo)}</b> · ${a.membros} membros${a.dia_pagamento ? ` · todo dia ${a.dia_pagamento}` : ''} · próxima: Box ${a.proxima_box_numero}</span><span style="display:flex;gap:10px;align-items:center">${STATUS[a.status]} ›</span></a>`).join('')}</section>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api(`/assinantes/${id}`, { metodo: 'PUT', corpo: lerForm(e.target) }); avisar('Dados salvos'); carregar(); } catch (err) { avisar(err.message, true); }
  });
}

carregar().catch((e) => avisar(e.message, true));
