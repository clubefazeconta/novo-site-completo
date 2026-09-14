const pool = require('../db');

// Envia e-mail via API HTTP do Resend (em vez de SMTP direto), porque o
// Railway bloqueia conexões SMTP de saída — a API por HTTPS não tem esse problema.
async function enviarCodigoLogin(destinatario, codigo) {
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Faz & Conta <codigo@clubefazeconta.com.br>',
      to: [destinatario],
      subject: 'Seu código de acesso — Faz & Conta',
      html: `<p>Seu código de acesso é: <strong style="font-size:20px;">${codigo}</strong></p><p>Ele expira em 10 minutos.</p>`,
    }),
  });

  if (!resposta.ok) {
    const detalhe = await resposta.text();
    throw new Error(`Falha ao enviar e-mail via Resend: ${resposta.status} — ${detalhe}`);
  }
}

// O link do Melhor Rastreio precisa do "slug" da transportadora na URL,
// não só do código — mapa manual pros nomes que a API devolve; nome
// desconhecido cai num slug "genérico" em vez de um link quebrado.
const SLUGS_TRANSPORTADORA = {
  'correios': 'correios', 'jadlog': 'jadlog', 'loggi': 'loggi', 'buslog': 'buslog',
  'jet': 'jet', 'j&t': 'jet', 'j&t express': 'jet',
  'latam cargo': 'latam', 'azul cargo express': 'azul',
};

function linkMelhorRastreio(codigoRastreio, transportadora) {
  const slug = SLUGS_TRANSPORTADORA[(transportadora || '').toLowerCase().trim()];
  if (!slug) return `https://www.melhorrastreio.com.br/app/rastreio/${codigoRastreio}`;
  return `https://www.melhorrastreio.com.br/app/${slug}/${codigoRastreio}`;
}

// Todos os e-mails "de evento" (pagamento, produção, envio, entrega) usam
// um modelo salvo no banco, editável pelo painel — inclusive um interruptor
// "ativo" por tipo, pra dar pra desligar um aviso sem mexer em código.
// Devolve true se mandou de verdade, false se esse tipo está desligado.
async function enviarTemplate(tipo, destinatario, variaveis) {
  const resultado = await pool.query('SELECT assunto, corpo, ativo FROM templates_email WHERE tipo = $1', [tipo]);
  const template = resultado.rows[0];
  if (!template || !template.ativo) return false;

  let assunto = template.assunto;
  let corpo = template.corpo;
  for (const [chave, valor] of Object.entries(variaveis)) {
    const regex = new RegExp(`{{\\s*${chave}\\s*}}`, 'g');
    assunto = assunto.replace(regex, valor);
    corpo = corpo.replace(regex, valor);
  }

  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Faz & Conta <contato@clubefazeconta.com.br>', to: [destinatario], subject: assunto, html: corpo }),
  });
  if (!resposta.ok) throw new Error(`Falha ao enviar e-mail (${tipo}) via Resend: ${resposta.status} — ${await resposta.text()}`);
  return true;
}

async function enviarCodigoRastreio(destinatario, nomeCliente, codigoRastreio, transportadora) {
  return enviarTemplate('enviado', destinatario, {
    nome: nomeCliente, codigoRastreio,
    linkRastreio: linkMelhorRastreio(codigoRastreio, transportadora),
  });
}

async function enviarPagamentoConfirmado(destinatario, nomeCliente, valor) {
  return enviarTemplate('pagamento_confirmado', destinatario, { nome: nomeCliente, valor: Number(valor).toFixed(2) });
}

async function enviarEntrouProducao(destinatario, nomeCliente) {
  return enviarTemplate('entrou_producao', destinatario, { nome: nomeCliente });
}

async function enviarEntregue(destinatario, nomeCliente) {
  return enviarTemplate('entregue', destinatario, { nome: nomeCliente });
}

module.exports = { enviarCodigoLogin, enviarCodigoRastreio, enviarPagamentoConfirmado, enviarEntrouProducao, enviarEntregue };
