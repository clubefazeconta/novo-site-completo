-- Cliques no link do parceiro (site ou carrinho aberto com ?cupom=). Um por visitante a cada 24h.
CREATE TABLE IF NOT EXISTS cupom_acessos (
  id SERIAL PRIMARY KEY,
  cupom_id INT NOT NULL REFERENCES cupons(id) ON DELETE CASCADE,
  visitante TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cupom_acessos_cupom ON cupom_acessos (cupom_id, criado_em);
