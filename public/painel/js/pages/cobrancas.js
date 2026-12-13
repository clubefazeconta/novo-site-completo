// Cobranças: mensalidades vencidas, a vencer, recusadas e confirmadas. A equipe revisa e cobra à mão pelo WhatsApp.
import { api, h, $, $$, montarPagina, avisar, paginacao, debounce, dinheiro } from '/painel/js/core.js';

const main = montarPagina('cobrancas', 'Cobranças');
const estado = { aba: 'vencidas', pagina: 1, busca: '' };
const TH = 'padding: 12px 8px; font-weight: 600';
const TD = 'padding: 12px 8px; vertical-align: top';
const TAG = 'padding: 2px 8px; border-radius: 6px; font-weight: 600; font-size: 13px; white-space: nowrap';
const dmy = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '—');
const SIT = {
  vencida: ['Vencida', 'background: #FDE3D9; color: #9A3A1E;'],
  a_vencer: ['A vencer', 'background: #EDEBE6; color: #55525F;'],
  recusada: ['Recusada', 'background: #FDE3D9; color: #9A3A1E;'],
  confirmada: ['Confirmada', 'background: #E3F2EA; color: #24704B;'],
  estornada: ['Estornada', 'background: #EDEBE6; color: #9A3A1E;'],
};
const FORMA = { CREDIT_CARD: 'Cartão de crédito', DEBIT_CARD: 'Cartão de débito', PIX: 'Pix', BOLETO: 'Boleto', UNDEFINED: 'Não definida' };
const CARTAO = {
  credito: (c) => `<span style="color: #24704B">${h(c.cartao || 'Cartão de crédito')}</span>`,
  debito: () => `<span style="${TAG}; background: #FBEFC9; color: #6B4E00">Pagou no débito</span><div style="font-size: 12px; color: #6B7A90; margin-top: 3px">Sem cartão de crédito confirmado</div>`,
  nao_identificado: () => '<span style="color: #6B7A90">Não identificado</span>',
  mercadopago: () => '<span style="color: #6B7A90">No Mercado Pago</span>',
};

// Mensagem de cobrança (a equipe revisa antes de enviar).
function mensagem(c, link) {
  const nome = String(c.assinante || '').trim().split(/\s+/)[0];
  return `Olá, ${nome}! Tudo bem?\n\nEstamos organizando o próximo envio da sua box Faz e Conta e identificamos que a mensalidade com vencimento em ${dmy(c.vencimento)}, no valor de ${dinheiro(c.valor)}, ainda está pendente.\n\nVocê pode realizar o pagamento pelo link abaixo:\n\n${link}\n\nAssim que o pagamento for confirmado, seu envio poderá ser liberado.\n\nCaso tenha alguma dúvida, estamos à disposição!`;
}
const zap = (w) => { const d = String(w || '').replace(/\D/g, ''); return d.length >= 10 ? (d.length <= 11 ? `55${d}` : d) : null; };

main.style.gap = '18px';
main.innerHTML = `
  <h1 style="margin: 0; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 30px">Cobranças</h1>
  <div id="resumo" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px"></div>
  <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between">
    <div role="tablist" aria-label="Cobranças" id="abas" style="display: flex; flex-wrap: wrap; gap: 4px; background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 10px; padding: 4px"></div>
    <label style="display: flex; align-items: center; gap: 8px; background: #FFFFFF; border: 1.5px solid #DCD3BF; border-radius: 10px; padding: 0 12px; min-width: 280px">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>
      <input id="busca" aria-label="Buscar cobrança" placeholder="Nome, e-mail, A1001 ou pay_…" style="flex: 1 1 auto; border: 0; background: transparent; padding: 11px 0; font-family: inherit; font-size: 14px; color: #1E3A5F; outline: none">
    </label>
  </div>
  <div id="tabela"></div>
  <span style="font-size: 13px; color: #6B7A90; margin-top: -8px">Nenhuma mensagem é enviada sozinha: o botão abre o WhatsApp com o texto pronto para a equipe revisar e enviar, e guarda a data do contato. O link da mensagem é a página de pagamento do Asaas só no cartão de crédito (a fatura aceita débito, por isso não vai para a família). "Não identificado" quer dizer que o Asaas não informou o cartão, não que a assinatura esteja sem cartão.</span>
  <nav id="pg"></nav>`;
