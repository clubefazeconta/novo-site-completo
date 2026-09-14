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
// não só do código — por isso guardamos qual transportadora foi usada em
// cada envio. Mapa manual pros nomes que a API devolve; nome desconhecido
// cai num slug "genérico" (deixa o link sem o trecho da transportadora,
// melhor que link quebrado apontando pro formato errado).
const SLUGS_TRANSPORTADORA = {
  'correios': 'correios',
  'jadlog': 'jadlog',
  'loggi': 'loggi',
  'buslog': 'buslog',
  'jet': 'jet',
  'j&t': 'jet',
  'j&t express': 'jet',
  'latam cargo': 'latam',
  'azul cargo express': 'azul',
};

function linkMelhorRastreio(codigoRastreio, transportadora) {
  const slug = SLUGS_TRANSPORTADORA[(transportadora || '').toLowerCase().trim()];
  if (!slug) return `https://www.melhorrastreio.com.br/app/rastreio/${codigoRastreio}`;
  return `https://www.melhorrastreio.com.br/app/${slug}/${codigoRastreio}`;
}

async function enviarCodigoRastreio(destinatario, nomeCliente, codigoRastreio, transportadora) {
  const link = linkMelhorRastreio(codigoRastreio, transportadora);
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Faz & Conta <contato@clubefazeconta.com.br>',
      to: [destinatario],
      subject: 'Sua box já saiu pra entrega! 📦',
      html: `<p>Oi, ${nomeCliente}!</p>
        <p>Sua box da Faz & Conta desse mês já foi postada e está a caminho.</p>
        <p>Código de rastreio: <strong style="font-size:18px;">${codigoRastreio}</strong></p>
        <p>Você pode acompanhar o rastreio pelo site da transportadora ou pelo <a href="${link}">Melhor Rastreio</a>.</p>`,
    }),
  });

  if (!resposta.ok) {
    const detalhe = await resposta.text();
    throw new Error(`Falha ao enviar e-mail de rastreio via Resend: ${resposta.status} — ${detalhe}`);
  }
}

async function enviarPagamentoConfirmado(destinatario, nomeCliente, valor) {
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Faz & Conta <contato@clubefazeconta.com.br>',
      to: [destinatario],
      subject: 'Pagamento confirmado! 💛',
      html: `<p>Oi, ${nomeCliente}!</p><p>Seu pagamento de R$ ${Number(valor).toFixed(2)} foi confirmado. Sua box já entra na fila de produção.</p>`,
    }),
  });
  if (!resposta.ok) throw new Error(`Falha ao enviar e-mail de pagamento: ${resposta.status} — ${await resposta.text()}`);
}

async function enviarEntrouProducao(destinatario, nomeCliente) {
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Faz & Conta <contato@clubefazeconta.com.br>',
      to: [destinatario],
      subject: 'Sua box entrou em produção! 📦',
      html: `<p>Oi, ${nomeCliente}!</p><p>Sua box da Faz & Conta desse mês já está sendo preparada. Assim que for postada, você recebe o código de rastreio por aqui.</p>`,
    }),
  });
  if (!resposta.ok) throw new Error(`Falha ao enviar e-mail de produção: ${resposta.status} — ${await resposta.text()}`);
}

async function enviarEntregue(destinatario, nomeCliente) {
  const resposta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Faz & Conta <contato@clubefazeconta.com.br>',
      to: [destinatario],
      subject: 'Sua box chegou! 🎉',
      html: `<p>Oi, ${nomeCliente}!</p><p>Sua box da Faz & Conta desse mês acabou de ser entregue. Aproveitem juntos! 💛</p>`,
    }),
  });
  if (!resposta.ok) throw new Error(`Falha ao enviar e-mail de entrega: ${resposta.status} — ${await resposta.text()}`);
}

module.exports = { enviarCodigoLogin, enviarCodigoRastreio, enviarPagamentoConfirmado, enviarEntrouProducao, enviarEntregue };
