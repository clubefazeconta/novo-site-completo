// Cliente da API do Asaas.
// Chaves: ASAAS_API_KEY = produção; ASAAS_SANDBOX_API_KEY = sandbox.
const { Erro } = require('./util');

const URLS = { producao: 'https://api.asaas.com/v3', sandbox: 'https://api-sandbox.asaas.com/v3' };
const PAINEL = { producao: 'https://www.asaas.com', sandbox: 'https://sandbox.asaas.com' };
const CHAVES = { producao: 'ASAAS_API_KEY', sandbox: 'ASAAS_SANDBOX_API_KEY' };

function cfg(ambiente) {
  const chave = process.env[CHAVES[ambiente]];
  if (!chave) throw new Erro(`A chave do Asaas de ${ambiente === 'producao' ? 'produção' : 'sandbox'} não está no Railway (${CHAVES[ambiente]}).`);
  return { ambiente, chave };
}

// Para achar quem já assina, usa a produção. Sem chave de produção, cai no sandbox (para testes).
function ambienteDeLeitura() {
  if (process.env.ASAAS_API_KEY) return cfg('producao');
  if (process.env.ASAAS_SANDBOX_API_KEY) return cfg('sandbox');
  throw new Erro('Nenhuma chave do Asaas configurada no Railway.');
}

async function chamar(metodo, caminho, { params, corpo } = {}, { ambiente, chave }) {
  const url = new URL(URLS[ambiente] + caminho);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { access_token: chave, 'User-Agent': 'FazConta-Sistema/1.0', accept: 'application/json', ...(corpo ? { 'content-type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Erro('Não foi possível falar com o Asaas agora. Tente de novo em instantes.', 502);
  }
  if (r.status === 401) throw new Erro(`O Asaas recusou a chave de ${ambiente === 'producao' ? 'produção' : 'sandbox'}. Confira a variável no Railway.`, 502);
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
  if (!r.ok) {
    const detalhe = json?.errors?.map((e) => e.description).join(' ') || `erro ${r.status}`;
    const e = new Erro(`O Asaas respondeu: ${detalhe}`, 502);
    e.asaas = json;
    e.statusAsaas = r.status;
    throw e;
  }
  return json;
}

const get = (caminho, params, c) => chamar('GET', caminho, { params }, c);
const post = (caminho, corpo, c) => chamar('POST', caminho, { corpo }, c);
const put = (caminho, corpo, c) => chamar('PUT', caminho, { corpo }, c);
const del = (caminho, c) => chamar('DELETE', caminho, {}, c);

// Endereço do painel web do Asaas. Sem ambiente, usa o mesmo da leitura.
function painelWeb(ambiente) {
  if (ambiente) return PAINEL[ambiente];
  return process.env.ASAAS_API_KEY ? PAINEL.producao : PAINEL.sandbox;
}

module.exports = { cfg, ambienteDeLeitura, get, post, put, del, painelWeb };