$('#busca').addEventListener('input', debounce((ev) => { estado.busca = ev.target.value; estado.pagina = 1; carregar(); }));

const card = (titulo, valor, nota, cor) => `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 6px">
  <span style="font-size: 13px; font-weight: 600; color: #4A5D78; display: flex; align-items: center; gap: 8px"><span style="width: 8px; height: 8px; border-radius: 50%; background: ${cor}"></span>${titulo}</span>
  <span style="font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 26px; line-height: 1">${valor}</span>
  <span style="font-size: 12px; color: #6B7A90">${nota}</span></div>`;

async function carregar() {
  try {
    const r = await api(`/cobrancas?aba=${estado.aba}&pagina=${estado.pagina}&busca=${encodeURIComponent(estado.busca)}`);
    const k = r.resumo;
    $('#resumo').innerHTML = [
      card('Total em atraso', dinheiro(k.total_atraso), `${k.vencidas} mensalidade${k.vencidas === 1 ? '' : 's'} vencida${k.vencidas === 1 ? '' : 's'}`, '#E5684B'),
      card('Inadimplentes', k.inadimplentes, 'assinaturas com vencida ou recusada', '#E5684B'),
      card('A vencer', k.a_vencer, 'mensalidades previstas', '#8A95A6'),
      card('Recusadas', k.recusadas, 'precisam de contato', '#E5684B'),
      card('Confirmadas', k.confirmadas_mes, 'pagas neste mês', '#3E9B6B'),
      card('Sem cartão confirmado', k.sem_cartao, 'pagaram no débito ou não identificado', '#D9A21B'),
    ].join('');
    const abas = [['vencidas', `Vencidas · ${k.vencidas}`], ['a_vencer', `A vencer · ${k.a_vencer}`], ['recusadas', `Recusadas · ${k.recusadas}`], ['sem_cartao', 'Sem cartão confirmado'], ['confirmadas', 'Confirmadas'], ['todas', 'Todas']];
    $('#abas').innerHTML = abas.map(([id, n]) => `<button type="button" role="tab" aria-selected="${estado.aba === id}" data-aba="${id}" style="${estado.aba === id ? 'background: #1E3A5F; color: #FDF9EF; font-weight: 600;' : 'background: transparent; color: #1E3A5F; font-weight: 500;'} font-family: inherit; font-size: 14px; border: 0; padding: 9px 14px; border-radius: 7px; cursor: pointer">${n}</button>`).join('');
    $$('[data-aba]').forEach((b) => b.onclick = () => { estado.aba = b.dataset.aba; estado.pagina = 1; carregar(); });

    const cols = ['Assinante', 'Valor', 'Vencimento', 'Atraso', 'Forma de pagamento', 'Cartão', 'Situação', 'Fatura no Asaas', 'Último contato', ''];
    const linhas = r.itens.map((c) => {
      const [st, cor] = SIT[c.situacao] || [c.situacao, ''];
      const w = zap(c.whatsapp);
      // Cobrar só o que venceu ou foi recusado. O link é a página de pagamento do Asaas só no crédito (não a fatura, que aceita débito).
      const aberta = ['vencida', 'recusada'].includes(c.situacao) && c.assinatura_status !== 'cancelada';
      return `<tr style="border-top: 1px solid #F0EBDF">
        <td style="${TD}; padding-left: 14px"><a href="/painel/assinatura?id=${c.assinatura_id}" style="font-weight: 600">${h(c.assinante)}</a><div style="font-size: 12px; color: #6B7A90">${h(c.assinatura)}${c.envio ? ` · envio ${h(c.envio)}` : ''}${c.assinatura_status === 'cancelada' ? ' · cancelada' : ''}</div></td>
        <td style="${TD}; white-space: nowrap">${dinheiro(c.valor)}</td>
        <td style="${TD}">${dmy(c.vencimento)}${c.pago_em ? `<div style="font-size: 12px; color: #24704B">pago ${dmy(c.pago_em)}</div>` : ''}</td>
        <td style="${TD}">${c.dias_atraso ? `<span style="${TAG}; background: #FDE3D9; color: #9A3A1E">${c.dias_atraso} dia${c.dias_atraso > 1 ? 's' : ''}</span>` : '—'}</td>
        <td style="${TD}">${h(FORMA[c.forma_pagamento] || c.forma_pagamento || '—')}</td>
        <td style="${TD}">${(CARTAO[c.cartao_situacao] || CARTAO.nao_identificado)(c)}</td>
        <td style="${TD}"><span style="${TAG}; ${cor}">${st}</span>${c.motivo ? `<div style="font-size: 12px; color: #9A3A1E; margin-top: 3px">${h(c.motivo)}</div>` : ''}</td>
        <td style="${TD}">${c.link_fatura ? `<a href="${h(c.link_fatura)}" target="_blank" rel="noopener">Abrir fatura</a>` : '—'}</td>
        <td style="${TD}; white-space: nowrap">${c.ultimo_contato_em ? dmy(String(c.ultimo_contato_em).slice(0, 10)) : '<span style="color: #6B7A90">Nunca</span>'}</td>
        <td style="${TD}; padding-right: 14px; text-align: right">${aberta && w ? `<a href="#" data-contato="${c.id}" data-w="${w}" style="display: inline-flex; align-items: center; gap: 6px; background: #3E9B6B; color: #FFFFFF; text-decoration: none; padding: 7px 12px; border-radius: 8px; font-weight: 600; font-size: 13px; white-space: nowrap">Cobrar no WhatsApp</a>` : aberta ? '<span style="font-size: 12px; color: #6B7A90">Sem WhatsApp</span>' : ''}</td>
      </tr>`;
    }).join('') || `<tr style="border-top: 1px solid #F0EBDF"><td colspan="${cols.length}" style="padding: 28px; text-align: center; color: #6B7A90">${estado.busca ? 'Nenhuma cobrança encontrada.' : 'Nada por aqui.'}</td></tr>`;
    $('#tabela').innerHTML = `<div style="background: #FFFFFF; border: 1px solid #ECE6D8; border-radius: 14px; overflow-x: auto">
      <table style="width: 100%; min-width: 1240px; border-collapse: collapse; font-size: 14px">
        <thead><tr style="text-align: left; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #4A5D78; background: #FAF7EF">${cols.map((c, i) => `<th style="${TH}${i === 0 ? '; padding-left: 14px' : ''}">${c}</th>`).join('')}</tr></thead>
        <tbody>${linhas}</tbody></table></div>`;
    $$('[data-contato]').forEach((a) => a.addEventListener('click', async (ev) => {
      ev.preventDefault();
      const c = r.itens.find((x) => String(x.id) === a.dataset.contato);
      const janela = window.open('', '_blank');
      try {
        const l = await api(`/assinaturas/${c.assinatura_id}/link-pendente`, { metodo: 'POST' });
        janela.location = `https://wa.me/${a.dataset.w}?text=${encodeURIComponent(mensagem(c, l.url))}`;
        await api(`/cobrancas/${c.id}/contato`, { metodo: 'POST' });
        setTimeout(carregar, 600);
      } catch (err) { janela?.close(); avisar(err.message, true); }
    }));
    paginacao($('#pg'), { pagina: estado.pagina, total: r.total, sufixo: estado.aba === 'confirmadas' ? 'mais recentes primeiro' : 'vencimento mais antigo primeiro', ir: (n) => { estado.pagina = n; carregar(); } });
  } catch (e) { avisar(e.message, true); }
}

carregar();
