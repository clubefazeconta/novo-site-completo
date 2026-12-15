require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { pool } = require('./src/db');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());

// Painel interno: a página de login é aberta; as outras páginas checam a sessão pela API.
app.use('/painel', (req, res, next) => (req.originalUrl === '/painel' ? res.redirect('/painel/') : next()));
// HTML/JS/CSS do painel e do site: o navegador sempre confere se tem versão nova (ETag), pra atualização chegar na hora.
const semCacheVelho = { setHeaders: (res, arquivo) => { if (/\.(html|js|css)$/.test(arquivo)) res.setHeader('Cache-Control', 'no-cache'); } };
app.use('/painel', express.static(path.join(__dirname, 'public/painel'), { extensions: ['html'], ...semCacheVelho }));
app.use('/assets', express.static(path.join(__dirname, 'public/assets')));
app.use('/site', express.static(path.join(__dirname, 'public/site'), semCacheVelho));
app.get(['/carrinho', '/carrinho/:token'], (req, res) => res.sendFile(path.join(__dirname, 'public/site/carrinho.html')));
app.get('/reativar/:token', (req, res) => res.sendFile(path.join(__dirname, 'public/site/reativar.html')));
app.get(['/minha-conta', '/minha-conta/dados'], (req, res) => res.sendFile(path.join(__dirname, 'public/site/minha-conta.html')));
app.get(['/afiliadas', '/parceiros'], (req, res) => res.sendFile(path.join(__dirname, 'public/site/afiliadas.html')));
app.get('/pesquisa/:token', (req, res) => res.sendFile(path.join(__dirname, 'public/site/pesquisa.html')));
app.get('/obrigado', (req, res) => res.sendFile(path.join(__dirname, 'public/site/obrigado.html')));
app.use('/images', express.static(path.join(__dirname, 'public/images')));
app.use('/img', express.static(path.join(__dirname, 'public/img'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public/raiz'))); // favicons na raiz do site
app.get('/politica-de-privacidade', (req, res) => res.sendFile(path.join(__dirname, 'public/site/politica-de-privacidade.html')));
app.get('/trocas-e-cancelamento', (req, res) => res.sendFile(path.join(__dirname, 'public/site/trocas-e-cancelamento.html')));

app.use('/api/admin', require('./src/routes/admin'));
app.use('/arquivos', require('./src/routes/arquivos'));
app.use('/api/asaas', require('./src/routes/asaas'));
app.use('/api/mp', require('./src/routes/mp'));
app.post('/webhooks/asaas', require('./src/routes/asaas').receber); // endereço antigo do webhook, cadastrado no Asaas
app.use('/api/carrinho', require('./src/routes/carrinho'));
app.use('/api/conta', require('./src/routes/conta'));
app.use('/api/parceiro', require('./src/routes/parceiro'));
app.use('/api/pesquisa', require('./src/routes/pesquisa'));

// Links de cupom já enviados apontam para a raiz (/?cupom=...): levam ao carrinho com o cupom.
app.get('/', (req, res) => (req.query.cupom
  // Link do parceiro vai direto pro carrinho, levando junto as UTMs.
  ? res.redirect(`/carrinho?${new URLSearchParams(Object.entries({ cupom: String(req.query.cupom).slice(0, 40),
    ...Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']
      .filter((k) => typeof req.query[k] === 'string' && req.query[k]).map((k) => [k, req.query[k].slice(0, 200)])) }))}`)
  : res.sendFile(path.join(__dirname, 'public/site/inicio.html'))));

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', banco: 'conectado' });
  } catch (err) {
    res.status(500).json({ status: 'erro', detalhe: err.message });
  }
});

// Erros de validação viram mensagens claras; o resto vira 500 sem derrubar o processo.
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ erro: err.message });
  if (err.code === '23505') return res.status(409).json({ erro: 'Já existe um registro com esse valor.' });
  console.error(err);
  res.status(500).json({ erro: 'Erro inesperado. Tente de novo.' });
});

// Reprocessa avisos do Asaas que falharam (a cada 5 minutos).
setInterval(() => {
  const c = require('./src/lib/conversao');
  c.processarPendentes().catch((e) => console.error('processar avisos:', e));
  c.verificarCheckoutsAbertos().catch((e) => console.error('verificar checkouts:', e));
  // Mercado Pago: avisos pendentes e checkouts abertos sem aviso.
  const m = require('./src/lib/mp-assinaturas');
  m.processarPendentesMP().catch((e) => console.error('processar avisos mp:', e));
  m.verificarMP().catch((e) => console.error('verificar checkouts mp:', e));
  // Logística própria: na data da previsão, o envio vira Entregue.
  require('./src/routes/admin/producao').marcarEntreguesPropria().catch((e) => console.error('entregues:', e));
  // E-mails automáticos (cadastro recebido, pagamento confirmado, pedido despachado).
  require('./src/lib/gatilhos-email').processarEmails();
}, 5 * 60 * 1000).unref();
// Rastreio do Melhor Envio: a cada 2 horas, das 8h às 18h (horário de Brasília) — 8h, 10h, 12h, 14h, 16h e 18h.
let ultimoRastreio = null;
setInterval(() => {
  const agora = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const hora = agora.getHours();
  const chave = `${agora.toDateString()} ${hora}`;
  if (hora < 8 || hora > 18 || hora % 2 !== 0 || ultimoRastreio === chave) return;
  ultimoRastreio = chave;
  require('./src/routes/admin/producao').atualizarRastreioMe().catch((e) => console.error('rastreio melhor envio:', e.message));
}, 10 * 60 * 1000).unref();
// Asaas: a cada 6 horas confere se alguma assinatura ativa foi inativada ou excluída direto no Asaas.
// Envios previstos: relê as cobranças do Asaas das assinaturas ativas e cria/confirma os envios (próximos 30 dias).
setInterval(() => require('./src/lib/envios').planejarTodas().catch((e) => console.error('planejar envios:', e)), 6 * 60 * 60 * 1000).unref();
setTimeout(() => require('./src/lib/envios').planejarTodas().catch((e) => console.error('planejar envios:', e)), 90 * 1000).unref();
setInterval(() => require('./src/lib/conversao').conferirCanceladasAsaas().catch((e) => console.error('conferir canceladas asaas:', e)), 6 * 60 * 60 * 1000).unref();
// Mercado Pago: uma vez por hora relê as faturas das assinaturas ativas (pega mensalidades cujo aviso não chegou).
setInterval(() => require('./src/lib/mp-assinaturas').sincronizarAtivasMP().catch((e) => console.error('sincronizar mp:', e)), 60 * 60 * 1000).unref();
// Logo depois de subir, confere também (pega pagamentos cujo aviso não chegou).
setTimeout(() => {
  require('./src/lib/conversao').verificarCheckoutsAbertos().catch((e) => console.error('verificar checkouts:', e));
  require('./src/lib/mp-assinaturas').verificarMP().catch((e) => console.error('verificar checkouts mp:', e));
}, 20 * 1000).unref();

process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Faz&Conta rodando na porta ${PORT}`));
