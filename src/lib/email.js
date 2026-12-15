// E-mails automáticos pelo Resend (POST https://api.resend.com/emails).
// Variável no Railway: RESEND_API_KEY. Remetente: Faz&Conta <contato@clubefazeconta.com.br>.
// Os textos ficam em Configurações › E-mails (tabela templates_email), com campos como {nome}.
const { one, q } = require('../db');

const REMETENTE = 'Faz&Conta <contato@clubefazeconta.com.br>';
const siteUrl = () => (process.env.SITE_URL || 'https://novo-site-completo-production.up.railway.app').replace(/\/+$/, '');
const configurado = () => !!process.env.RESEND_API_KEY;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Sem nome (lead que só deixou o e-mail): "Oi, {nome}!" vira "Oi!".
const preencher = (t, vars) => String(t || '')
  .replace(/,?[ \t]*\{nome\}/g, (m) => (String(vars.nome ?? '').trim() ? m : ''))
  .replace(/\{([a-z_]+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));

// Texto do botão conforme o destino do link.
function rotuloBotao(url) {
  if (/\/minha-conta/.test(url)) return 'Acompanhar minha box';
  if (/\/pesquisa\//.test(url)) return 'Responder a pesquisa';
  if (/melhorrastreio|rastreio/.test(url)) return 'Rastrear pedido';
  if (/\/carrinho|\/reativar\//.test(url)) return 'Ir para o pagamento';
  if (/wa\.me|whatsapp/.test(url)) return 'Falar com a gente';
  return 'Abrir';
}
const botao = (url) => `<p style="margin:4px 0 18px;text-align:center"><a href="${esc(url)}" style="display:inline-block;background:#F47C5A;color:#1E3A5F;font-weight:bold;font-size:15px;text-decoration:none;padding:12px 26px;border-radius:999px">${rotuloBotao(url)}</a></p>`;

// HTML com a cara da Faz&Conta: topo azul com o logo, parágrafos e, no lugar de cada link escrito, um botão.
// O texto dos templates continua com o link ({link_painel} etc.); a versão só-texto do e-mail mantém o link por extenso.
function montarHtml(texto) {
  const URL_RE = /https?:\/\/[^\s<>()]+/g;
  const corpo = String(texto || '').split(/\n{2,}/).map((par) => {
    const links = [...new Set(par.match(URL_RE) || [])];
    // Linha que só apresenta o link ("Acompanhe pelo painel: https://…") some: o botão já diz isso.
    // Só a frase que apresenta o link sai; o resto da linha fica.
    let t = par.replace(/(^|[.!?][ \t]+)[^.!?\n]*:[ \t]*https?:\/\/[^\s<>()]+[ \t]*$/gm, '$1');
    for (const u of links) t = t.split(u).join('\u0000');
    // Tira o link do meio do texto e limpa o que sobra: "(acompanhe em )", ": " no fim.
    t = t.replace(/\s*\([^()]*\u0000[^()]*\)/g, '').replace(/\u0000/g, '').replace(/[ \t]*:[ \t]*$/gm, '').replace(/[ \t]+$/gm, '').trim();
    const texto = t ? `<p style="margin:0 0 ${links.length ? 10 : 14}px">${esc(t).replace(/\n/g, '<br>')}</p>` : '';
    return texto + links.map(botao).join('');
  }).join('');
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#FDF9EF;font-family:Arial,Helvetica,sans-serif;color:#1E3A5F">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#1E3A5F;border-radius:14px 14px 0 0;padding:18px 24px"><img src="${siteUrl()}/images/logo.png" alt="Faz&amp;Conta" height="28" style="display:block;height:28px;width:auto"></div>
    <div style="background:#FFFFFF;border:1px solid #ECE6D8;border-top:0;border-radius:0 0 14px 14px;padding:24px;font-size:15px;line-height:1.6">${corpo}</div>
    <p style="font-size:12px;color:#6B7A90;text-align:center;margin:14px 0 0">Faz e Conta · Um jeito leve de guardar a infância</p>
  </div></body></html>`;
}

async function chamarResend(msg, idem) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(idem ? { 'Idempotency-Key': idem.slice(0, 256) } : {}) },
    body: JSON.stringify(msg),
    signal: AbortSignal.timeout(20000),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`O Resend respondeu: ${json.message || json.error || `erro ${r.status}`}`);
  return json;
}

// Envia o e-mail `chave` para `para`. `referencia` garante um envio só (ex.: "envio:12").
// Devolve 'enviado', 'ja_enviado', 'inativo', 'sem_email' ou 'sem_configuracao'; erros ficam registrados.
async function enviar(chave, para, vars, referencia, { forcar = false } = {}) {
  if (!para) return 'sem_email';
  if (!configurado()) return 'sem_configuracao';
  const t = await one('SELECT * FROM templates_email WHERE chave = $1', [chave]);
  if (!t) return 'inativo';
  if (!t.ativo && !['codigo_acesso', 'codigo_admin'].includes(chave) && !forcar) return 'inativo';
  if (referencia && !forcar) {
    const ja = await one(`SELECT status FROM emails_enviados WHERE chave = $1 AND referencia = $2`, [chave, referencia]);
    if (ja?.status === 'enviado') return 'ja_enviado';
  }
  const assunto = preencher(t.assunto, vars);
  const texto = preencher(t.corpo, vars);
  try {
    const r = await chamarResend({ from: REMETENTE, to: [para], subject: assunto, html: montarHtml(texto), text: texto }, referencia && !forcar ? `${chave}:${referencia}` : null);
    if (referencia && !forcar) {
      await q(`INSERT INTO emails_enviados (chave, referencia, para, assunto, status, resend_id) VALUES ($1,$2,$3,$4,'enviado',$5)
        ON CONFLICT (chave, referencia) DO UPDATE SET status = 'enviado', resend_id = EXCLUDED.resend_id, erro = NULL, para = EXCLUDED.para, criado_em = now()`, [chave, referencia, para, assunto, r.id || null]);
    }
    return 'enviado';
  } catch (err) {
    if (referencia && !forcar) {
      await q(`INSERT INTO emails_enviados (chave, referencia, para, assunto, status, erro) VALUES ($1,$2,$3,$4,'erro',$5)
        ON CONFLICT (chave, referencia) DO UPDATE SET status = 'erro', erro = EXCLUDED.erro, criado_em = now()`, [chave, referencia, para, assunto, String(err.message).slice(0, 500)]);
    }
    console.error('e-mail', chave, referencia, err.message);
    if (forcar) throw err;
    return 'erro';
  }
}

module.exports = { enviar, configurado, siteUrl, preencher, montarHtml };
