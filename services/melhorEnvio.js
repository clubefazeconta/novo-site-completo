const pool = require('../db');

// Sandbox pra testar sem gerar etiqueta de verdade. Troca pra
// https://melhorenvio.com.br quando for pra produção.
const ME_BASE_URL = process.env.MELHOR_ENVIO_BASE_URL || 'https://sandbox.melhorenvio.com.br';

// Permissões pedidas na autorização — só as que a gente realmente usa
// (cotar, adicionar no carrinho, comprar, gerar/imprimir etiqueta, rastrear)
const ESCOPOS = [
  'cart-read', 'cart-write',
  'shipping-calculate', 'shipping-checkout', 'shipping-generate',
  'shipping-preview', 'shipping-print', 'shipping-tracking', 'shipping-companies',
  'ecommerce-shipping', 'users-read', 'orders-read',
].join(' ');

function urlCallback() {
  const base = process.env.SITE_URL || 'https://novo-site-completo-production.up.railway.app';
  return `${base}/admin/melhor-envio/callback`;
}

// Passo 1: manda o navegador do admin pra tela de autorização do Melhor Envio
function gerarUrlAutorizacao() {
  const params = new URLSearchParams({
    client_id: process.env.MELHOR_ENVIOS_CLIENT_ID,
    redirect_uri: urlCallback(),
    response_type: 'code',
    state: 'faz-e-conta',
    scope: ESCOPOS,
  });
  return `${ME_BASE_URL}/oauth/authorize?${params.toString()}`;
}

