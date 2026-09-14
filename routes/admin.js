const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { exigirAdmin } = require('../middleware/adminAuth');

const router = express.Router();

// Login do admin: uma senha única guardada em variável de ambiente
// (dá pra evoluir pra usuário/senha por pessoa depois, se precisar)
router.post('/login', (req, res) => {
  const { senha } = req.body;
  if (!senha || senha !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ erro: 'Senha incorreta' });
  }

  const token = jwt.sign({ admin: true }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie('sessao_admin', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ mensagem: 'Login de admin realizado' });
});

// Tudo abaixo daqui exige estar logado como admin
router.use(exigirAdmin);

const { gerarUrlAutorizacao, trocarCodigoPorToken, cotarFrete, adicionarAoCarrinho, comprarEtiquetas, gerarEtiquetas, imprimirEtiquetas, buscarEtiqueta, buscarDadosDaConta } = require('../services/melhorEnvio');
const { enviarCodigoRastreio, enviarEntrouProducao, enviarPagamentoConfirmado } = require('../services/email');

// Busca os dados crus da conta (usuário + endereços) pra mostrar no painel
router.get('/melhor-envio/dados-conta', async (req, res) => {
  try {
    const dados = await buscarDadosDaConta();
    res.json(dados);
  } catch (err) {
    console.error('Erro ao buscar dados da conta Melhor Envio:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});

// Pega o primeiro endereço da conta e usa como dados do remetente
// (tenta os nomes de campo mais comuns da API — se vier diferente,
// dá pra ver no JSON cru retornado por /dados-conta e ajustar)
router.post('/melhor-envio/usar-remetente', async (req, res) => {
  try {
    const { usuario, enderecos } = await buscarDadosDaConta();
    const endereco = enderecos[0];
    if (!endereco) return res.status(400).json({ erro: 'Nenhum endereço cadastrado na conta do Melhor Envio' });

    const nome = [usuario.firstname, usuario.lastname].filter(Boolean).join(' ') || usuario.name || usuario.company_name;
    const documento = usuario.document || usuario.cpf || usuario.company_document;
    const telefone = usuario.phone || usuario.telephone || usuario.cellphone;
    const cep = (endereco.postal_code || endereco.zipcode || '').replace(/\D/g, '');

    const valores = {
      remetente_nome: nome || '',
      remetente_documento: documento || '',
      remetente_telefone: telefone || '',
      remetente_email: usuario.email || '',
      remetente_endereco: endereco.address || endereco.street || '',
      remetente_numero: String(endereco.number || ''),
      remetente_bairro: endereco.district || endereco.neighborhood || '',
      remetente_cidade: endereco.city || '',
      remetente_uf: endereco.state_abbr || endereco.state || '',
      cep_origem: cep,
    };

    for (const [chave, valor] of Object.entries(valores)) {
      await pool.query(
        'INSERT INTO configuracoes (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = $2',
        [chave, valor]
      );
    }

    res.json({ mensagem: 'Dados do remetente atualizados a partir da conta Melhor Envio', valores, brutoUsuario: usuario, brutoEndereco: endereco });
  } catch (err) {
    console.error('Erro ao usar dados da conta como remetente:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});

// Os 3 números da Visão Geral
router.get('/visao-geral', async (req, res) => {
  try {
    const [ativos, enviadas, aguardando] = await Promise.all([
      pool.query("SELECT COUNT(*) AS n FROM assinaturas WHERE status = 'ACTIVE'"),
      pool.query("SELECT COUNT(*) AS n FROM boxes_recebidas WHERE status_envio = 'enviado' AND date_trunc('month', mes_referencia) = date_trunc('month', CURRENT_DATE)"),
      pool.query("SELECT COUNT(*) AS n FROM boxes_recebidas WHERE status_envio IN ('aguardando', 'comprado')"),
    ]);
    res.json({
      assinantesAtivos: Number(ativos.rows[0].n),
      boxesEnviadasMes: Number(enviadas.rows[0].n),
      boxesEsperandoEnvio: Number(aguardando.rows[0].n),
    });
  } catch (err) {
    console.error('Erro ao buscar visão geral:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Lista as boxes já em produção que ainda não foram postadas — com o que
// precisa pra organizar a produção física: número da box do assinante,
// membros (com nome) e quem faz aniversário no mês
router.get('/boxes/aguardando', async (req, res) => {
  try {
    const boxes = await pool.query(`
      SELECT b.id, b.mes_referencia, c.id AS cliente_id, c.nome, c.email, e.cep,
             COALESCE((SELECT box_inicial FROM assinaturas WHERE cliente_id = c.id ORDER BY data_inicio DESC LIMIT 1), 0) AS box_inicial
      FROM boxes_recebidas b
      JOIN clientes c ON c.id = b.cliente_id
      LEFT JOIN enderecos e ON e.cliente_id = c.id AND e.padrao = true
      WHERE b.status_envio = 'aguardando'
      ORDER BY b.id
    `);

    const resultado = [];
    for (const box of boxes.rows) {
      const numero = await pool.query(
        `SELECT COUNT(*) AS n FROM boxes_recebidas WHERE cliente_id = $1 AND mes_referencia <= $2`,
        [box.cliente_id, box.mes_referencia]
      );
      const membros = await pool.query(
        `SELECT nome, data_nascimento, genero,
           (data_nascimento IS NOT NULL AND EXTRACT(MONTH FROM data_nascimento) = EXTRACT(MONTH FROM CURRENT_DATE)) AS aniversario_mes
         FROM membros_familia WHERE cliente_id = $1 ORDER BY id`,
        [box.cliente_id]
      );
      resultado.push({
        ...box,
        numeroBox: box.box_inicial + Number(numero.rows[0].n),
        membros: membros.rows,
        totalMembros: 1 + membros.rows.length,
      });
    }
    res.json(resultado);
  } catch (err) {
    console.error('Erro ao listar boxes aguardando:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});


// Cota o frete pra uma box específica (peso/dimensões vêm do formulário,
// já que o peso muda por quantidade de membro/mês)
router.post('/boxes/:boxId/cotar', async (req, res) => {
  const { altura, largura, comprimento, peso } = req.body;
  try {
    const box = await pool.query(`
      SELECT e.cep FROM boxes_recebidas b
      JOIN enderecos e ON e.cliente_id = b.cliente_id AND e.padrao = true
      WHERE b.id = $1
    `, [req.params.boxId]);
    if (!box.rows[0]?.cep) return res.status(400).json({ erro: 'Cliente sem endereço cadastrado' });

    const config = await pool.query("SELECT chave, valor FROM configuracoes WHERE chave IN ('cep_origem', 'valor_declarado_seguro')");
    const cfgMap = Object.fromEntries(config.rows.map((r) => [r.chave, r.valor]));
    const cepOrigem = cfgMap.cep_origem;
    if (!cepOrigem) return res.status(400).json({ erro: 'Configure o CEP de origem antes de cotar' });

    const cotacoes = await cotarFrete({
      cepOrigem, cepDestino: box.rows[0].cep, altura, largura, comprimento, peso,
      valorDeclarado: Number(cfgMap.valor_declarado_seguro || 50),
    });
    console.log('Cotação Melhor Envio:', JSON.stringify(cotacoes));
    res.json(cotacoes);
  } catch (err) {
    console.error('Erro ao cotar frete:', err);
    res.status(500).json({ erro: 'Erro interno ao cotar frete' });
  }
});

// Compra a etiqueta escolhida, gera, imprime, salva e avisa o cliente
router.post('/boxes/:boxId/gerar-etiqueta', async (req, res) => {
  const { servico, altura, largura, comprimento, peso, transportadora, prazoDias } = req.body;
  try {
    const dadosResult = await pool.query(`
      SELECT c.id AS cliente_id, c.nome, c.email, c.cpf, c.telefone,
             e.cep, e.logradouro, e.numero, e.bairro, e.cidade, e.estado
      FROM boxes_recebidas b
      JOIN clientes c ON c.id = b.cliente_id
      JOIN enderecos e ON e.cliente_id = c.id AND e.padrao = true
      WHERE b.id = $1
    `, [req.params.boxId]);
    const dados = dadosResult.rows[0];
    if (!dados) return res.status(404).json({ erro: 'Box ou endereço não encontrado' });

    const configResult = await pool.query(`
      SELECT chave, valor FROM configuracoes
      WHERE chave LIKE 'remetente_%' OR chave = 'cep_origem' OR chave = 'valor_declarado_seguro'
    `);
    const cfg = Object.fromEntries(configResult.rows.map((r) => [r.chave, r.valor]));
    if (!cfg.remetente_nome || !cfg.cep_origem) {
      return res.status(400).json({ erro: 'Preencha os dados do remetente nas configurações antes de gerar etiqueta' });
    }

    const orderId = await adicionarAoCarrinho({
      servico,
      remetente: {
        nome: cfg.remetente_nome, email: cfg.remetente_email, telefone: cfg.remetente_telefone,
        documento: cfg.remetente_documento, endereco: cfg.remetente_endereco, numero: cfg.remetente_numero,
        bairro: cfg.remetente_bairro, cidade: cfg.remetente_cidade, uf: cfg.remetente_uf, cep: cfg.cep_origem,
      },
      destinatario: {
        nome: dados.nome, email: dados.email, telefone: dados.telefone, documento: dados.cpf,
        endereco: dados.logradouro, numero: dados.numero, bairro: dados.bairro,
        cidade: dados.cidade, uf: dados.estado, cep: dados.cep,
      },
      altura, largura, comprimento, peso,
      valorDeclarado: Number(cfg.valor_declarado_seguro || 50),
    });

    // A PARTIR DAQUI o dinheiro sai da carteira — salva o id assim que
    // pagar, antes de mais nada, pra nunca perder o rastro de uma compra
    // mesmo se um passo seguinte (gerar/imprimir/buscar rastreio) falhar
    await comprarEtiquetas([orderId]);
    await pool.query(
      `UPDATE boxes_recebidas SET status_envio = 'comprado', melhor_envios_etiqueta_id = $1 WHERE id = $2`,
      [orderId, req.params.boxId]
    );

    const gerados = await gerarEtiquetas([orderId]);
    const codigoRastreio = gerados?.[0]?.tracking || null;

    const previsaoEntrega = prazoDias
      ? new Date(Date.now() + Number(prazoDias) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : null;

    await pool.query(
      `UPDATE boxes_recebidas SET status_envio = 'enviado', codigo_rastreio = $1, transportadora = $2, previsao_entrega = $3, enviado_em = NOW() WHERE id = $4`,
      [codigoRastreio, transportadora || null, previsaoEntrega, req.params.boxId]
    );

    let linkImpressao = null;
    try {
      const impressao = await imprimirEtiquetas([orderId]);
      linkImpressao = impressao.url || impressao[0]?.url || null;
    } catch (erroImpressao) {
      console.error('Etiqueta paga e gerada, mas falhou ao pegar o link de impressão:', erroImpressao);
    }

    if (codigoRastreio) {
      try {
        const enviado = await enviarCodigoRastreio(dados.email, dados.nome, codigoRastreio, transportadora);
        if (enviado) {
          await pool.query(
            `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'enviado', $2)`,
            [dados.cliente_id, req.params.boxId]
          );
        }
      } catch (erroEmail) {
        console.error('Etiqueta gerada, mas falhou ao avisar o cliente por e-mail:', erroEmail);
      }
    }

    res.json({
      mensagem: 'Etiqueta gerada com sucesso',
      codigoRastreio,
      linkImpressao,
    });
  } catch (err) {
    console.error('Erro ao gerar etiqueta:', err);
    res.status(500).json({ erro: 'Erro interno ao gerar etiqueta', detalhe: err.message });
  }
});

// Lista quem já pagou esse mês e ainda não teve uma box registrada —
// é quem precisa entrar em produção agora
router.get('/producao', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT a.id AS assinatura_id, c.id AS cliente_id, c.nome, c.email,
             (SELECT MAX(p.pago_em) FROM pagamentos p WHERE p.assinatura_id = a.id AND p.status = 'CONFIRMED'
                AND date_trunc('month', p.pago_em) = date_trunc('month', CURRENT_DATE)) AS pago_em
      FROM assinaturas a
      JOIN clientes c ON c.id = a.cliente_id
      WHERE a.status = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM pagamentos p WHERE p.assinatura_id = a.id AND p.status = 'CONFIRMED'
            AND date_trunc('month', p.pago_em) = date_trunc('month', CURRENT_DATE)
        )
        AND NOT EXISTS (
          SELECT 1 FROM boxes_recebidas b WHERE b.cliente_id = c.id
            AND date_trunc('month', b.mes_referencia) = date_trunc('month', CURRENT_DATE)
        )
      ORDER BY c.nome
    `);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar produção do mês:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Marca um cliente como "entrou em produção" esse mês (cria a box)
router.post('/producao/:clienteId', async (req, res) => {
  try {
    const pagamento = await pool.query(`
      SELECT p.pago_em FROM pagamentos p
      JOIN assinaturas a ON a.id = p.assinatura_id
      WHERE a.cliente_id = $1 AND p.status = 'CONFIRMED'
        AND date_trunc('month', p.pago_em) = date_trunc('month', CURRENT_DATE)
      ORDER BY p.pago_em DESC LIMIT 1
    `, [req.params.clienteId]);

    const box = await pool.query(
      `INSERT INTO boxes_recebidas (cliente_id, mes_referencia, status_envio, data_pagamento)
       VALUES ($1, date_trunc('month', CURRENT_DATE), 'aguardando', $2) RETURNING id`,
      [req.params.clienteId, pagamento.rows[0]?.pago_em || null]
    );

    try {
      const cliente = await pool.query('SELECT nome, email FROM clientes WHERE id = $1', [req.params.clienteId]);
      if (cliente.rows[0]) {
        const enviado = await enviarEntrouProducao(cliente.rows[0].email, cliente.rows[0].nome);
        if (enviado) {
          await pool.query(
            `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'entrou_producao', $2)`,
            [req.params.clienteId, box.rows[0].id]
          );
        }
      }
    } catch (erroEmail) {
      console.error('Box entrou em produção, mas falhou ao avisar por e-mail:', erroEmail);
    }

    res.json({ mensagem: 'Adicionado à produção' });
  } catch (err) {
    console.error('Erro ao adicionar à produção:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Correção manual: usada quando a compra já foi feita (ex: um passo
// depois falhou e o código de rastreio não foi salvo automaticamente)
router.post('/boxes/:boxId/marcar-enviado', async (req, res) => {
  const { codigoRastreio, melhorEnviosId, transportadora, enviarEmail } = req.body;
  try {
    await pool.query(
      `UPDATE boxes_recebidas SET status_envio = 'enviado', codigo_rastreio = $1,
         melhor_envios_etiqueta_id = COALESCE($2, melhor_envios_etiqueta_id),
         transportadora = COALESCE($3, transportadora), enviado_em = NOW()
       WHERE id = $4`,
      [codigoRastreio || null, melhorEnviosId || null, transportadora || null, req.params.boxId]
    );

    if (enviarEmail && codigoRastreio) {
      const cliente = await pool.query(`
        SELECT c.id, c.nome, c.email FROM boxes_recebidas b JOIN clientes c ON c.id = b.cliente_id WHERE b.id = $1
      `, [req.params.boxId]);
      if (cliente.rows[0]) {
        const enviado = await enviarCodigoRastreio(cliente.rows[0].email, cliente.rows[0].nome, codigoRastreio, transportadora);
        if (enviado) {
          await pool.query(
            `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'enviado', $2)`,
            [cliente.rows[0].id, req.params.boxId]
          );
        }
      }
    }

    res.json({ mensagem: 'Box marcada como enviada' });
  } catch (err) {
    console.error('Erro ao corrigir manualmente:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});


router.get('/melhor-envio/autorizar', (req, res) => {
  res.redirect(gerarUrlAutorizacao());
});

// Passo 2: Melhor Envio manda o navegador de volta pra cá com o code
router.get('/melhor-envio/callback', async (req, res) => {
  const { code, error } = req.query;
  if (error || !code) {
    return res.redirect(`/painel.html?melhorEnvio=erro`);
  }
  try {
    await trocarCodigoPorToken(code);
    res.redirect('/painel.html?melhorEnvio=ok');
  } catch (err) {
    console.error('Erro ao trocar code por token do Melhor Envio:', err);
    res.redirect('/painel.html?melhorEnvio=erro');
  }
});

// Lista de assinaturas com o status do último pagamento de cada uma
router.get('/assinaturas', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT
        c.id AS cliente_id, c.nome, c.email,
        a.id AS assinatura_id, a.status AS status_assinatura,
        COALESCE(
          (SELECT MIN(vencimento) FROM pagamentos WHERE assinatura_id = a.id AND status IN ('PENDING', 'OVERDUE')),
          a.proxima_cobranca
        ) AS proxima_cobranca,
        p.status AS status_ultimo_pagamento, p.pago_em AS pago_em_ultimo_pagamento,
        (a.box_inicial + COALESCE((SELECT COUNT(*) FROM boxes_recebidas b WHERE b.cliente_id = c.id), 0)) AS box_atual
      FROM assinaturas a
      JOIN clientes c ON c.id = a.cliente_id
      LEFT JOIN LATERAL (
        SELECT status, vencimento, pago_em FROM pagamentos
        WHERE assinatura_id = a.id
        ORDER BY criado_em DESC LIMIT 1
      ) p ON true
      ORDER BY a.data_inicio DESC
    `);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar assinaturas:', err);
    res.status(500).json({ erro: 'Erro interno ao listar assinaturas' });
  }
});

// Cadastro manual de cliente (antes feito direto no Postgres pelo Railway)
router.post('/clientes', async (req, res) => {
  const { nome, email, cpf, telefone } = req.body;
  if (!nome || !email) {
    return res.status(400).json({ erro: 'nome e email são obrigatórios' });
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO clientes (nome, email, cpf, telefone) VALUES ($1, $2, $3, $4)
       RETURNING id, nome, email`,
      [nome, email, cpf || null, telefone || null]
    );
    res.json({ mensagem: 'Cliente cadastrado', cliente: resultado.rows[0] });
  } catch (err) {
    console.error('Erro ao cadastrar cliente:', err);
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe cliente com esse e-mail' });
    }
    res.status(500).json({ erro: 'Erro interno ao cadastrar cliente' });
  }
});

// Configurações de preço
router.get('/configuracoes', async (req, res) => {
  try {
    const resultado = await pool.query('SELECT chave, valor FROM configuracoes');
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao buscar configurações:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/configuracoes/:chave', async (req, res) => {
  const { valor } = req.body;
  try {
    await pool.query(
      'INSERT INTO configuracoes (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = $2',
      [req.params.chave, valor]
    );
    res.json({ mensagem: 'Configuração atualizada' });
  } catch (err) {
    console.error('Erro ao atualizar configuração:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Cores do diário (disco e elástico)
router.get('/cores', async (req, res) => {
  try {
    const resultado = await pool.query('SELECT * FROM cores_diario ORDER BY tipo, nome');
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar cores:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.post('/cores', async (req, res) => {
  const { tipo, nome, cor_hex } = req.body;
  if (!tipo || !nome) return res.status(400).json({ erro: 'tipo e nome são obrigatórios' });
  try {
    await pool.query(
      'INSERT INTO cores_diario (tipo, nome, cor_hex, disponivel) VALUES ($1, $2, $3, true)',
      [tipo, nome, cor_hex || null]
    );
    res.json({ mensagem: 'Cor cadastrada' });
  } catch (err) {
    console.error('Erro ao cadastrar cor:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/cores/:id/disponibilidade', async (req, res) => {
  const { disponivel } = req.body;
  try {
    await pool.query('UPDATE cores_diario SET disponivel = $1 WHERE id = $2', [disponivel, req.params.id]);
    res.json({ mensagem: 'Disponibilidade atualizada' });
  } catch (err) {
    console.error('Erro ao atualizar disponibilidade:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/cores/:id', async (req, res) => {
  const { nome, cor_hex } = req.body;
  try {
    await pool.query('UPDATE cores_diario SET nome = $1, cor_hex = $2 WHERE id = $3', [nome, cor_hex || null, req.params.id]);
    res.json({ mensagem: 'Cor atualizada' });
  } catch (err) {
    console.error('Erro ao editar cor:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.delete('/cores/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM cores_diario WHERE id = $1', [req.params.id]);
    res.json({ mensagem: 'Cor apagada' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({ erro: 'Essa cor já foi usada em alguma assinatura — marca como indisponível em vez de apagar' });
    }
    console.error('Erro ao apagar cor:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Cupons de desconto
router.get('/cupons', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT c.*, COUNT(u.id) AS usos_atuais
      FROM cupons c
      LEFT JOIN cupons_utilizados u ON u.cupom_id = c.id
      GROUP BY c.id ORDER BY c.criado_em DESC
    `);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar cupons:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.post('/cupons', async (req, res) => {
  const { codigo, desconto_percentual, aplicacao, usos_maximos, validade_ate } = req.body;
  if (!codigo || !desconto_percentual || !aplicacao) {
    return res.status(400).json({ erro: 'codigo, desconto_percentual e aplicacao são obrigatórios' });
  }
  try {
    await pool.query(
      `INSERT INTO cupons (codigo, desconto_percentual, aplicacao, usos_maximos, validade_ate)
       VALUES ($1, $2, $3, $4, $5)`,
      [codigo, desconto_percentual, aplicacao, usos_maximos || null, validade_ate || null]
    );
    res.json({ mensagem: 'Cupom criado' });
  } catch (err) {
    console.error('Erro ao criar cupom:', err);
    if (err.code === '23505') return res.status(409).json({ erro: 'Já existe cupom com esse código' });
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/cupons/:id/ativo', async (req, res) => {
  const { ativo } = req.body;
  try {
    await pool.query('UPDATE cupons SET ativo = $1 WHERE id = $2', [ativo, req.params.id]);
    res.json({ mensagem: 'Cupom atualizado' });
  } catch (err) {
    console.error('Erro ao atualizar cupom:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/cupons/:id', async (req, res) => {
  const { desconto_percentual, aplicacao, usos_maximos, validade_ate } = req.body;
  try {
    await pool.query(
      `UPDATE cupons SET desconto_percentual = $1, aplicacao = $2, usos_maximos = $3, validade_ate = $4 WHERE id = $5`,
      [desconto_percentual, aplicacao, usos_maximos || null, validade_ate || null, req.params.id]
    );
    res.json({ mensagem: 'Cupom atualizado' });
  } catch (err) {
    console.error('Erro ao editar cupom:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.delete('/cupons/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM cupons WHERE id = $1', [req.params.id]);
    res.json({ mensagem: 'Cupom apagado' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({ erro: 'Esse cupom já foi usado em alguma assinatura — desativa em vez de apagar' });
    }
    console.error('Erro ao apagar cupom:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Apaga TODOS os dados de clientes e tudo que depende deles (assinaturas,
// pagamentos, membros, endereços, checkouts pendentes). NÃO apaga cores,
// cupons nem configurações — isso é config do produto, não dado de teste.
// Só existe pra facilitar testar do zero — tirar depois que estabilizar.
router.post('/reset-tudo', async (req, res) => {
  try {
    await pool.query('TRUNCATE clientes CASCADE');
    res.json({ mensagem: 'Todos os clientes, assinaturas, pagamentos, membros e endereços foram apagados. Cores, cupons e configurações continuam do jeito que estavam.' });
  } catch (err) {
    console.error('Erro ao resetar dados:', err);
    res.status(500).json({ erro: 'Erro interno ao resetar' });
  }
});

// Ficha detalhada de um cliente: perfil, membros da família, endereço e assinatura
router.get('/clientes/:id/ficha', async (req, res) => {
  const clienteId = req.params.id;
  try {
    const cliente = await pool.query(
      'SELECT id, nome, email, telefone, cpf, comentarios FROM clientes WHERE id = $1',
      [clienteId]
    );
    if (cliente.rows.length === 0) return res.status(404).json({ erro: 'Cliente não encontrado' });

    const membros = await pool.query(
      'SELECT id, nome, data_nascimento, genero FROM membros_familia WHERE cliente_id = $1 ORDER BY id',
      [clienteId]
    );
    const endereco = await pool.query(
      'SELECT * FROM enderecos WHERE cliente_id = $1 AND padrao = true LIMIT 1',
      [clienteId]
    );
    const assinatura = await pool.query(`
      SELECT a.id, a.status, a.data_inicio, a.proxima_cobranca, a.box_inicial,
             disco.nome AS disco_nome, elastico.nome AS elastico_nome
      FROM assinaturas a
      LEFT JOIN cores_diario disco ON disco.id = a.disco_cor_id
      LEFT JOIN cores_diario elastico ON elastico.id = a.elastico_cor_id
      WHERE a.cliente_id = $1
      ORDER BY a.data_inicio DESC LIMIT 1
    `, [clienteId]);

    res.json({
      cliente: cliente.rows[0],
      membrosFamilia: membros.rows,
      endereco: endereco.rows[0] || null,
      assinatura: assinatura.rows[0] || null,
    });
  } catch (err) {
    console.error('Erro ao buscar ficha do cliente:', err);
    res.status(500).json({ erro: 'Erro interno ao buscar ficha' });
  }
});

router.get('/templates-email', async (req, res) => {
  try {
    const resultado = await pool.query('SELECT tipo, assunto, corpo, ativo FROM templates_email ORDER BY tipo');
    res.json(resultado.rows);
  } catch (err) {
    console.error('Erro ao listar templates de e-mail:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/templates-email/:tipo', async (req, res) => {
  const { assunto, corpo, ativo } = req.body;
  try {
    await pool.query(
      'UPDATE templates_email SET assunto = $1, corpo = $2, ativo = $3 WHERE tipo = $4',
      [assunto, corpo, ativo, req.params.tipo]
    );
    res.json({ mensagem: 'Modelo atualizado' });
  } catch (err) {
    console.error('Erro ao atualizar template de e-mail:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

const { buscarLinkFatura, desfazerRecebimentoDinheiro, atualizarVencimentoCobranca, buscarAssinaturaPorId, listarPagamentosDaAssinatura, buscarClienteAsaasPorEmail, listarAssinaturasDoCustomer } = require('../services/asaas');

// Desfaz uma confirmação manual de pagamento (feita direto no painel do
// Asaas, sem passar pelo nosso sistema) — útil pra corrigir teste ou
// engano, já que isso não estorna dinheiro de verdade
router.post('/pagamentos/:id/desfazer-confirmacao', async (req, res) => {
  try {
    const pagamento = await pool.query('SELECT asaas_payment_id FROM pagamentos WHERE id = $1', [req.params.id]);
    const asaasId = pagamento.rows[0]?.asaas_payment_id;
    if (!asaasId || asaasId.startsWith('MANUAL-')) {
      return res.status(400).json({ erro: 'Esse pagamento não tem cobrança no Asaas pra desfazer' });
    }
    await desfazerRecebimentoDinheiro(asaasId);
    await pool.query(`UPDATE pagamentos SET status = 'PENDING', pago_em = NULL WHERE id = $1`, [req.params.id]);
    res.json({ mensagem: 'Confirmação desfeita' });
  } catch (err) {
    console.error('Erro ao desfazer confirmação:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});



// Vincula uma cliente que já paga direto no Asaas (fora do nosso
// carrinho) — busca pelo e-mail que ela usa lá, acha a assinatura
// automaticamente, cria o registro aqui, e já importa o histórico de
// pagamentos dela de uma vez
router.post('/clientes/:id/vincular-assinatura-asaas', async (req, res) => {
  const { emailAsaas } = req.body;
  if (!emailAsaas) return res.status(400).json({ erro: 'Informe o e-mail usado no Asaas' });

  try {
    const jaTemAssinatura = await pool.query('SELECT id FROM assinaturas WHERE cliente_id = $1', [req.params.id]);
    if (jaTemAssinatura.rows.length > 0) {
      return res.status(409).json({ erro: 'Esse cliente já tem uma assinatura vinculada por aqui' });
    }

    const clienteAsaas = await buscarClienteAsaasPorEmail(emailAsaas);
    if (!clienteAsaas) return res.status(404).json({ erro: 'Não achei nenhum cliente no Asaas com esse e-mail' });

    const assinaturasDoCustomer = await listarAssinaturasDoCustomer(clienteAsaas.id);
    const assinaturaAsaas = assinaturasDoCustomer.find((a) => a.status === 'ACTIVE') || assinaturasDoCustomer[0];
    if (!assinaturaAsaas) return res.status(404).json({ erro: 'Esse cliente existe no Asaas, mas não tem nenhuma assinatura' });

    const asaasSubscriptionId = assinaturaAsaas.id;

    await pool.query('UPDATE clientes SET asaas_customer_id = $1 WHERE id = $2', [clienteAsaas.id, req.params.id]);

    const statusLocal = assinaturaAsaas.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
    const novaAssinatura = await pool.query(
      `INSERT INTO assinaturas (cliente_id, asaas_subscription_id, status, data_inicio, proxima_cobranca)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (asaas_subscription_id) DO NOTHING
       RETURNING id`,
      [req.params.id, asaasSubscriptionId, statusLocal, assinaturaAsaas.dateCreated || new Date(), assinaturaAsaas.nextDueDate || null]
    );
    if (novaAssinatura.rows.length === 0) {
      return res.status(409).json({ erro: 'Essa assinatura do Asaas já está vinculada a outro cliente por aqui' });
    }
    const assinaturaId = novaAssinatura.rows[0].id;

    const pagamentosAsaas = await listarPagamentosDaAssinatura(asaasSubscriptionId);
    const mapaStatus = { RECEIVED: 'CONFIRMED', CONFIRMED: 'CONFIRMED', RECEIVED_IN_CASH: 'CONFIRMED', OVERDUE: 'OVERDUE', PENDING: 'PENDING' };
    let importados = 0;
    for (const p of pagamentosAsaas) {
      const status = mapaStatus[p.status] || p.status;
      await pool.query(
        `INSERT INTO pagamentos (assinatura_id, asaas_payment_id, status, valor, vencimento, pago_em)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (asaas_payment_id) DO NOTHING`,
        [assinaturaId, p.id, status, p.value, p.dueDate, status === 'CONFIRMED' ? (p.paymentDate || p.clientPaymentDate || p.dueDate) : null]
      );
      importados++;
    }

    // Se algum pagamento já vier confirmado nesse mês, a assinatura já
    // deve refletir status ativo mesmo que o campo status do Asaas
    // ainda não tenha propagado isso
    const temConfirmadoRecente = pagamentosAsaas.some((p) => ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(p.status));
    if (temConfirmadoRecente && statusLocal !== 'ACTIVE') {
      await pool.query(`UPDATE assinaturas SET status = 'ACTIVE' WHERE id = $1`, [assinaturaId]);
    }

    res.json({ mensagem: `Assinatura vinculada — ${importados} pagamento(s) importado(s)`, assinaturaId });
  } catch (err) {
    console.error('Erro ao vincular assinatura do Asaas:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});



// Busca o link de pagamento de uma cobrança específica pra reenviar pro
// cliente (WhatsApp, e-mail manual etc.) — atualiza o vencimento pra hoje
// antes, já que a fatura original pode estar com data antiga/vencida
router.get('/pagamentos/:id/link', async (req, res) => {
  try {
    const pagamento = await pool.query('SELECT asaas_payment_id FROM pagamentos WHERE id = $1', [req.params.id]);
    const asaasId = pagamento.rows[0]?.asaas_payment_id;
    if (!asaasId || asaasId.startsWith('MANUAL-')) {
      return res.status(400).json({ erro: 'Esse pagamento não tem cobrança no Asaas pra reenviar' });
    }
    const hoje = new Date().toISOString().slice(0, 10);
    const atualizado = await atualizarVencimentoCobranca(asaasId, hoje);
    await pool.query('UPDATE pagamentos SET vencimento = $1 WHERE id = $2', [hoje, req.params.id]);
    res.json({ linkPagamento: atualizado.invoiceUrl });
  } catch (err) {
    console.error('Erro ao buscar link de pagamento:', err);
    res.status(500).json({ erro: 'Erro interno', detalhe: err.message });
  }
});


// transferência etc.) — a partir daqui o resto do fluxo (Produção do mês →
// entrar em produção → marcar enviado manualmente) já funciona igual,
// sem precisar do Asaas nem do Melhor Envio em nenhuma etapa.
router.post('/assinaturas/:id/pagamento-manual', async (req, res) => {
  const { valor, vencimento } = req.body;
  if (!valor) return res.status(400).json({ erro: 'valor é obrigatório' });
  try {
    const pagamento = await pool.query(
      `INSERT INTO pagamentos (assinatura_id, asaas_payment_id, status, valor, vencimento, pago_em)
       VALUES ($1, $2, 'CONFIRMED', $3, $4, NOW()) RETURNING id`,
      [req.params.id, `MANUAL-${Date.now()}`, valor, vencimento || new Date().toISOString().slice(0, 10)]
    );

    try {
      const cliente = await pool.query(`
        SELECT c.id, c.nome, c.email FROM clientes c
        JOIN assinaturas a ON a.cliente_id = c.id WHERE a.id = $1
      `, [req.params.id]);
      if (cliente.rows[0]) {
        const enviado = await enviarPagamentoConfirmado(cliente.rows[0].email, cliente.rows[0].nome, valor);
        if (enviado) {
          await pool.query(
            `INSERT INTO avisos_email (cliente_id, tipo, referencia_id) VALUES ($1, 'pagamento_confirmado', $2)`,
            [cliente.rows[0].id, req.params.id]
          );
        }
      }
    } catch (erroEmail) {
      console.error('Pagamento manual salvo, mas falhou ao avisar por e-mail:', erroEmail);
    }

    res.json({ mensagem: 'Pagamento manual registrado', pagamentoId: pagamento.rows[0].id });
  } catch (err) {
    console.error('Erro ao registrar pagamento manual:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});


// (boxes enviadas + avisos por e-mail) — pra tela detalhada dele
router.get('/clientes/:id/detalhes', async (req, res) => {
  const clienteId = req.params.id;
  try {
    const cliente = await pool.query(
      'SELECT id, nome, email, telefone, cpf, comentarios FROM clientes WHERE id = $1', [clienteId]
    );
    if (cliente.rows.length === 0) return res.status(404).json({ erro: 'Cliente não encontrado' });

    const membros = await pool.query(
      'SELECT id, nome, data_nascimento, genero FROM membros_familia WHERE cliente_id = $1 ORDER BY id', [clienteId]
    );
    const endereco = await pool.query(
      'SELECT * FROM enderecos WHERE cliente_id = $1 AND padrao = true LIMIT 1', [clienteId]
    );
    const assinatura = await pool.query(`
      SELECT a.id, a.status, a.data_inicio, a.box_inicial,
             COALESCE(
               (SELECT MIN(vencimento) FROM pagamentos WHERE assinatura_id = a.id AND status IN ('PENDING', 'OVERDUE')),
               a.proxima_cobranca
             ) AS proxima_cobranca,
             disco.nome AS disco_nome, elastico.nome AS elastico_nome
      FROM assinaturas a
      LEFT JOIN cores_diario disco ON disco.id = a.disco_cor_id
      LEFT JOIN cores_diario elastico ON elastico.id = a.elastico_cor_id
      WHERE a.cliente_id = $1 ORDER BY a.data_inicio DESC LIMIT 1
    `, [clienteId]);

    const pagamentos = await pool.query(`
      SELECT p.id, p.asaas_payment_id, p.status, p.valor, p.vencimento, p.pago_em
      FROM pagamentos p
      JOIN assinaturas a ON a.id = p.assinatura_id
      WHERE a.cliente_id = $1 ORDER BY p.vencimento DESC
    `, [clienteId]);

    const boxes = await pool.query(`
      SELECT id, mes_referencia, status_envio, codigo_rastreio, transportadora, previsao_entrega,
             melhor_envios_etiqueta_id, data_pagamento, enviado_em
      FROM boxes_recebidas WHERE cliente_id = $1 ORDER BY mes_referencia DESC
    `, [clienteId]);

    const avisos = await pool.query(
      'SELECT tipo, referencia_id, enviado_em FROM avisos_email WHERE cliente_id = $1 ORDER BY enviado_em DESC',
      [clienteId]
    );

    res.json({
      cliente: cliente.rows[0],
      membrosFamilia: membros.rows,
      endereco: endereco.rows[0] || null,
      assinatura: assinatura.rows[0] || null,
      pagamentos: pagamentos.rows,
      boxes: boxes.rows,
      avisos: avisos.rows,
    });
  } catch (err) {
    console.error('Erro ao buscar detalhes do cliente:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});


router.put('/clientes/:id', async (req, res) => {
  const { nome, telefone, cpf, comentarios } = req.body;
  try {
    await pool.query(
      `UPDATE clientes SET nome = COALESCE($1, nome), telefone = $2, cpf = $3, comentarios = $4 WHERE id = $5`,
      [nome, telefone || null, cpf || null, comentarios || null, req.params.id]
    );
    res.json({ mensagem: 'Cliente atualizado' });
  } catch (err) {
    console.error('Erro ao editar cliente:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Ajusta em qual "box número" o assinante já estava antes de entrar no
// sistema — pra quem já vinha de antes (ex: já estava na box 4, entra
// aqui com box_inicial = 3, assim a próxima já conta como a 5ª)
router.put('/assinaturas/:id/box-inicial', async (req, res) => {
  const { boxInicial } = req.body;
  try {
    await pool.query('UPDATE assinaturas SET box_inicial = $1 WHERE id = $2', [Number(boxInicial) || 0, req.params.id]);
    res.json({ mensagem: 'Box inicial atualizada' });
  } catch (err) {
    console.error('Erro ao atualizar box inicial:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Edita disco/elástico e a box inicial de uma vez (card "Assinatura" na
// tela do cliente)
router.put('/assinaturas/:id/personalizacao', async (req, res) => {
  const { discoCorId, elasticoCorId, boxInicial } = req.body;
  try {
    await pool.query(
      `UPDATE assinaturas SET disco_cor_id = $1, elastico_cor_id = $2, box_inicial = $3 WHERE id = $4`,
      [discoCorId || null, elasticoCorId || null, Number(boxInicial) || 0, req.params.id]
    );
    res.json({ mensagem: 'Assinatura atualizada' });
  } catch (err) {
    console.error('Erro ao atualizar personalização:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Cria ou atualiza o endereço padrão do cliente (card "Entrega")
router.put('/clientes/:id/endereco', async (req, res) => {
  const { cep, logradouro, numero, complemento, bairro, cidade, estado } = req.body;
  try {
    const existente = await pool.query('SELECT id FROM enderecos WHERE cliente_id = $1 AND padrao = true', [req.params.id]);
    if (existente.rows.length > 0) {
      await pool.query(
        `UPDATE enderecos SET cep = $1, logradouro = $2, numero = $3, complemento = $4, bairro = $5, cidade = $6, estado = $7 WHERE id = $8`,
        [cep, logradouro, numero, complemento, bairro, cidade, estado, existente.rows[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO enderecos (cliente_id, cep, logradouro, numero, complemento, bairro, cidade, estado, padrao)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
        [req.params.id, cep, logradouro, numero, complemento, bairro, cidade, estado]
      );
    }
    res.json({ mensagem: 'Endereço atualizado' });
  } catch (err) {
    console.error('Erro ao atualizar endereço:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Membros da família — adicionar, editar, remover (card "Membros" na tela do cliente)
router.post('/clientes/:id/membros', async (req, res) => {
  const { nome, data_nascimento, genero } = req.body;
  if (!nome) return res.status(400).json({ erro: 'nome é obrigatório' });
  try {
    await pool.query(
      'INSERT INTO membros_familia (cliente_id, nome, data_nascimento, genero) VALUES ($1, $2, $3, $4)',
      [req.params.id, nome, data_nascimento || null, genero || null]
    );
    res.json({ mensagem: 'Membro adicionado' });
  } catch (err) {
    console.error('Erro ao adicionar membro:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/membros/:id', async (req, res) => {
  const { nome, data_nascimento, genero } = req.body;
  try {
    await pool.query(
      'UPDATE membros_familia SET nome = $1, data_nascimento = $2, genero = $3 WHERE id = $4',
      [nome, data_nascimento || null, genero || null, req.params.id]
    );
    res.json({ mensagem: 'Membro atualizado' });
  } catch (err) {
    console.error('Erro ao atualizar membro:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.delete('/membros/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM membros_familia WHERE id = $1', [req.params.id]);
    res.json({ mensagem: 'Membro removido' });
  } catch (err) {
    console.error('Erro ao remover membro:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// Funil: agrupa os clientes por estágio (prospecção → aguardando
// pagamento → ativo → atrasado → cancelado), pra dar pra acompanhar
// quem já converteu e quem ainda está só cadastrado
const ETAPAS_PROSPECCAO = ['novo_lead', 'primeiro_contato', 'frio', 'morno', 'quente', 'perdido'];

router.get('/funil', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT c.id, c.nome, c.telefone, c.comentarios, c.estagio_prospeccao,
             1 + (SELECT COUNT(*) FROM membros_familia WHERE cliente_id = c.id) AS total_membros
      FROM clientes c
      WHERE NOT EXISTS (SELECT 1 FROM assinaturas a WHERE a.cliente_id = c.id)
      ORDER BY c.criado_em DESC
    `);
    const estagios = Object.fromEntries(ETAPAS_PROSPECCAO.map((e) => [e, []]));
    resultado.rows.forEach((c) => {
      const etapa = ETAPAS_PROSPECCAO.includes(c.estagio_prospeccao) ? c.estagio_prospeccao : 'novo_lead';
      const linhasComentario = (c.comentarios || '').trim().split('\n').filter(Boolean);
      estagios[etapa].push({
        ...c,
        ultimoComentario: linhasComentario[linhasComentario.length - 1] || null,
      });
    });
    res.json(estagios);
  } catch (err) {
    console.error('Erro ao montar funil:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

router.put('/clientes/:id/estagio', async (req, res) => {
  const { estagio } = req.body;
  if (!ETAPAS_PROSPECCAO.includes(estagio)) return res.status(400).json({ erro: 'Etapa inválida' });
  try {
    await pool.query('UPDATE clientes SET estagio_prospeccao = $1 WHERE id = $2', [estagio, req.params.id]);
    res.json({ mensagem: 'Etapa atualizada' });
  } catch (err) {
    console.error('Erro ao atualizar etapa:', err);
    res.status(500).json({ erro: 'Erro interno' });
  }
});

module.exports = router;


