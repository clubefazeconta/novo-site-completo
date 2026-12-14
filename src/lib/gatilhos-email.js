// Quando cada e-mail automático sai. Roda a cada 5 minutos (e logo depois de pagamentos e etiquetas).
// - Recebemos seu cadastro: 30 minutos depois de virar lead (o e-mail digitado no carrinho), se ainda não pagou (leads das últimas 24h).
// - Pagamento confirmado: quando o envio do mês é criado (pagamento confirmado).
// - Pedido despachado: logística própria na hora da etiqueta; Melhor Envio quando o rastreio aparece.
// - Entregue: quando o envio vira Entregue (com o link da pesquisa, que vale até o próximo pagamento).
// - Lembrete da pesquisa: faltando 3 dias ou menos para o prazo, se ainda não respondeu (e no mínimo 1 dia depois do "Entregue").
const crypto = require('crypto');
const { q, many } = require('../db');
const email = require('./email');
const pesquisa = require('./pesquisa');
const { hojeISO } = require('./util');

const primeiro = (nome) => String(nome || '').split(' ')[0];

async function cadastrosRecebidos() {
  const leads = await many(`SELECT l.*, cd.nome AS cor FROM leads l LEFT JOIN cores_diario cd ON cd.id = l.cor_diario_id
    WHERE l.convertido_em IS NULL AND l.parceiro_id IS NULL AND l.email_cadastro_enviado_em IS NULL AND coalesce(l.temperatura, '') <> 'perdido'
      AND l.criado_em <= now() - interval '30 minutes' AND l.criado_em > now() - interval '24 hours'
    ORDER BY l.id LIMIT 50`);
  for (const l of leads) {
    const membros = await many('SELECT nome FROM membros WHERE lead_id = $1 ORDER BY ordem, id', [l.id]);
    // Link do carrinho já preenchido, válido por 7 dias (o mesmo da tela de Leads).
    const token = 'L-' + crypto.randomBytes(6).toString('base64url');
    await q(`INSERT INTO links_pagamento (token, tipo, lead_id, expira_em) VALUES ($1, 'primeira', $2, now() + interval '7 days')`, [token, l.id]);
    const resumo = [membros.length ? `Membros: ${membros.map((m) => primeiro(m.nome)).join(', ')}` : null, l.cor && membros.length ? `Cor do Caderno Faz e Conta: ${l.cor}` : null].filter(Boolean).join('\n');
    const r = await email.enviar('cadastro_recebido', l.email, {
      nome: primeiro(l.nome), resumo_cadastro: resumo, link_pagamento: `${email.siteUrl()}/carrinho/${token}`,
    }, `lead:${l.id}`);
    if (r === 'enviado' || r === 'ja_enviado') await q('UPDATE leads SET email_cadastro_enviado_em = now() WHERE id = $1', [l.id]);
  }
}

async function pagamentosConfirmados() {
  const envios = await many(`SELECT e.id, s.nome, s.email FROM envios e JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    WHERE NOT e.antigo AND e.cobranca_id IS NOT NULL AND e.status <> 'cancelada' AND e.pago_em IS NOT NULL
      AND e.pago_confirmado_em > now() - interval '2 days'
      AND NOT EXISTS (SELECT 1 FROM cobrancas ch WHERE ch.id = e.cobranca_id AND ch.historica)
      AND NOT EXISTS (SELECT 1 FROM emails_enviados x WHERE x.chave = 'pagamento_confirmado' AND x.referencia = 'envio:' || e.id AND x.status = 'enviado')
    ORDER BY e.id LIMIT 50`);
  for (const e of envios) {
    await email.enviar('pagamento_confirmado', e.email, { nome: primeiro(e.nome), link_painel: `${email.siteUrl()}/minha-conta` }, `envio:${e.id}`);
  }
}