async function chamarOauth(corpo) {
  const resposta = await fetch(`${ME_BASE_URL}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'Faz e Conta (contato@clubefazeconta.com.br)',
    },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json();
  if (!resposta.ok) {
    throw new Error(`Erro Melhor Envio (${resposta.status}): ${JSON.stringify(dados)}`);
  }
  return dados;
}

async function salvarToken(dados) {
  const expiraEm = new Date(Date.now() + dados.expires_in * 1000);
  await pool.query(
    `INSERT INTO melhor_envio_token (id, access_token, refresh_token, expira_em, atualizado_em)
     VALUES (1, $1, $2, $3, NOW())
     ON CONFLICT (id) DO UPDATE SET access_token = $1, refresh_token = $2, expira_em = $3, atualizado_em = NOW()`,
    [dados.access_token, dados.refresh_token, expiraEm]
  );
}

// Passo 2: troca o code (que voltou na URL do callback) pelo primeiro token
async function trocarCodigoPorToken(code) {
  const dados = await chamarOauth({
    grant_type: 'authorization_code',
    client_id: process.env.MELHOR_ENVIOS_CLIENT_ID,
    client_secret: process.env.MELHOR_ENVIOS_CLIENT_SECRET,
    redirect_uri: urlCallback(),
    code,
  });
  await salvarToken(dados);
}

// Renova sozinho quando o token está perto de vencer — sem precisar
// autorizar pelo navegador de novo (só falha se o refresh_token também
// já tiver expirado, aí sim precisa reautorizar manualmente)
async function renovarToken(refreshToken) {
  const dados = await chamarOauth({
    grant_type: 'refresh_token',
    client_id: process.env.MELHOR_ENVIOS_CLIENT_ID,
    client_secret: process.env.MELHOR_ENVIOS_CLIENT_SECRET,
    refresh_token: refreshToken,
  });
  await salvarToken(dados);
  return dados.access_token;
}

// Usado por qualquer chamada futura à API do Melhor Envio: garante que
// o token está válido, renovando primeiro se estiver perto de vencer
async function obterTokenValido() {
  const resultado = await pool.query('SELECT * FROM melhor_envio_token WHERE id = 1');
  const registro = resultado.rows[0];
  if (!registro) {
    throw new Error('Melhor Envio ainda não foi autorizado — acesse /admin/melhor-envio/autorizar');
  }

  const faltamMenosDeUmDia = new Date(registro.expira_em) - Date.now() < 24 * 60 * 60 * 1000;
  if (faltamMenosDeUmDia) {
    return renovarToken(registro.refresh_token);
  }
  return registro.access_token;
}

// Chamada genérica autenticada pra API do Melhor Envio (cotação, etiqueta etc.)
async function chamarMelhorEnvio(caminho, opcoes = {}) {
  const token = await obterTokenValido();
  const resposta = await fetch(`${ME_BASE_URL}/api/v2${caminho}`, {
    ...opcoes,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'Faz e Conta (contato@clubefazeconta.com.br)',
      ...(opcoes.headers || {}),
    },
  });
  const dados = await resposta.json();
  if (!resposta.ok) {
    throw new Error(`Erro Melhor Envio (${resposta.status}): ${JSON.stringify(dados)}`);
  }
  return dados;
}

// Cota o frete pra um pacote — devolve TODAS as cotações, inclusive as
// que deram erro (cada uma com seu campo "error" preenchido), pra dar
// pra ver exatamente o que aconteceu em vez de simplesmente sumir
async function cotarFrete({ cepOrigem, cepDestino, altura, largura, comprimento, peso, valorDeclarado }) {
  const dados = await chamarMelhorEnvio('/me/shipment/calculate', {
    method: 'POST',
    body: JSON.stringify({
      from: { postal_code: cepOrigem },
      to: { postal_code: cepDestino },
      volumes: [{ height: altura, width: largura, length: comprimento, weight: peso, insurance_value: valorDeclarado || 50 }],
      options: { receipt: false, own_hand: false },
    }),
  });
  return dados;
}

// Coloca a etiqueta escolhida no carrinho — devolve o id que vai ser usado
// nos próximos passos (pagar, gerar, imprimir)
async function adicionarAoCarrinho({ servico, remetente, destinatario, altura, largura, comprimento, peso, valorDeclarado }) {
  const item = await chamarMelhorEnvio('/me/cart', {
    method: 'POST',
    body: JSON.stringify({
      service: servico,
      from: {
        name: remetente.nome,
        email: remetente.email,
        phone: remetente.telefone,
        document: remetente.documento,
        address: remetente.endereco,
        number: remetente.numero,
        district: remetente.bairro,
        city: remetente.cidade,
        postal_code: remetente.cep,
        state_abbr: remetente.uf,
      },
      to: {
        name: destinatario.nome,
        email: destinatario.email,
        phone: destinatario.telefone,
        document: destinatario.documento,
        address: destinatario.endereco,
        number: destinatario.numero,
        district: destinatario.bairro,
        city: destinatario.cidade,
        postal_code: destinatario.cep,
        state_abbr: destinatario.uf,
      },
      products: [{ name: 'Box Faz & Conta — assinatura mensal', quantity: '1', unitary_value: String(valorDeclarado) }],
      volumes: [{ height: altura, width: largura, length: comprimento, weight: peso }],
      options: { insurance_value: valorDeclarado, receipt: false, own_hand: false, reverse: false, platform: 'Faz & Conta' },
    }),
  });
  return item.id;
}

async function comprarEtiquetas(orderIds) {
  return chamarMelhorEnvio('/me/shipment/checkout', {
    method: 'POST',
    body: JSON.stringify({ orders: orderIds }),
  });
}

async function gerarEtiquetas(orderIds) {
  return chamarMelhorEnvio('/me/shipment/generate', {
    method: 'POST',
    body: JSON.stringify({ orders: orderIds }),
  });
}

async function imprimirEtiquetas(orderIds) {
  return chamarMelhorEnvio('/me/shipment/print', {
    method: 'POST',
    body: JSON.stringify({ mode: 'public', orders: orderIds }),
  });
}

async function buscarEtiqueta(orderId) {
  return chamarMelhorEnvio(`/me/orders/${orderId}`);
}

// Busca os dados de cadastro e o(s) endereço(s) já registrados na conta
// do Melhor Envio — evita ter que digitar tudo de novo no nosso painel
async function buscarDadosDaConta() {
  const usuario = await chamarMelhorEnvio('/me');
  const enderecos = await chamarMelhorEnvio('/me/addresses');
  return { usuario, enderecos };
}

module.exports = {
  gerarUrlAutorizacao,
  trocarCodigoPorToken,
  chamarMelhorEnvio,
  cotarFrete,
  adicionarAoCarrinho,
  comprarEtiquetas,
  gerarEtiquetas,
  imprimirEtiquetas,
  buscarEtiqueta,
  buscarDadosDaConta,
};
