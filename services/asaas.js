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

async function criarClienteAsaas({ nome, email, cpf, telefone, endereco }) {
  return chamarAsaas('/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: nome,
      email,
      cpfCnpj: cpf,
      mobilePhone: telefone,
      ...(endereco
        ? {
            address: endereco.logradouro,
            addressNumber: endereco.numero,
            complement: endereco.complemento,
            province: endereco.bairro,
            postalCode: endereco.cep,
            city: endereco.cidade,
          }
        : {}),
    }),
  });
}

// Usado quando o cliente já existe no Asaas mas ainda não tinha endereço
// salvo lá (o Checkout exige endereço completo pra criar a cobrança)
async function atualizarClienteAsaas(customerId, endereco) {
  return chamarAsaas(`/customers/${customerId}`, {
    method: 'PUT',
    body: JSON.stringify({
      address: endereco.logradouro,
      addressNumber: endereco.numero,
      complement: endereco.complemento,
      province: endereco.bairro,
      postalCode: endereco.cep,
      city: endereco.cidade,
    }),
  });
}

async function criarAssinaturaAsaas(customerId, valor, nextDueDate) {
  const data = nextDueDate || new Date().toISOString().slice(0, 10);

  return chamarAsaas('/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value: valor,
      nextDueDate: data,
      cycle: 'MONTHLY',
      description: 'Assinatura Faz & Conta',
    }),
  });
}

// Pega a primeira cobrança gerada pela assinatura (id + link de pagamento)
async function buscarPrimeiraCobranca(subscriptionId) {
  const dados = await chamarAsaas(`/payments?subscription=${subscriptionId}`);
  return dados.data?.[0] || null;
}

// Acha o cliente no Asaas pelo e-mail — evita ter que caçar IDs internos
// no painel deles, que nem sempre são fáceis de achar
async function buscarClienteAsaasPorEmail(email) {
  const dados = await chamarAsaas(`/customers?email=${encodeURIComponent(email)}`);
  return dados.data?.[0] || null;
}

// Lista as assinaturas desse cliente no Asaas (geralmente só uma ativa)
async function listarAssinaturasDoCustomer(asaasCustomerId) {
  const dados = await chamarAsaas(`/subscriptions?customer=${asaasCustomerId}`);
  return dados.data || [];
}

// Busca uma assinatura já existente no Asaas por ID — usado pra "adotar"
// uma cliente que assinou por fora do nosso carrinho (direto no Asaas)
async function buscarAssinaturaPorId(subscriptionId) {
  return chamarAsaas(`/subscriptions/${subscriptionId}`);
}

// Lista os pagamentos (passados e futuros) de uma assinatura — usado pra
// trazer o histórico financeiro dela pro nosso banco de uma vez
async function listarPagamentosDaAssinatura(subscriptionId) {
  const dados = await chamarAsaas(`/payments?subscription=${subscriptionId}&limit=100`);
  return dados.data || [];
}

async function atualizarValorPagamento(paymentId, novoValor) {
  return chamarAsaas(`/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify({ value: novoValor }),
  });
}

// Atualiza o vencimento de uma cobrança já existente (usado no "reenviar
// cobrança": traz o vencimento pra hoje, já que a fatura pode estar com
// uma data antiga de quando foi gerada)
async function atualizarVencimentoCobranca(paymentId, novoVencimento) {
  return chamarAsaas(`/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify({ dueDate: novoVencimento }),
  });
}

