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

async function enviarCodigoRastreio(destinatario, nomeCliente, codigoRastreio) {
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
        <p>Você pode acompanhar o rastreio pelo site da transportadora ou pelo <a href="https://rastreio.melhorrastreio.com.br/rastrear/${codigoRastreio}">Melhor Rastreio</a>.</p>`,
    }),
  });

  if (!resposta.ok) {
    const detalhe = await resposta.text();
    throw new Error(`Falha ao enviar e-mail de rastreio via Resend: ${resposta.status} — ${detalhe}`);
  }
}

module.exports = { enviarCodigoLogin, enviarCodigoRastreio };
