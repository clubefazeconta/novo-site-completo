import { api, h, $, montarPagina, avisar, lerForm, params, cpfFormatado, confirmar } from '/painel/js/core.js';

const main = montarPagina('assinantes', 'Ficha do assinante');
const { id } = params();
const OK = 'background: #E3F2EA; color: #24704B;', PEN = 'background: #FDE3D9; color: #9A3A1E;', OFF = 'background: #EDEBE6; color: #55525F;';
const SIT = { ok: ['Ativo', OK], pen: ['Pagamento pendente', PEN], off: ['Inativo', OFF] };
const STATUS = { ativa: ['Ativa', OK], aguardando_pagamento: ['Aguardando pagamento', PEN], cancelada: ['Cancelada', OFF] };
const SECAO = 'background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 22px; display: flex; flex-direction: column';
const H2 = "margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 20px";

document.head.insertAdjacentHTML('beforeend', `<style>
.fc-f{display:flex;flex-direction:column;gap:4px;flex:1 1 260px}
.fc-f label{font-size:12px;color:#4A5D78}
.fc-f input{border:1.5px solid #DCD3BF;border-radius:10px;padding:11px 12px;font-family:inherit;font-size:15px;color:#1E3A5F;background:#FFFFFF}
</style>`);

async function carregar() {
  const s = await api(`/assinantes/${id}`);
  const teste = s.assinaturas.every((a) => a.asaas_ambiente === 'sandbox');
  main.style.maxWidth = '1150px';
  main.style.gap = '18px';
  main.style.paddingTop = '24px';
  main.innerHTML = `
    <a href="/painel/assinantes" style="font-size: 13px; font-weight: 500">‹ Assinantes</a>
    <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
      <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">${h(s.nome)}</h1>
      <span style="font-size: 15px; color: #6B7A90">${h(s.codigo)}</span>
      <span style="font-size: 13px; color: #6B7A90">· Cliente no Asaas: <span style="font-family: ui-monospace, monospace; color: #1E3A5F">${h(s.asaas_cliente_id || 'não vinculado')}</span>${s.asaas_cliente_id?.startsWith('cus_') ? ` <a href="${s.asaas_web}/customerAccount/show/${encodeURIComponent(s.asaas_cliente_id)}" target="_blank" rel="noopener" style="font-size: 12px">abrir no Asaas</a>` : ''}</span>
      <span style="${SIT[s.situacao][1]} padding: 3px 10px; border-radius: 6px; font-weight: 600; font-size: 13px">${SIT[s.situacao][0]}</span>
    </div>

    <form id="f" style="${SECAO}; gap: 14px">
      <h2 style="${H2}">Dados pessoais</h2>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        <div class="fc-f"><label for="a-nome">Nome completo</label><input id="a-nome" name="nome" value="${h(s.nome)}"></div>
        <div class="fc-f"><label for="a-cpf">CPF</label><input id="a-cpf" name="cpf" inputmode="numeric" value="${h(cpfFormatado(s.cpf))}"></div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        <div class="fc-f"><label for="a-mail">E-mail</label><input id="a-mail" name="email" type="email" value="${h(s.email)}"></div>
        <div class="fc-f"><label for="a-wpp">WhatsApp</label><input id="a-wpp" name="whatsapp" value="${h(s.whatsapp || '')}"></div>
      </div>
      <ul style="margin: 0; padding-left: 18px; font-size: 12px; color: #6B7A90; display: flex; flex-direction: column; gap: 4px">
        <li>O e-mail é o login do painel do assinante. Ao trocar, o código de acesso passa a ir para o novo e-mail.</li>
        <li>O sistema não deixa salvar um CPF que já pertence a outro assinante.</li>
      </ul>
      <button type="submit" style="align-self: flex-end; border: 0; background: #F47C5A; color: #1E3A5F; padding: 11px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 600; cursor: pointer">Salvar alterações</button>
    </form>

    <section style="${SECAO}; gap: 12px">
      <h2 style="${H2}">Assinaturas</h2>
      ${s.assinaturas.map((a) => `<a href="/painel/assinatura?id=${a.id}" style="text-decoration: none; color: inherit; border: 1px solid #ECE6D8; border-radius: 12px; padding: 14px 16px; display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; justify-content: space-between">
        <span><b>${h(a.codigo)}</b> · ${a.membros} membros${a.dia_pagamento ? ` · todo dia ${a.dia_pagamento}` : ''} · ${a.status === 'cancelada' ? `parou na Box ${Math.max(0, a.proxima_box_numero - 1)}` : `próxima: Box ${a.proxima_box_numero}`}</span>
        <span style="display: flex; gap: 10px; align-items: center"><span style="${STATUS[a.status][1]} padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px">${STATUS[a.status][0]}</span><span aria-hidden="true">›</span></span>
      </a>`).join('') || '<span style="color: #6B7A90; font-size: 14px">Nenhuma assinatura.</span>'}
    </section>
    ${teste ? `<section style="${SECAO}; gap: 10px; border-color: #F2C9BB">
      <h2 style="${H2}">Excluir assinante de teste</h2>
      <span style="font-size: 14px; color: #4A5D78">Todas as assinaturas deste assinante são do ambiente de teste do Asaas. Excluir apaga o assinante, as assinaturas, membros, cobranças e o lead de origem. No Asaas nada muda.</span>
      <button type="button" id="excluir" class="btn perigo" style="align-self: flex-start">Excluir assinante</button>
    </section>` : ''}`;
  if (teste) $('#excluir').onclick = async () => {
    if (!await confirmar('Excluir assinante de teste?', `<b>${h(s.nome)}</b> (${h(s.codigo)}) e ${s.assinaturas.length === 1 ? 'a assinatura' : `as ${s.assinaturas.length} assinaturas`} serão apagados de vez. Não dá para desfazer.`, 'Excluir assinante', true)) return;
    try { await api(`/assinantes/${id}`, { metodo: 'DELETE' }); avisar('Assinante excluído'); setTimeout(() => { location.href = '/painel/assinantes'; }, 600); } catch (e) { avisar(e.message, true); }
  };
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api(`/assinantes/${id}`, { metodo: 'PUT', corpo: lerForm(e.target) }); avisar('Dados salvos'); carregar(); } catch (err) { avisar(err.message, true); }
  });
}

carregar().catch((e) => avisar(e.message, true));