// Checkout de cobrança ÚNICA (não recorrente) — usado pro cupom "só
// primeira cobrança": em vez de mexer no valor da assinatura depois de
// paga, a gente cobra o primeiro mês como uma cobrança avulsa separada,
// já no valor certo, e a assinatura de verdade (preço cheio) só começa
// a cobrar a partir do segundo mês.
async function criarCheckoutAvulso(customerId, valor, descricao, externalReference) {
  const base = process.env.SITE_URL || 'https://novo-site-completo-production.up.railway.app';

  return chamarAsaas('/checkouts', {
    method: 'POST',
    body: JSON.stringify({
      billingTypes: ['CREDIT_CARD'],
      chargeTypes: ['DETACHED'],
      minutesToExpire: 60,
      customer: customerId,
      externalReference,
      callback: {
        successUrl: `${base}/carrinho.html?status=sucesso`,
        cancelUrl: `${base}/carrinho.html?status=cancelado`,
        expiredUrl: `${base}/carrinho.html?status=expirado`,
      },
      items: [{ name: 'Faz & Conta', description: descricao, quantity: 1, value: valor }],
    }),
  });
}

// Cria um Checkout do Asaas (página de pagamento hospedada por eles) já
// configurado como assinatura recorrente, restrita a cartão de crédito
// (diferente do link de fatura simples, aqui dá pra tirar a opção de débito).
async function criarCheckoutAssinatura(customerId, valor, externalReference) {
  const hoje = new Date().toISOString().slice(0, 10);
  const base = process.env.SITE_URL || 'https://novo-site-completo-production.up.railway.app';

  const corpo = {
    billingTypes: ['CREDIT_CARD'],
    chargeTypes: ['RECURRENT'],
    minutesToExpire: 60,
    customer: customerId,
    externalReference,
    callback: {
      successUrl: `${base}/carrinho.html?status=sucesso`,
      cancelUrl: `${base}/carrinho.html?status=cancelado`,
      expiredUrl: `${base}/carrinho.html?status=expirado`,
    },
    items: [{ name: 'Assinatura Faz & Conta', description: 'Assinatura mensal', quantity: 1, value: valor }],
    subscription: { cycle: 'MONTHLY', nextDueDate: hoje },
  };
  console.log('[checkout assinatura] enviando pro Asaas:', JSON.stringify(corpo));

  const resposta = await chamarAsaas('/checkouts', { method: 'POST', body: JSON.stringify(corpo) });
  console.log('[checkout assinatura] resposta do Asaas:', JSON.stringify(resposta));
  return resposta;
}

// Depois que o Checkout é pago, o Asaas cria a assinatura de verdade por
// trás — essa função acha a mais recente do cliente pra gente linkar.
async function buscarAssinaturaMaisRecenteDoCliente(customerId) {
  const dados = await chamarAsaas(`/subscriptions?customer=${customerId}&status=ACTIVE`);
  const lista = (dados.data || []).slice().sort(
    (a, b) => new Date(b.dateCreated) - new Date(a.dateCreated)
  );
  return lista[0] || null;
}

// Desfaz uma confirmação manual de pagamento (o "$" no painel do Asaas)
// — não estorna dinheiro de verdade, só corrige o registro se alguém
// confirmou por engano ou só pra testar
async function desfazerRecebimentoDinheiro(paymentId) {
  return chamarAsaas(`/payments/${paymentId}/undoReceivedInCash`, { method: 'POST' });
}

// Busca o link de pagamento (fatura) de uma cobrança já existente — dá
// pra reenviar pro cliente pagar sem precisar gerar nada novo
async function buscarLinkFatura(asaasPaymentId) {
  const dados = await chamarAsaas(`/payments/${asaasPaymentId}`);
  return dados.invoiceUrl;
}

module.exports = {
  criarClienteAsaas,
  atualizarClienteAsaas,
  criarAssinaturaAsaas,
  buscarPrimeiraCobranca,
  atualizarValorPagamento,
  criarCheckoutAssinatura,
  criarCheckoutAvulso,
  buscarLinkFatura,
  desfazerRecebimentoDinheiro,
  atualizarVencimentoCobranca,
  buscarAssinaturaPorId,
  listarPagamentosDaAssinatura,
  buscarClienteAsaasPorEmail,
  listarAssinaturasDoCustomer,
  buscarAssinaturaMaisRecenteDoCliente,
};
