// Guarda as UTMs do primeiro acesso (30 dias) e conta o clique no link do parceiro (?cupom=).
// O servidor ignora o mesmo visitante por 24h e cupons sem parceiro.
(function () {
  var p = new URLSearchParams(location.search);
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  try {
    var salvo = JSON.parse(localStorage.getItem('fc-utm') || 'null');
    if (!salvo || salvo.ate < Date.now()) {
      var u = {};
      CAMPOS.forEach(function (k) { var v = (p.get(k) || '').trim().slice(0, 200); if (v) u[k] = v; });
      if (Object.keys(u).length) localStorage.setItem('fc-utm', JSON.stringify({ utm: u, ate: Date.now() + 30 * 864e5 }));
    }
  } catch (e) { /* sem armazenamento */ }
  window.fcUtm = function () {
    try { var s = JSON.parse(localStorage.getItem('fc-utm') || 'null'); if (s && s.ate > Date.now()) return s.utm; } catch (e) { /* */ }
    var u = {}; CAMPOS.forEach(function (k) { var v = (p.get(k) || '').trim().slice(0, 200); if (v) u[k] = v; });
    return Object.keys(u).length ? u : null;
  };
})();
(function () {
  var c = new URLSearchParams(location.search).get('cupom');
  if (!c) return;
  var v = null;
  try {
    v = localStorage.getItem('fc-visitante');
    if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('fc-visitante', v); }
  } catch (e) { /* sem armazenamento */ }
  fetch('/api/parceiro/acesso', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cupom: c, visitante: v }), keepalive: true }).catch(function () {});
})();
