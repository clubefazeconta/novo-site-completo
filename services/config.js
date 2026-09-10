const pool = require('../db');

async function buscarConfiguracoes() {
  const resultado = await pool.query('SELECT chave, valor FROM configuracoes');
  const config = {};
  resultado.rows.forEach((linha) => {
    config[linha.chave] = linha.valor;
  });
  return {
    valorBaseAssinatura: Number(config.valor_base_assinatura || '89.90'),
    valorPorMembroExtra: Number(config.valor_por_membro_extra || '15.00'),
    membrosIncluidos: Number(config.membros_incluidos || '2'),
    membrosMaximo: Number(config.membros_maximo || '6'),
  };
}

module.exports = { buscarConfiguracoes };
