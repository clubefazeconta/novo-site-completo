-- Fase 6 (ajuste) — gênero do membro da família + sistema de cupons

ALTER TABLE membros_familia ADD COLUMN IF NOT EXISTS genero VARCHAR(20);

CREATE TABLE IF NOT EXISTS cupons (
  id SERIAL PRIMARY KEY,
  codigo VARCHAR(50) UNIQUE NOT NULL,
  desconto_percentual NUMERIC(5,2) NOT NULL,
  aplicacao VARCHAR(20) NOT NULL, -- 'PRIMEIRO_PAGAMENTO' ou 'TODOS_OS_MESES'
  usos_maximos INTEGER, -- null = sem limite de usos
  validade_ate DATE,    -- null = sem validade
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cupons_utilizados (
  id SERIAL PRIMARY KEY,
  cupom_id INTEGER REFERENCES cupons(id),
  assinatura_id INTEGER REFERENCES assinaturas(id),
  criado_em TIMESTAMP DEFAULT NOW()
);

ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS cupom_id INTEGER REFERENCES cupons(id);
ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS disco_cor_id INTEGER REFERENCES cores_diario(id);
ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS elastico_cor_id INTEGER REFERENCES cores_diario(id);
