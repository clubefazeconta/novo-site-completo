-- Fase 8 — token de acesso do Melhor Envio (OAuth2). Diferente do Asaas,
-- aqui o token expira a cada 30 dias e vem com um refresh_token (válido
-- por 45 dias) pra renovar sem precisar autorizar de novo pelo navegador.
-- Guardamos só uma linha (id fixo = 1), sempre sobrescrita.
CREATE TABLE IF NOT EXISTS melhor_envio_token (
  id INTEGER PRIMARY KEY DEFAULT 1,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expira_em TIMESTAMP NOT NULL,
  atualizado_em TIMESTAMP DEFAULT NOW(),
  CONSTRAINT linha_unica CHECK (id = 1)
);
