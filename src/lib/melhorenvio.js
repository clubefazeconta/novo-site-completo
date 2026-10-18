// Cliente da API do Melhor Envio (documentação: docs.melhorenvio.com.br).
// Variáveis no Railway: MELHOR_ENVIO_BASE_URL (ex.: https://melhorenvio.com.br) e MELHOR_ENVIO_TOKEN (token gerado no painel).
const { Erro } = require('./util');

function cfg() {
  const base = (process.env.MELHOR_ENVIO_BASE_URL || '').replace(/\/+$/, '');
  const token = process.env.MELHOR_ENVIO_TOKEN;
  if (!base || !token) throw new Erro('O Melhor Envio não está configurado no Railway (MELHOR_ENVIO_BASE_URL e MELHOR_ENVIO_TOKEN).');
  return { base, token };
}

const configurado = () => !!(process.env.MELHOR_ENVIO_BASE_URL && process.env.MELHOR_ENVIO_TOKEN);

async function chamar(metodo, caminho, corpo, emailContato) {
  const { base, token } = cfg();
  let r;
  try {
    r = await fetch(`${base}/api/v2/me${caminho}`, {
      method: metodo,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'User-Agent': `Painel Faz&Conta (${emailContato || 'contato@fazeconta'})`,
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Erro('Não foi possível falar com o Melhor Envio agora. Tente de novo em instantes.', 502);
  }
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { /* sem JSON */ }
  if (r.status === 401) throw new Erro('O Melhor Envio recusou o token. Confira a variável MELHOR_ENVIO_TOKEN no Railway.', 502);
  if (!r.ok) {
    const partes = [];
    if (json?.message) partes.push(json.message);
    const erros = json?.errors || json?.error;
    if (erros && typeof erros === 'object') for (const v of Object.values(erros)) partes.push([].concat(v).join(' '));
    else if (typeof erros === 'string') partes.push(erros);
    const e = new Erro(`O Melhor Envio respondeu: ${partes.join(' ') || `erro ${r.status}`}`, 502);
    e.statusMe = r.status;
    e.me = json;
    throw e;
  }
  return json;
}

module.exports = { configurado, chamar };
