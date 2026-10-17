import { montarPagina } from '/painel/js/core.js';
const main = montarPagina('relatorios', 'Relatórios');
main.innerHTML = `<h1>Relatórios</h1>
  <div class="card" style="max-width: 640px"><span class="tag am" style="align-self:flex-start">Próxima etapa</span>
  <p style="margin:0">Esta tela depende dos pagamentos do Asaas e entra na próxima etapa da programação.</p></div>`;