async function pedidosDespachados() {
  const envios = await many(`SELECT e.id, e.logistica, e.rastreio, e.entregador, s.nome, s.email FROM envios e
    JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    WHERE NOT e.antigo AND e.status IN ('enviado', 'entregue') AND e.etiqueta_gerada_em > now() - interval '5 days'
      AND (e.logistica = 'propria' OR e.rastreio IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM emails_enviados x WHERE x.chave = 'pedido_despachado' AND x.referencia = 'envio:' || e.id AND x.status = 'enviado')
    ORDER BY e.id LIMIT 50`);
  for (const e of envios) {
    // {rastreio}: o código (ou o aviso da entrega própria). {link_rastreio}: o link do rastreio, que vira o botão "Rastrear pedido".
    const propria = e.logistica === 'propria';
    const rastreio = propria ? 'a entrega é feita pela nossa equipe, sem código de rastreio.' : e.rastreio;
    const linkRastreio = propria ? '' : `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(e.rastreio)}`;
    await email.enviar('pedido_despachado', e.email, { nome: primeiro(e.nome), rastreio, link_rastreio: linkRastreio }, `envio:${e.id}`);
  }
}

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);

async function enviosComPesquisaAberta(extra) {
  const lista = await many(`SELECT e.id, e.status, e.entregue_em, e.antigo, a.dia_pagamento, s.nome, s.email FROM envios e
    JOIN assinaturas a ON a.id = e.assinatura_id JOIN assinantes s ON s.id = a.assinante_id
    WHERE NOT e.antigo AND e.status = 'entregue' AND e.entregue_em >= $1::date - 40
      AND NOT EXISTS (SELECT 1 FROM respostas_pesquisa r WHERE r.envio_id = e.id) ${extra}
    ORDER BY e.id LIMIT 100`, [hojeISO()]);
  return lista.filter((e) => pesquisa.situacao(e, e.dia_pagamento, false) === 'aberta');
}

async function entregues() {
  const lista = await enviosComPesquisaAberta(`AND e.entregue_em >= $1::date - 3
    AND NOT EXISTS (SELECT 1 FROM emails_enviados x WHERE x.chave = 'entregue' AND x.referencia = 'envio:' || e.id AND x.status = 'enviado')`);
  for (const e of lista) {
    await email.enviar('entregue', e.email, {
      nome: primeiro(e.nome), prazo_pesquisa: dm(pesquisa.prazo(e.entregue_em, e.dia_pagamento)), link_pesquisa: pesquisa.link(email.siteUrl(), e.id),
    }, `envio:${e.id}`);
  }
}

async function lembretesPesquisa() {
  const lista = await enviosComPesquisaAberta(`
    AND EXISTS (SELECT 1 FROM emails_enviados x WHERE x.chave = 'entregue' AND x.referencia = 'envio:' || e.id AND x.status = 'enviado' AND x.criado_em < now() - interval '1 day')
    AND NOT EXISTS (SELECT 1 FROM emails_enviados x WHERE x.chave = 'lembrete_pesquisa' AND x.referencia = 'envio:' || e.id AND x.status = 'enviado')`);
  const hoje = hojeISO();
  for (const e of lista) {
    const p = pesquisa.prazo(e.entregue_em, e.dia_pagamento);
    if (diasEntre(hoje, p) > 3) continue;
    await email.enviar('lembrete_pesquisa', e.email, { nome: primeiro(e.nome), prazo_pesquisa: dm(p), link_pesquisa: pesquisa.link(email.siteUrl(), e.id) }, `envio:${e.id}`);
  }
}

let rodando = false;
async function processarEmails() {
  if (rodando || !email.configurado()) return;
  rodando = true;
  try {
    await cadastrosRecebidos();
    await pagamentosConfirmados();
    await pedidosDespachados();
    await entregues();
    await lembretesPesquisa();
  } catch (err) {
    console.error('e-mails automáticos:', err.message);
  } finally {
    rodando = false;
  }
}

// Dispara logo depois de um evento (pagamento, etiqueta, rastreio), sem segurar a resposta.
const dispararEmails = () => setImmediate(() => processarEmails());

module.exports = { processarEmails, dispararEmails };
