const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false, // true só se a porta for 465
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  connectionTimeout: 10000, // desiste em 10s em vez de travar pra sempre
  greetingTimeout: 10000,
  socketTimeout: 10000,
});

async function enviarCodigoLogin(destinatario, codigo) {
  await transporter.sendMail({
    from: `"Faz & Conta" <${process.env.SMTP_USER}>`,
    to: destinatario,
    subject: 'Seu código de acesso — Faz & Conta',
    text: `Seu código de acesso é: ${codigo}\n\nEle expira em 10 minutos.`,
    html: `<p>Seu código de acesso é: <strong style="font-size:20px;">${codigo}</strong></p><p>Ele expira em 10 minutos.</p>`,
  });
}

module.exports = { enviarCodigoLogin };
