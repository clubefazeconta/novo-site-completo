// Entrega arquivos guardados no banco (fotos do diário, brinde, fotos da pesquisa).
const express = require('express');
const { one } = require('../db');
const { rota } = require('../lib/util');

const router = express.Router();

router.get('/:id', rota(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.sendStatus(404);
  const a = await one('SELECT nome, tipo_mime, dados FROM arquivos WHERE id = $1', [id]);
  if (!a) return res.sendStatus(404);
  res.set('Content-Type', a.tipo_mime);
  res.set('Cache-Control', 'public, max-age=86400');
  if (req.query.baixar) res.set('Content-Disposition', `attachment; filename="${encodeURIComponent(a.nome)}"`);
  res.send(a.dados);
}));

module.exports = router;
