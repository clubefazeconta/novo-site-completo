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

async function criarAssinaturaAsaas(customerId, valor) {
  const hoje = new Date().toISOString().slice(0, 10);

  return chamarAsaas('/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value: valor,
      nextDueDate: hoje,
      cycle: 'MONTHLY',
      description: 'Assinatura Faz & Conta',
    }),
  });
}

// Muda o valor de UM pagamento específico (usado pro cupom "só primeira cobrança")
async function atualizarValorPagamento(paymentId, novoValor) {
  return chamarAsaas(`/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify({ value: novoValor }),
  });
}

// Pega a primeira cobrança gerada pela assinatura (id + link de pagamento)
async function buscarPrimeiraCobranca(subscriptionId) {
  const dados = await chamarAsaas(`/payments?subscription=${subscriptionId}`);
  return dados.data?.[0] || null;
}

module.exports = { criarClienteAsaas, criarAssinaturaAsaas, buscarPrimeiraCobranca, atualizarValorPagamento };
