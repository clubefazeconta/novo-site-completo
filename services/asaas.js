// Sandbox pra testar sem mexer com dinheiro de verdade. Troca pra
// https://api.asaas.com/v3 só quando for pra produção de verdade.
const ASAAS_BASE_URL = process.env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3';

async function chamarAsaas(caminho, opcoes = {}) {
  const resposta = await fetch(`${ASAAS_BASE_URL}${caminho}`, {
    ...opcoes,
    headers: {
      'Content-Type': 'application/json',
      access_token: process.env.ASAAS_API_KEY,
      ...(opcoes.headers || {}),
    },
  });

  const dados = await resposta.json();
  if (!resposta.ok) {
    throw new Error(`Erro Asaas (${resposta.status}): ${JSON.stringify(dados)}`);
  }
  return dados;
}

async function criarClienteAsaas({ nome, email, cpf, telefone }) {
  return chamarAsaas('/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: nome,
      email,
      cpfCnpj: cpf,
      mobilePhone: telefone,
    }),
  });
}

async function criarAssinaturaAsaas(customerId) {
  const valor = Number(process.env.ASSINATURA_VALOR_MENSAL || '89.90');
  const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return chamarAsaas('/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      customer: customerId,
      billingType: 'UNDEFINED', // cliente escolhe Pix, boleto ou cartão no checkout
      value: valor,
      nextDueDate: amanha,
      cycle: 'MONTHLY',
      description: 'Assinatura Faz & Conta',
    }),
  });
}

// Pega o link de pagamento da primeira cobrança gerada pela assinatura
async function buscarLinkPrimeiraCobranca(subscriptionId) {
  const dados = await chamarAsaas(`/payments?subscription=${subscriptionId}`);
  const primeira = dados.data?.[0];
  return primeira?.invoiceUrl || null;
}

module.exports = { criarClienteAsaas, criarAssinaturaAsaas, buscarLinkPrimeiraCobranca };
