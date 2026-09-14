require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const pool = require('./db');
const areaClienteRoutes = require('./routes/areaCliente');
const authRoutes = require('./routes/auth');
const assinaturaRoutes = require('./routes/assinatura');
const webhookRoutes = require('./routes/webhooks');
const adminRoutes = require('./routes/admin');
const publicoRoutes = require('./routes/publico');
const { exigirLogin } = require('./middleware/auth');

const app = express();
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
app.use(express.static('public'));
app.use('/auth', authRoutes);
app.use('/area-cliente', exigirLogin, areaClienteRoutes);
app.use('/assinatura', exigirLogin, assinaturaRoutes);
app.use('/webhooks', webhookRoutes);
app.use('/admin', adminRoutes);
app.use('/publico', publicoRoutes);

// Evita que um erro solto derrube o processo inteiro no Railway
// (mesma lição já aprendida no Painel Arello)
process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));

app.get('/', (req, res) => {
  res.send('Faz&Conta — ambiente unificado no ar.');
});

// Health check que confirma que o banco também está acessível
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', banco: 'conectado' });
  } catch (err) {
    res.status(500).json({ status: 'erro', detalhe: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Rodando na porta ${PORT}`));
