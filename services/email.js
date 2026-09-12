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

module.exports = { enviarCodigoLogin };
