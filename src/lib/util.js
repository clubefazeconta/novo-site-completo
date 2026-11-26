// Ajudantes usados em várias rotas.

class Erro extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Envolve rotas async para os erros chegarem ao tratador central.
const rota = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const soDigitos = (v) => String(v || '').replace(/\D/g, '');

function cpfValido(cpf) {
  const c = soDigitos(cpf);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = (base) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (base.length + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9)) === Number(c[9]) && dv(c.slice(0, 10)) === Number(c[10]);
}

function exigir(cond, msg) {
  if (!cond) throw new Erro(msg);
}

function texto(v, max = 500) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

function numero(v) {
  if (v === undefined || v === null || v === '') return null;
  let s = String(v).trim().replace(/^R\$\s*/, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function data(v) {
  if (!v) return null;
  const s = String(v).trim();
  let iso = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) iso = s;
  else {
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) iso = `${m[3]}-${m[2]}-${m[1]}`;
  }
  if (!iso) return null;
  // Só aceita data que existe no calendário (20/20/2020 ou 31/02 voltam como inválidas).
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? iso : null;
}

// Paginação padrão do painel: 10 por página.
function paginacao(req, porPagina = 10) {
  const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
  return { pagina, limite: porPagina, offset: (pagina - 1) * porPagina };
}

function hojeISO() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

// Soma dias úteis (sem sábado e domingo) a uma data AAAA-MM-DD.
function somarDiasUteis(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`);
  let n = 0;
  while (n < dias) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) n++;
  }
  return d.toISOString().slice(0, 10);
}

function idade(nascimentoISO, naData = hojeISO()) {
  if (!nascimentoISO) return null;
  const n = new Date(`${String(nascimentoISO).slice(0, 10)}T12:00:00Z`);
  const r = new Date(`${naData}T12:00:00Z`);
  let a = r.getUTCFullYear() - n.getUTCFullYear();
  const m = r.getUTCMonth() - n.getUTCMonth();
  if (m < 0 || (m === 0 && r.getUTCDate() < n.getUTCDate())) a--;
  return a;
}

module.exports = { Erro, rota, soDigitos, cpfValido, exigir, texto, numero, data, paginacao, hojeISO, somarDiasUteis, idade };
