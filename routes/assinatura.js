const express = require('express');
const pool = require('../db');
const {
  criarClienteAsaas,
  atualizarClienteAsaas,
  criarAssinaturaAsaas,
  criarCheckoutAssinatura,
  criarCheckoutAvulso,
} = require('../services/asaas');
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
      await atualizarClienteAsaas(asaasCustomerId, endereco);
    }

    // Cupom "só primeira cobrança": cobra hoje uma cobrança AVULSA já com
    // desconto, e a assinatura de verdade (preço cheio) só começa a valer
    // a partir do próximo ciclo — assim o valor sai certo desde já, sem
    // precisar mexer em nada depois de pago.
    if (cupom && cupom.aplicacao === 'PRIMEIRO_PAGAMENTO') {
      const valorComDesconto = Number((valorCheio * (1 - cupom.desconto_percentual / 100)).toFixed(2));

      const proximoCiclo = new Date();
      proximoCiclo.setMonth(proximoCiclo.getMonth() + 1);
      const proximoCicloData = proximoCiclo.toISOString().slice(0, 10);

      const assinaturaAsaas = await criarAssinaturaAsaas(asaasCustomerId, valorCheio, proximoCicloData);

      const novaAssinatura = await pool.query(
        `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, proxima_cobranca, cupom_id, disco_cor_id, elastico_cor_id)
         VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW(), $3, $4, $5, $6)
         RETURNING id`,
        [clienteId, assinaturaAsaas.id, assinaturaAsaas.nextDueDate || proximoCicloData, cupom.id, discoCorId || null, elasticoCorId || null]
      );
      const assinaturaId = novaAssinatura.rows[0].id;

      await pool.query('INSERT INTO cupons_utilizados (cupom_id, assinatura_id) VALUES ($1, $2)', [cupom.id, assinaturaId]);

      const checkoutAvulso = await criarCheckoutAvulso(
        asaasCustomerId,
        valorComDesconto,
        `Primeira cobrança com cupom ${cupom.codigo}`,
        String(clienteId)
      );

      await pool.query(
        `INSERT INTO checkouts_pendentes (cliente_id, asaas_checkout_id, tipo, assinatura_id, cupom_id, valor)
         VALUES ($1, $2, 'PRIMEIRO_PAGAMENTO_AVULSO', $3, $4, $5)`,
        [clienteId, checkoutAvulso.id, assinaturaId, cupom.id, valorComDesconto]
      );

      return res.json({ mensagem: 'Checkout criado', linkPagamento: checkoutAvulso.link });
    }

    // Sem cupom, ou cupom "todo mês" (desconto já embutido no valor recorrente)
    let valorAssinatura = valorCheio;
    if (cupom && cupom.aplicacao === 'TODOS_OS_MESES') {
      valorAssinatura = Number((valorCheio * (1 - cupom.desconto_percentual / 100)).toFixed(2));
    }

    const checkout = await criarCheckoutAssinatura(asaasCustomerId, valorAssinatura, String(clienteId));

    await pool.query(
      `INSERT INTO checkouts_pendentes (cliente_id, asaas_checkout_id, tipo, cupom_id, disco_cor_id, elastico_cor_id)
       VALUES ($1, $2, 'RECORRENTE', $3, $4, $5)`,
      [clienteId, checkout.id, cupom?.id || null, discoCorId || null, elasticoCorId || null]
    );

    res.json({ mensagem: 'Checkout criado', linkPagamento: checkout.link });
  } catch (err) {
    console.error('Erro ao criar assinatura:', err);
    res.status(500).json({ erro: 'Erro interno ao criar assinatura' });
  }
});

module.exports = router;
