// API do Mercado Pago (assinaturas = preapproval). Só o servidor fala com o MP; o cartão é digitado na página do MP.
// Nomes exatamente como estão no Railway: teste = MP_TEST_ACESS_TOKEN (com "ACESS"), produção = MP_ACCESS_TOKEN.
const { Erro } = require('./util');

const BASE = 'https://api.mercadopago.com';
const CHAVES = { sandbox: 'MP_TEST_ACESS_TOKEN', producao: 'MP_ACCESS_TOKEN' };

function cfg(ambiente) {
  const nome = CHAVES[ambiente];
  if (!nome) throw new Erro('Ambiente do Mercado Pago desconhecido.');
  const token = process.env[nome];
  if (!token) throw new Erro(`A chave do Mercado Pago de ${ambiente === 'producao' ? 'produção' : 'teste'} não está no Railway (${nome}).`);
  return { ambiente, token };
}

const configurado = (ambiente) => !!(CHAVES[ambiente] && process.env[CHAVES[ambiente]]);

async function chamar(metodo, caminho, { params, corpo } = {}, { token }) {
  const url = new URL(BASE + caminho);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null) url.searchParams.set(k, v);
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const texto = await r.text();
  let j = null;
  try { j = texto ? JSON.parse(texto) : null; } catch { j = null; }
  if (!r.ok) {
    const msg = j?.message || j?.error || texto.slice(0, 200) || `HTTP ${r.status}`;
    const e = new Erro(`O Mercado Pago respondeu: ${msg}`, 502);
    e.statusMp = r.status;
    throw e;
  }
  return j;
}

module.exports = {
  cfg,
  configurado,
  get: (caminho, params, c) => chamar('GET', caminho, { params }, c),
  post: (caminho, corpo, c) => chamar('POST', caminho, { corpo }, c),
  put: (caminho, corpo, c) => chamar('PUT', caminho, { corpo }, c),
};
