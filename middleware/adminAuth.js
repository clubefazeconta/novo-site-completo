const jwt = require('jsonwebtoken');

function exigirAdmin(req, res, next) {
  const token = req.cookies?.sessao_admin;
  if (!token) return res.status(401).json({ erro: 'Não autenticado como admin' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (!payload.admin) return res.status(401).json({ erro: 'Sessão inválida' });
    next();
  } catch (err) {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada' });
  }
}

module.exports = { exigirAdmin };
