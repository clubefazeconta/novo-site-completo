// Conta o clique no link do parceiro (?cupom=). O servidor ignora o mesmo visitante por 24h e cupons sem parceiro.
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
