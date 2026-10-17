// Cliente da API do Asaas. Nesta etapa só faz leitura (GET).
// ASAAS_API_KEY = produção; ASAAS_SANDBOX_API_KEY = sandbox.
const { Erro } = require('./util');

const URLS = { producao: 'https://api.asaas.com/v3', sandbox: 'https://api-sandbox.asaas.com/v3' };

// Para achar quem já assina, usa a produção. Sem chave de produção, cai no sandbox (para testes).
function ambienteDeLeitura() {
  if (process.env.ASAAS_API_KEY) return { ambiente: 'producao', chave: process.env.ASAAS_API_KEY };
  if (process.env.ASAAS_SANDBOX_API_KEY) return { ambiente: 'sandbox', chave: process.env.ASAAS_SANDBOX_API_KEY };
  throw new Erro('Nenhuma chave do Asaas configurada no Railway.');
}

async function get(caminho, params, { ambiente, chave }) {
  const url = new URL(URLS[ambiente] + caminho);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  let r;
  try {
    r = await fetch(url, { headers: { access_token: chave, 'User-Agent': 'FazConta-Sistema/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new Erro('Não foi possível falar com o Asaas agora. Tente de novo em instantes.');
  }
  if (r.status === 401) throw new Erro(`O Asaas recusou a chave de ${ambiente === 'producao' ? 'produção' : 'sandbox'}. Confira a variável no Railway.`);
  if (!r.ok) throw new Erro(`O Asaas respondeu com erro (${r.status}).`);
  return r.json();
}

// Endereço do painel web do Asaas do mesmo ambiente usado na leitura.
function painelWeb() {
  return process.env.ASAAS_API_KEY ? 'https://www.asaas.com' : 'https://sandbox.asaas.com';
}

module.exports = { ambienteDeLeitura, get, painelWeb };
