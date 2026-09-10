const express = require('express');
const pool = require('../db');
const {
  criarClienteAsaas,
  criarAssinaturaAsaas,
  buscarPrimeiraCobranca,
  atualizarValorPagamento,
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

    const assinaturaAtiva = await pool.query(
      "SELECT id FROM assinaturas WHERE cliente_id = $1 AND status IN ('ACTIVE', 'AGUARDANDO_PAGAMENTO')",
      [clienteId]
    );
    if (assinaturaAtiva.rows.length > 0) {
      return res.status(409).json({ erro: 'Esse cliente já tem uma assinatura ativa ou pendente' });
    }

    // Calcula o valor: base + (membros além dos incluídos) × valor por membro extra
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

    // Cupom (se informado)
    let cupom = null;
    try {
      cupom = await validarCupom(cupomCodigo);
    } catch (erroCupom) {
      return res.status(400).json({ erro: erroCupom.message });
    }

    let valorAssinatura = valorCheio;
    let valorPrimeiraCobranca = null; // só usado se o cupom for "primeiro pagamento"
    if (cupom) {
      const valorComDesconto = Number((valorCheio * (1 - cupom.desconto_percentual / 100)).toFixed(2));
      if (cupom.aplicacao === 'TODOS_OS_MESES') {
        valorAssinatura = valorComDesconto; // desconto embutido no valor recorrente
      } else {
        valorPrimeiraCobranca = valorComDesconto; // só a primeira cobrança sai com desconto
      }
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

    const assinaturaAsaas = await criarAssinaturaAsaas(asaasCustomerId, valorAssinatura);

    const novaAssinatura = await pool.query(
      `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, cupom_id, disco_cor_id, elastico_cor_id)
       VALUES ($1, $2, 'AGUARDANDO_PAGAMENTO', NOW(), $3, $4, $5)
       RETURNING id`,
      [clienteId, assinaturaAsaas.id, cupom?.id || null, discoCorId || null, elasticoCorId || null]
    );
    const assinaturaId = novaAssinatura.rows[0].id;

    if (cupom) {
      await pool.query('INSERT INTO cupons_utilizados (cupom_id, assinatura_id) VALUES ($1, $2)', [cupom.id, assinaturaId]);
    }

    const primeiraCobranca = await buscarPrimeiraCobranca(assinaturaAsaas.id);

    // Se o cupom é só pra primeira cobrança, ajusta o valor dela isoladamente
    if (valorPrimeiraCobranca !== null && primeiraCobranca) {
      await atualizarValorPagamento(primeiraCobranca.id, valorPrimeiraCobranca);
    }

    res.json({
      mensagem: 'Assinatura criada',
      valorMensal: valorAssinatura,
      valorPrimeiraCobranca: valorPrimeiraCobranca || valorAssinatura,
      linkPagamento: primeiraCobranca?.invoiceUrl || null,
    });
  } catch (err) {
    console.error('Erro ao criar assinatura:', err);
    res.status(500).json({ erro: 'Erro interno ao criar assinatura' });
  }
});

module.exports = router;
