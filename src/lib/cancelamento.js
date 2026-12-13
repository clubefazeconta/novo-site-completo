// Cancelamento da assinatura aqui no sistema + e-mail "Assinatura cancelada".
// Usado quando a família (ou alguém) cancela direto no Mercado Pago ou no Asaas: o sistema percebe e acompanha.
// Quando quem cancela é a equipe pelo painel, a rota do painel marca a assinatura em `pelPainel` para não duplicar.
const { one } = require('../db');
const email = require('./email');

const pelPainel = new Set(); // ids de assinaturas sendo canceladas pelo painel agora

async function avisarCancelamento(assinaturaId) {
  const d = await one(`SELECT s.nome, s.email, x.codigo FROM assinaturas x JOIN assinantes s ON s.id = x.assinante_id WHERE x.id = $1`, [assinaturaId]);
  if (!d) return null;
  const w = (await one(`SELECT valor FROM configuracoes WHERE chave = 'atendimento'`))?.valor?.whatsapp;
  return email.enviar('assinatura_cancelada', d.email, {
    nome: String(d.nome || '').trim().split(/\s+/)[0], assinatura: d.codigo,
    link_contato: w ? `https://wa.me/55${w}` : `${email.siteUrl()}/minha-conta`,
  }, `assinatura:${assinaturaId}:cancelada:${Date.now()}`);
}

// origem: 'Mercado Pago' ou 'Asaas'. Só age se a assinatura ainda está ativa/aguardando aqui.
async function canceladaNoProvedor(assinaturaId, origem) {
  if (pelPainel.has(Number(assinaturaId))) return false;
  const r = await one(`UPDATE assinaturas SET status = 'cancelada', cancelada_em = now(),
      motivo_cancelamento = coalesce(motivo_cancelamento, $2), atualizado_em = now(),
      observacoes = concat_ws(E'\\n', observacoes, $3::text)
    WHERE id = $1 AND status <> 'cancelada' RETURNING id`,
  [assinaturaId, `Cancelada no ${origem}`, `Cancelada direto no ${origem} em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (o sistema percebeu sozinho).`]);
  if (!r) return false;
  console.log(`assinatura ${assinaturaId} cancelada no ${origem}`);
  await require('./envios').cancelarEnviosFuturos(assinaturaId);
  try { await avisarCancelamento(assinaturaId); } catch (err) { console.error('e-mail de cancelamento:', err.message); }
  return true;
}

module.exports = { pelPainel, avisarCancelamento, canceladaNoProvedor };

// Usado só para limpar a marca depois que o painel termina.
module.exports.soltar = (id) => setTimeout(() => pelPainel.delete(Number(id)), 2 * 60 * 1000).unref();
