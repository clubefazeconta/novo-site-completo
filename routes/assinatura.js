const express = require('express');
const pool = require('../db');
const { criarClienteAsaas, atualizarClienteAsaas, criarCheckoutAssinatura } = require('../services/asaas');
const { buscarConfiguracoes } = require('../services/config');

const router = express.Router();

async function validarCupom(codigo) {
  if (!codigo) return null;

  const resultado = await pool.query(
    'SELECT * FROM cupons WHERE codigo = $1 AND ativo = true',
    [codigo]
  );
  const cupom = resultado.rows[0];
  if (!cupom) throw new Error('Cupom não encontrado ou inativo');

  if (cupom.validade_ate && new Date(cupom.validade_ate) < new Date()) {
    throw new Error('Cupom expirado');
  }

  if (cupom.usos_maximos !== null) {
    const usos = await pool.query('SELECT COUNT(*) FROM cupons_utilizados WHERE cupom_id = $1', [cupom.id]);
    if (Number(usos.rows[0].count) >= cupom.usos_maximos) {
      throw new Error('Cupom atingiu o limite de usos');
    }
  }

  return cupom;
}

// Só confere se o cupom é válido e mostra o desconto, sem criar nada ainda
router.get('/verificar-cupom', async (req, res) => {
  try {
    const cupom = await validarCupom(req.query.codigo);
    if (!cupom) return res.status(400).json({ erro: 'Informe um código de cupom' });
    res.json({
      valido: true,
      desconto_percentual: cupom.desconto_percentual,
      aplicacao: cupom.aplicacao,
    });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

router.post('/criar', async (req, res) => {
  const clienteId = req.clienteId;
  const { cupomCodigo, discoCorId, elasticoCorId } = req.body;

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

    const enderecoResult = await pool.query(
      'SELECT * FROM enderecos WHERE cliente_id = $1 AND padrao = true LIMIT 1',
      [clienteId]
    );
    const endereco = enderecoResult.rows[0];
    if (!endereco) {
      return res.status(400).json({ erro: 'Cadastre o endereço antes de criar a assinatura (o Checkout do Asaas exige isso)' });
    }

    const assinaturaAtiva = await pool.query(
      "SELECT id FROM assinaturas WHERE cliente_id = $1 AND status IN ('ACTIVE', 'AGUARDANDO_PAGAMENTO')",
      [clienteId]
    );
    if (assinaturaAtiva.rows.length > 0) {
      return res.status(409).json({ erro: 'Esse cliente já tem uma assinatura ativa ou pendente' });
    }

    const checkoutPendente = await pool.query(
      'SELECT id FROM checkouts_pendentes WHERE cliente_id = $1',
      [clienteId]
    );
    if (checkoutPendente.rows.length > 0) {
      return res.status(409).json({ erro: 'Já existe um checkout em aberto pra esse cliente' });
    }

    const config = await buscarConfiguracoes();
    const membrosResult = await pool.query(
      'SELECT COUNT(*) FROM membros_familia WHERE cliente_id = $1',
      [clienteId]
    );
    const totalMembros = Number(membrosResult.rows[0].count);

    if (totalMembros > config.membrosMaximo) {
      return res.status(400).json({ erro: `Máximo de ${config.membrosMaximo} membros da família por assinatura` });
    }

    const membrosExtras = Math.max(0, totalMembros - config.membrosIncluidos);
    const valorCheio = config.valorBaseAssinatura + membrosExtras * config.valorPorMembroExtra;

    let cupom = null;
    try {
      cupom = await validarCupom(cupomCodigo);
    } catch (erroCupom) {
      return res.status(400).json({ erro: erroCupom.message });
    }

    let valorAssinatura = valorCheio;
    let valorPrimeiraCobranca = null;
    if (cupom) {
      const valorComDesconto = Number((valorCheio * (1 - cupom.desconto_percentual / 100)).toFixed(2));
      if (cupom.aplicacao === 'TODOS_OS_MESES') {
        valorAssinatura = valorComDesconto; // desconto embutido no valor recorrente
      } else {
        valorPrimeiraCobranca = valorComDesconto; // ajustado depois que a 1ª cobrança existir
      }
    }

    let asaasCustomerId = cliente.asaas_customer_id;
    if (!asaasCustomerId) {
      const clienteAsaas = await criarClienteAsaas({
        nome: cliente.nome,
        email: cliente.email,
        cpf: cliente.cpf,
        telefone: cliente.telefone,
        endereco,
      });
      asaasCustomerId = clienteAsaas.id;
      await pool.query('UPDATE clientes SET asaas_customer_id = $1 WHERE id = $2', [asaasCustomerId, clienteId]);
    } else {
      // Cliente já existia no Asaas — garante que o endereço está atualizado lá também
      await atualizarClienteAsaas(asaasCustomerId, endereco);
    }

    const checkout = await criarCheckoutAssinatura(asaasCustomerId, valorAssinatura, String(clienteId));

    // Guarda as escolhas — a assinatura só nasce de verdade quando o
    // webhook CHECKOUT_PAID confirmar que o pagamento foi concluído
    await pool.query(
      `INSERT INTO checkouts_pendentes (cliente_id, asaas_checkout_id, cupom_id, disco_cor_id, elastico_cor_id, valor_primeira_cobranca)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [clienteId, checkout.id, cupom?.id || null, discoCorId || null, elasticoCorId || null, valorPrimeiraCobranca]
    );

    res.json({
      mensagem: 'Checkout criado',
      linkPagamento: checkout.link,
    });
  } catch (err) {
    console.error('Erro ao criar assinatura:', err);
    res.status(500).json({ erro: 'Erro interno ao criar assinatura' });
  }
});

module.exports = router;
