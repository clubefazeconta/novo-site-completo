// Configurações: preços, cores do diário, promoções, cupons, comissões, pesquisa, embalagem, e-mails.
// Também o envio de arquivos (fotos).
const express = require('express');
const { q, one, many } = require('../../db');
const { rota, Erro, exigir, texto, numero, data, paginacao, soDigitos, cpfValido } = require('../../lib/util');

const router = express.Router();

// ---------- Arquivos ----------
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
router.post('/arquivos', rota(async (req, res) => {
  const { nome, tipo_mime: tipo, base64 } = req.body || {};
  exigir(TIPOS_IMAGEM.includes(tipo), 'Envie uma imagem JPG, PNG, WEBP ou GIF.');
  const dados = Buffer.from(String(base64 || ''), 'base64');
  exigir(dados.length > 0 && dados.length <= 8 * 1024 * 1024, 'A imagem precisa ter até 8 MB.');
  const a = await one('INSERT INTO arquivos (nome, tipo_mime, dados) VALUES ($1, $2, $3) RETURNING id', [texto(nome, 200) || 'imagem', tipo, dados]);
  res.json({ id: a.id, url: `/arquivos/${a.id}` });
}));

// ---------- Preços e comissões ----------
async function lerConfig(chave) {
  const r = await one('SELECT valor FROM configuracoes WHERE chave = $1', [chave]);
  return r ? r.valor : null;
}
async function gravarConfig(chave, valor) {
  await q(`INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES ($1, $2, now())
           ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [chave, JSON.stringify(valor)]);
}

router.get('/config/precos', rota(async (req, res) => {
  res.json({ preco_plano: Number(await lerConfig('preco_plano')), valor_membro_extra: Number(await lerConfig('valor_membro_extra')) });
}));
router.put('/config/precos', rota(async (req, res) => {
  const p = numero(req.body.preco_plano);
  const e = numero(req.body.valor_membro_extra);
  exigir(p !== null && p > 0, 'Informe o preço do plano.');
  exigir(e !== null && e >= 0, 'Informe o valor do membro extra.');
  await gravarConfig('preco_plano', p);
  await gravarConfig('valor_membro_extra', e);
  res.json({ ok: true });
}));

const TIPOS_PARCEIRO = ['parceiro', 'embaixador1', 'embaixador2'];
router.get('/config/comissoes', rota(async (req, res) => {
  const out = {};
  for (const t of TIPOS_PARCEIRO) out[t] = await lerConfig(`comissao_${t}`);
  res.json(out);
}));
router.put('/config/comissoes', rota(async (req, res) => {
  for (const t of TIPOS_PARCEIRO) {
    const c = req.body[t];
    if (!c) continue;
    const pct = numero(c.percentual);
    exigir(pct !== null && pct >= 0 && pct <= 100, 'Percentual de comissão inválido.');
    exigir(['primeira', 'todas'].includes(c.regra), 'Regra de comissão inválida.');
    await gravarConfig(`comissao_${t}`, { percentual: pct, regra: c.regra });
  }
  res.json({ ok: true });
}));

// ---------- Cores do diário ----------
router.get('/config/cores', rota(async (req, res) => {
  res.json(await many(`SELECT c.*, (SELECT count(*) FROM assinaturas a WHERE a.cor_diario_id = c.id)::int AS usos
                       FROM cores_diario c ORDER BY ordem, id`));
}));
function corDoCorpo(b) {
  const nome = texto(b.nome, 60);
  const hex = texto(b.hex, 9);
  exigir(nome, 'Informe o nome da cor.');
  exigir(/^#[0-9a-fA-F]{6}$/.test(hex || ''), 'Informe a cor no formato #RRGGBB.');
  return [nome, hex.toUpperCase(), b.foto_id || null, b.ativa !== false];
}
router.post('/config/cores', rota(async (req, res) => {
  const v = corDoCorpo(req.body);
  const ordem = (await one('SELECT coalesce(max(ordem), 0) + 1 AS o FROM cores_diario')).o;
  res.json(await one('INSERT INTO cores_diario (nome, hex, foto_id, ativa, ordem) VALUES ($1,$2,$3,$4,$5) RETURNING *', [...v, ordem]));
}));
router.put('/config/cores/:id', rota(async (req, res) => {
  const v = corDoCorpo(req.body);
  const r = await one('UPDATE cores_diario SET nome=$1, hex=$2, foto_id=$3, ativa=$4 WHERE id=$5 RETURNING *', [...v, req.params.id]);
  exigir(r, 'Cor não encontrada.');
  res.json(r);
}));
router.delete('/config/cores/:id', rota(async (req, res) => {
  const usos = await one('SELECT count(*)::int AS n FROM assinaturas WHERE cor_diario_id = $1', [req.params.id]);
  if (usos.n > 0) throw new Erro('Essa cor já foi escolhida por famílias. Desative em vez de excluir.');
  await q('DELETE FROM cores_diario WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Promoções ----------
const statusPromo = `CASE WHEN p.encerrada_em IS NOT NULL OR (p.fim IS NOT NULL AND p.fim < (now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN 'encerrada'
                          WHEN p.inicio > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'agendada' ELSE 'ativa' END`;
router.get('/config/promocoes', rota(async (req, res) => {
  const { limite, offset } = paginacao(req);
  const total = (await one('SELECT count(*)::int AS n FROM promocoes')).n;
  const itens = await many(`SELECT p.*, ${statusPromo} AS status,
      (SELECT count(*) FROM assinaturas a WHERE a.promocao_id = p.id)::int AS usos
    FROM promocoes p ORDER BY p.criado_em DESC LIMIT $1 OFFSET $2`, [limite, offset]);
  res.json({ total, itens });
}));
function promoDoCorpo(b) {
  const tipo = b.tipo;
  exigir(['membro_gratis', 'desconto_valor', 'desconto_percentual', 'brinde'].includes(tipo), 'Escolha o tipo da promoção.');
  const nome = texto(b.nome, 120);
  exigir(nome, 'Dê um nome para a promoção.');
  const inicio = data(b.inicio);
  exigir(inicio, 'Informe a data de início.');
  const fim = data(b.fim);
  exigir(!fim || fim >= inicio, 'A data de fim precisa ser depois do início.');
  const valor = numero(b.valor);
  const qtd = parseInt(b.qtd_membros, 10) || null;
  if (tipo === 'desconto_valor' || tipo === 'desconto_percentual') exigir(valor > 0, 'Informe o valor do desconto.');
  if (tipo === 'desconto_percentual') exigir(valor <= 100, 'O desconto em % vai até 100.');
  if (tipo === 'membro_gratis') exigir(qtd > 0, 'Informe quantos membros extras ficam grátis.');
  if (tipo === 'brinde') exigir(texto(b.brinde_frase), 'Escreva a frase do brinde.');
  const aplica = b.aplica_em === 'todas' ? 'todas' : 'primeiro_mes';
  return [nome, tipo, valor, qtd, texto(b.brinde_frase, 300), b.brinde_imagem_id || null, inicio, fim, aplica];
}
router.post('/config/promocoes', rota(async (req, res) => {
  res.json(await one(`INSERT INTO promocoes (nome, tipo, valor, qtd_membros, brinde_frase, brinde_imagem_id, inicio, fim, aplica_em)
                      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, promoDoCorpo(req.body)));
}));
router.put('/config/promocoes/:id', rota(async (req, res) => {
  // Editar vale só daqui pra frente: quem já assinou guarda o desconto que tinha.
  const r = await one(`UPDATE promocoes SET nome=$1, tipo=$2, valor=$3, qtd_membros=$4, brinde_frase=$5, brinde_imagem_id=$6,
                       inicio=$7, fim=$8, aplica_em=$9 WHERE id=$10 RETURNING *`, [...promoDoCorpo(req.body), req.params.id]);
  exigir(r, 'Promoção não encontrada.');
  res.json(r);
}));
router.post('/config/promocoes/:id/encerrar', rota(async (req, res) => {
  await q('UPDATE promocoes SET encerrada_em = now() WHERE id = $1 AND encerrada_em IS NULL', [req.params.id]);
  res.json({ ok: true });
}));
router.delete('/config/promocoes/:id', rota(async (req, res) => {
  const usos = await one('SELECT count(*)::int AS n FROM assinaturas WHERE promocao_id = $1', [req.params.id]);
  if (usos.n > 0) throw new Erro('Essa promoção já foi usada. Ela só pode ser encerrada.');
  await q('DELETE FROM promocoes WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Cupons ----------
const statusCupom = `CASE WHEN c.encerrado_em IS NOT NULL OR (c.validade IS NOT NULL AND c.validade < (now() AT TIME ZONE 'America/Sao_Paulo')::date)
                            OR (c.limite_usos IS NOT NULL AND usos.n >= c.limite_usos) THEN 'encerrado' ELSE 'ativo' END`;
router.get('/config/cupons', rota(async (req, res) => {
  const { limite, offset } = paginacao(req);
  const total = (await one('SELECT count(*)::int AS n FROM cupons')).n;
  const itens = await many(`SELECT c.*, p.nome AS parceiro_nome, usos.n AS usos, ${statusCupom} AS status
    FROM cupons c LEFT JOIN parceiros p ON p.id = c.parceiro_id
    CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM assinaturas a WHERE a.cupom_id = c.id) usos
    ORDER BY c.criado_em DESC LIMIT $1 OFFSET $2`, [limite, offset]);
  res.json({ total, itens });
}));
function cupomDoCorpo(b) {
  const codigo = texto(b.codigo, 40)?.toUpperCase().replace(/\s+/g, '');
  exigir(codigo && /^[A-Z0-9_-]+$/.test(codigo), 'O código do cupom usa só letras, números, - e _.');
  exigir(['valor', 'percentual'].includes(b.tipo_desconto), 'Escolha desconto em R$ ou em %.');
  const valor = numero(b.valor);
  exigir(valor > 0, 'Informe o valor do desconto.');
  if (b.tipo_desconto === 'percentual') exigir(valor <= 100, 'O desconto em % vai até 100.');
  const limite = b.limite_usos === '' || b.limite_usos == null ? null : parseInt(b.limite_usos, 10);
  exigir(limite === null || limite > 0, 'Limite de usos inválido.');
  return [codigo, b.tipo_desconto, valor, b.aplica_em === 'todas' ? 'todas' : 'primeiro_mes', limite, data(b.validade), b.parceiro_id || null];
}
router.post('/config/cupons', rota(async (req, res) => {
  res.json(await one(`INSERT INTO cupons (codigo, tipo_desconto, valor, aplica_em, limite_usos, validade, parceiro_id)
                      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, cupomDoCorpo(req.body)));
}));
router.put('/config/cupons/:id', rota(async (req, res) => {
  const r = await one(`UPDATE cupons SET codigo=$1, tipo_desconto=$2, valor=$3, aplica_em=$4, limite_usos=$5, validade=$6, parceiro_id=$7
                       WHERE id=$8 RETURNING *`, [...cupomDoCorpo(req.body), req.params.id]);
  exigir(r, 'Cupom não encontrado.');
  res.json(r);
}));
router.post('/config/cupons/:id/encerrar', rota(async (req, res) => {
  await q('UPDATE cupons SET encerrado_em = now() WHERE id = $1 AND encerrado_em IS NULL', [req.params.id]);
  res.json({ ok: true });
}));
router.delete('/config/cupons/:id', rota(async (req, res) => {
  const usos = await one('SELECT count(*)::int AS n FROM assinaturas WHERE cupom_id = $1', [req.params.id]);
  if (usos.n > 0) throw new Erro('Esse cupom já foi usado. Ele só pode ser encerrado.');
  await q('DELETE FROM cupons WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Perguntas da pesquisa ----------
const TIPOS_PERGUNTA = ['nota', 'texto', 'sim_nao', 'multipla', 'unica', 'foto'];
router.get('/config/perguntas', rota(async (req, res) => {
  res.json(await many('SELECT * FROM perguntas_pesquisa ORDER BY ordem, id'));
}));
function perguntaDoCorpo(b) {
  const textoP = texto(b.texto, 300);
  exigir(textoP, 'Escreva a pergunta.');
  exigir(TIPOS_PERGUNTA.includes(b.tipo), 'Escolha o tipo de resposta.');
  let opcoes = Array.isArray(b.opcoes) ? b.opcoes.map((o) => texto(o, 120)).filter(Boolean) : [];
  if (b.tipo === 'multipla' || b.tipo === 'unica') exigir(opcoes.length >= 2, 'Informe pelo menos 2 opções.');
  else opcoes = [];
  return [textoP, b.tipo, JSON.stringify(opcoes), !!b.obrigatoria, b.ativa !== false];
}
router.post('/config/perguntas', rota(async (req, res) => {
  const ordem = (await one('SELECT coalesce(max(ordem), 0) + 1 AS o FROM perguntas_pesquisa')).o;
  res.json(await one('INSERT INTO perguntas_pesquisa (texto, tipo, opcoes, obrigatoria, ativa, ordem) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [...perguntaDoCorpo(req.body), ordem]));
}));
router.put('/config/perguntas/:id', rota(async (req, res) => {
  // As respostas antigas guardam a pergunta como estava, então editar não muda o histórico.
  const r = await one('UPDATE perguntas_pesquisa SET texto=$1, tipo=$2, opcoes=$3, obrigatoria=$4, ativa=$5 WHERE id=$6 RETURNING *',
    [...perguntaDoCorpo(req.body), req.params.id]);
  exigir(r, 'Pergunta não encontrada.');
  res.json(r);
}));
router.put('/config/perguntas-ordem', rota(async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  for (let i = 0; i < ids.length; i++) await q('UPDATE perguntas_pesquisa SET ordem = $1 WHERE id = $2', [i + 1, ids[i]]);
  res.json({ ok: true });
}));
router.delete('/config/perguntas/:id', rota(async (req, res) => {
  await q('DELETE FROM perguntas_pesquisa WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Checklist de embalagem ----------
router.get('/config/embalagem', rota(async (req, res) => {
  res.json(await many('SELECT * FROM checklist_embalagem ORDER BY ordem, id'));
}));
router.post('/config/embalagem', rota(async (req, res) => {
  const item = texto(req.body.item, 120);
  exigir(item, 'Escreva o item.');
  const ordem = (await one('SELECT coalesce(max(ordem), 0) + 1 AS o FROM checklist_embalagem')).o;
  res.json(await one('INSERT INTO checklist_embalagem (item, ordem) VALUES ($1, $2) RETURNING *', [item, ordem]));
}));
router.put('/config/embalagem-ordem', rota(async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  for (let i = 0; i < ids.length; i++) await q('UPDATE checklist_embalagem SET ordem = $1 WHERE id = $2', [i + 1, ids[i]]);
  res.json({ ok: true });
}));
router.delete('/config/embalagem/:id', rota(async (req, res) => {
  await q('DELETE FROM checklist_embalagem WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- E-mails ----------
// ---------- Cobrança: Teste (sandbox do Asaas) ou Produção ----------
// Vale para as assinaturas novas e links novos. Cada assinatura continua no ambiente em que foi criada.
const VARS_COBRANCA = ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN', 'ASAAS_SANDBOX_API_KEY', 'ASAAS_SANDBOX_WEBHOOK_TOKEN', 'MP_ACCESS_TOKEN', 'MP_TEST_ACESS_TOKEN', 'MP_TEST_PUBLIC_KEY', 'SITE_URL', 'RESEND_API_KEY', 'MELHOR_ENVIO_TOKEN'];
const valorCfg = async (chave) => (await one('SELECT valor FROM configuracoes WHERE chave = $1', [chave]))?.valor;
router.get('/config/cobranca', rota(async (req, res) => {
  const amb = (await one(`SELECT valor FROM configuracoes WHERE chave = 'asaas_ambiente_cobranca'`))?.valor === 'producao' ? 'producao' : 'sandbox';
  const cont = await many(`SELECT asaas_ambiente, count(*)::int AS n FROM assinaturas WHERE status = 'ativa' GROUP BY asaas_ambiente`);
  const porProvedor = await many(`SELECT provedor, count(*)::int AS n FROM assinaturas WHERE status = 'ativa' GROUP BY provedor`);
  res.json({
    ambiente: amb,
    provedor: (await valorCfg('provedor_cobranca')) === 'mercadopago' ? 'mercadopago' : 'asaas',
    mp_email_teste: (await valorCfg('mp_email_teste')) || '',
    ativas_provedor: Object.fromEntries(porProvedor.map((p) => [p.provedor, p.n])),
    variaveis: Object.fromEntries(VARS_COBRANCA.map((v) => [v, !!process.env[v]])), // só diz se existe, nunca o valor
    ativas: { sandbox: cont.find((c) => c.asaas_ambiente === 'sandbox')?.n || 0, producao: cont.find((c) => c.asaas_ambiente === 'producao')?.n || 0 },
  });
}));
router.put('/config/cobranca', rota(async (req, res) => {
  const amb = req.body.ambiente;
  exigir(['sandbox', 'producao'].includes(amb), 'Escolha Teste ou Produção.');
  const provedor = req.body.provedor === 'mercadopago' ? 'mercadopago' : 'asaas';
  const emailTeste = texto(req.body.mp_email_teste, 160)?.toLowerCase() || '';
  exigir(!emailTeste || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTeste), 'Confira o e-mail do comprador de teste.');
  if (provedor === 'mercadopago') {
    if (amb === 'producao') {
      exigir(process.env.MP_ACCESS_TOKEN, 'Falta a variável MP_ACCESS_TOKEN (access token de produção do Mercado Pago) no Railway.');
    } else {
      exigir(process.env.MP_TEST_ACESS_TOKEN, 'Falta a variável MP_TEST_ACESS_TOKEN no Railway.');
      exigir(emailTeste, 'No teste do Mercado Pago, informe o e-mail do comprador de teste.');
    }
  }
  if (amb === 'producao' && provedor === 'asaas') {
    exigir(process.env.ASAAS_API_KEY, 'Falta a variável ASAAS_API_KEY (chave de produção do Asaas) no Railway.');
    exigir(process.env.ASAAS_WEBHOOK_TOKEN, 'Falta a variável ASAAS_WEBHOOK_TOKEN (token do webhook de produção) no Railway.');
  }
  await q(`INSERT INTO configuracoes (chave, valor) VALUES ('provedor_cobranca', $1), ('mp_email_teste', $2)
    ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [JSON.stringify(provedor), JSON.stringify(emailTeste)]);
  await q(`INSERT INTO configuracoes (chave, valor) VALUES ('asaas_ambiente_cobranca', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [JSON.stringify(amb)]);
  res.json({ ok: true });
}));

// ---------- Atendimento (WhatsApp mostrado no painel do assinante) ----------
router.get('/config/atendimento', rota(async (req, res) => {
  const v = (await one(`SELECT valor FROM configuracoes WHERE chave = 'atendimento'`))?.valor || {};
  res.json({ whatsapp: v.whatsapp || '' });
}));
router.put('/config/atendimento', rota(async (req, res) => {
  const w = soDigitos(req.body.whatsapp);
  exigir(!w || w.length === 10 || w.length === 11, 'WhatsApp inválido: use DDD + número.');
  await q(`INSERT INTO configuracoes (chave, valor) VALUES ('atendimento', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [{ whatsapp: w }]);
  res.json({ ok: true });
}));

// ---------- Remetente e regras do envio (Melhor Envio e etiqueta da logística própria) ----------
const CAMPOS_REMETENTE = ['nome', 'documento', 'telefone', 'email', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'cep'];
router.get('/config/remetente', rota(async (req, res) => {
  const r = (await one(`SELECT valor FROM configuracoes WHERE chave = 'remetente'`))?.valor || {};
  const e = (await one(`SELECT valor FROM configuracoes WHERE chave = 'envio'`))?.valor || {};
  res.json({ remetente: r, envio: { seguro: e.seguro ?? null, item: e.item || '' } });
}));
router.put('/config/remetente', rota(async (req, res) => {
  const b = req.body.remetente || {};
  const r = Object.fromEntries(CAMPOS_REMETENTE.map((k) => [k, texto(b[k], 160) || '']));
  r.documento = soDigitos(r.documento);
  r.cep = soDigitos(r.cep);
  r.uf = r.uf.toUpperCase().slice(0, 2);
  exigir(r.nome, 'Informe o nome do remetente.');
  exigir(!r.documento || cpfValido(r.documento) || r.documento.length === 14, 'CPF ou CNPJ inválido.');
  exigir(!r.cep || r.cep.length === 8, 'CEP inválido.');
  exigir(!r.email || /.+@.+\..+/.test(r.email), 'E-mail inválido.');
  const e = req.body.envio || {};
  const atual = (await one(`SELECT valor FROM configuracoes WHERE chave = 'envio'`))?.valor || {};
  const seguro = numero(e.seguro);
  exigir(seguro > 0, 'Informe o valor do seguro.');
  const envio = { ...atual, seguro, item: texto(e.item, 80) || 'Faz e Conta' };
  await q(`INSERT INTO configuracoes (chave, valor) VALUES ('remetente', $1), ('envio', $2)
    ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [r, envio]);
  res.json({ ok: true });
}));

// ---------- Pontos de postagem por transportadora (anotação para consulta no lote) ----------
router.get('/config/pontos-postagem', rota(async (req, res) => {
  const salvos = (await one(`SELECT valor FROM configuracoes WHERE chave = 'pontos_postagem'`))?.valor || {};
  let nomes = [];
  let aviso = null;
  const me = require('../../lib/melhorenvio');
  if (me.configurado()) {
    try {
      const r = await me.chamar('GET', '/shipment/services');
      nomes = [...new Set((Array.isArray(r) ? r : []).map((x) => x.company?.name).filter(Boolean))];
    } catch (err) { aviso = err.message; }
  } else aviso = 'O Melhor Envio não está configurado.';
  nomes = [...new Set([...nomes, ...Object.keys(salvos)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  res.json({ transportadoras: nomes.map((nome) => ({ nome, ponto: salvos[nome] || '' })), aviso });
}));
router.put('/config/pontos-postagem', rota(async (req, res) => {
  const lista = Array.isArray(req.body.transportadoras) ? req.body.transportadoras : [];
  const valor = {};
  for (const t of lista) { const nome = texto(t.nome, 80); const ponto = texto(t.ponto, 500); if (nome && ponto) valor[nome] = ponto; }
  await q(`INSERT INTO configuracoes (chave, valor) VALUES ('pontos_postagem', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [valor]);
  res.json({ ok: true });
}));

// Envia um e-mail de teste com dados de exemplo (para conferir o texto e a aparência).
router.post('/config/emails/:chave/teste', rota(async (req, res) => {
  const email = require('../../lib/email');
  exigir(email.configurado(), 'O Resend não está configurado no Railway (RESEND_API_KEY).');
  const para = texto(req.body.para, 160);
  exigir(para && /.+@.+\..+/.test(para), 'Informe um e-mail para receber o teste.');
  const site = email.siteUrl();
  const exemplo = {
    nome: 'Mariana', resumo_cadastro: 'Membros: Mariana, Lia\nCor do Caderno Faz e Conta: Rosa', link_pagamento: `${site}/carrinho`,
    link_painel: `${site}/minha-conta`, rastreio: 'AB123456789BR', link_rastreio: 'https://www.melhorrastreio.com.br/rastreio/AB123456789BR', prazo_pesquisa: '20/11', link_pesquisa: `${site}/minha-conta`, codigo: '483920',
    assinatura: 'A1001', link_contato: `${site}/minha-conta`,
  };
  await email.enviar(req.params.chave, para, exemplo, null, { forcar: true });
  res.json({ ok: true });
}));

// Registro dos e-mails automáticos (um por e-mail e referência; o reenvio atualiza a mesma linha).
router.get('/config/emails/enviados', rota(async (req, res) => {
  const { limite, offset } = paginacao(req, 20);
  const conds = []; const vals = [];
  if (['enviado', 'erro'].includes(req.query.status)) { vals.push(req.query.status); conds.push(`ee.status = $${vals.length}`); }
  if (req.query.chave) { vals.push(req.query.chave); conds.push(`ee.chave = $${vals.length}`); }
  const busca = texto(req.query.busca, 120);
  if (busca) { vals.push(`%${busca}%`); conds.push(`(ee.para ILIKE $${vals.length} OR s.nome ILIKE $${vals.length} OR l.nome ILIKE $${vals.length} OR ee.assunto ILIKE $${vals.length})`); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const base = `FROM emails_enviados ee
    LEFT JOIN templates_email t ON t.chave = ee.chave
    LEFT JOIN envios e ON split_part(ee.referencia, ':', 1) = 'envio' AND e.id = nullif(split_part(ee.referencia, ':', 2), '')::int
    LEFT JOIN leads l ON split_part(ee.referencia, ':', 1) = 'lead' AND l.id = nullif(split_part(ee.referencia, ':', 2), '')::int
    LEFT JOIN assinaturas a ON a.id = coalesce(e.assinatura_id, CASE WHEN split_part(ee.referencia, ':', 1) = 'assinatura' THEN nullif(split_part(ee.referencia, ':', 2), '')::int END)
    LEFT JOIN assinantes s ON s.id = a.assinante_id
    ${where}`;
  const itens = await many(`SELECT ee.id, ee.chave, coalesce(t.nome, ee.chave) AS email, ee.para, ee.assunto, ee.status, ee.erro, ee.criado_em,
      e.codigo AS envio, a.id AS assinatura_id, a.codigo AS assinatura, coalesce(s.nome, l.nome) AS nome, l.id AS lead_id
    ${base} ORDER BY ee.criado_em DESC, ee.id DESC LIMIT ${limite} OFFSET ${offset}`, vals);
  const total = (await one(`SELECT count(*)::int AS n ${base}`, vals)).n;
  const erros = (await one(`SELECT count(*)::int AS n FROM emails_enviados WHERE status = 'erro' AND criado_em > now() - interval '30 days'`)).n;
  res.json({ itens, total, erros_30d: erros, tipos: await many(`SELECT chave, nome FROM templates_email WHERE chave NOT IN ('codigo_acesso', 'codigo_admin') ORDER BY nome`) });
}));

router.get('/config/emails', rota(async (req, res) => {
  res.json(await many('SELECT * FROM templates_email ORDER BY CASE chave WHEN \'cadastro_recebido\' THEN 1 WHEN \'pagamento_confirmado\' THEN 2 WHEN \'pedido_despachado\' THEN 3 WHEN \'entregue\' THEN 4 WHEN \'lembrete_pesquisa\' THEN 5 ELSE 6 END'));
}));
router.put('/config/emails/:chave', rota(async (req, res) => {
  const assunto = texto(req.body.assunto, 200);
  const corpo = texto(req.body.corpo, 10000);
  exigir(assunto && corpo, 'Preencha o assunto e o texto.');
  const ativo = ['codigo_acesso', 'codigo_admin'].includes(req.params.chave) ? true : req.body.ativo !== false;
  const r = await one('UPDATE templates_email SET assunto=$1, corpo=$2, ativo=$3, atualizado_em=now() WHERE chave=$4 RETURNING *',
    [assunto, corpo, ativo, req.params.chave]);
  exigir(r, 'E-mail não encontrado.');
  res.json(r);
}));

module.exports = router;
module.exports.lerConfig = lerConfig;
