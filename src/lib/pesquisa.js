// Pesquisa de satisfação: uma por envio entregue (menos os envios antigos, cadastrados à mão).
// - Abre na entrega e fecha no dia do próximo pagamento da assinatura (o dia conta),
//   com no mínimo 5 dias depois da entrega.
// - O link é próprio do envio e abre sem código (token assinado, não fica no banco).
// - A foto enviada vai impressa na próxima box da mesma assinatura.
const crypto = require('crypto');
const { hojeISO } = require('./util');

const assinar = (id) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`pesquisa:${id}`).digest('base64url').slice(0, 16);
const token = (envioId) => `${envioId}-${assinar(envioId)}`;

function envioDoToken(t) {
  const m = /^(\d{1,10})-([A-Za-z0-9_-]{16})$/.exec(String(t || ''));
  if (!m) return null;
  const certo = Buffer.from(assinar(m[1]));
  const dado = Buffer.from(m[2]);
  return certo.length === dado.length && crypto.timingSafeEqual(certo, dado) ? Number(m[1]) : null;
}

const PRAZO_MINIMO = 5; // dias depois da entrega

// Primeiro dia de pagamento depois da entrega (dia 31 vira o último dia do mês), ou entrega + 5 dias se for depois.
function prazo(entregueEm, diaPagamento) {
  if (!entregueEm || !diaPagamento) return null;
  const ent = String(entregueEm).slice(0, 10);
  let [y, m] = ent.split('-').map(Number);
  for (let i = 0; i < 3; i++) {
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(diaPagamento, ultimo)).padStart(2, '0')}`;
    if (d > ent) {
      const minimo = new Date(`${ent}T12:00:00Z`);
      minimo.setUTCDate(minimo.getUTCDate() + PRAZO_MINIMO);
      const m5 = minimo.toISOString().slice(0, 10);
      return d > m5 ? d : m5;
    }
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return null;
}

// Situação da pesquisa de um envio: 'antes' (não entregue), 'aberta', 'respondida', 'encerrada' ou null (envio antigo).
function situacao(e, diaPagamento, respondida) {
  if (e.antigo) return respondida ? 'respondida' : 'encerrada';
  if (respondida) return 'respondida';
  if (e.status !== 'entregue') return 'antes';
  const p = prazo(e.entregue_em, diaPagamento);
  return p && hojeISO() <= p ? 'aberta' : 'encerrada';
}

const link = (siteUrl, envioId) => `${siteUrl}/pesquisa/${token(envioId)}`;

module.exports = { token, envioDoToken, prazo, situacao, link };
