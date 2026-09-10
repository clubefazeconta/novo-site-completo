const express = require('express');
const pool = require('../db');
const { criarClienteAsaas, criarAssinaturaAsaas, buscarLinkPrimeiraCobranca } = require('../services/asaas');

const router = express.Router();

router.post('/criar', async (req, res) => {
  const clienteId = req.clienteId; // vem do middleware exigirLogin

  try {
    const clienteResult = await pool.query(
      'SELECT id, nome, email, cpf, telefone, asaas_customer_id FROM clientes WHERE id = $1',
      [clienteId]
    );
    const cliente = clienteResult.rows[0];

    if (!cliente) return res.status(404).json({ erro: 'Cliente não encontrado' });
    if (!cliente.cpf) {
      return res.status(400).json({ erro: 'Cadastre o CPF do cliente antes de criar a assinatura' });
    }

    // Bloqueia se já existir assinatura ativa (só um plano por enquanto)
    const assinaturaAtiva = await pool.query(
      "SELECT id FROM assinaturas WHERE cliente_id = $1 AND status = 'ACTIVE'",
      [clienteId]
    );
    if (assinaturaAtiva.rows.length > 0) {
      return res.status(409).json({ erro: 'Esse cliente já tem uma assinatura ativa' });
    }

    // Cria o customer no Asaas se ainda não existir
    let asaasCustomerId = cliente.asaas_customer_id;
    if (!asaasCustomerId) {
      const clienteAsaas = await criarClienteAsaas({
        nome: cliente.nome,
        email: cliente.email,
        cpf: cliente.cpf,
        telefone: cliente.telefone,
      });
      asaasCustomerId = clienteAsaas.id;
      await pool.query('UPDATE clientes SET asaas_customer_id = $1 WHERE id = $2', [asaasCustomerId, clienteId]);
    }

    // Cria a assinatura no Asaas
    const assinaturaAsaas = await criarAssinaturaAsaas(asaasCustomerId);

    // Nasce sempre "aguardando pagamento" — só vira ACTIVE quando o
    // webhook confirmar que a cobrança foi paga (ver routes/webhooks.js)
    await pool.query(
      `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio)
       VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW())`,
      [clienteId, assinaturaAsaas.id]
    );

    const linkPagamento = await buscarLinkPrimeiraCobranca(assinaturaAsaas.id);

    res.json({ mensagem: 'Assinatura criada', linkPagamento });
  } catch (err) {
    console.error('Erro ao criar assinatura:', err);
    res.status(500).json({ erro: 'Erro interno ao criar assinatura' });
  }
});

module.exports = router;
