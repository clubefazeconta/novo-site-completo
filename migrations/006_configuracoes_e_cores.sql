-- Fase 6 (ajuste) — preço deixa de ser fixo no código e vira configurável
-- pelo painel. Também cria a base de cores do diário (disco/elástico).

CREATE TABLE IF NOT EXISTS configuracoes (
  chave VARCHAR(50) PRIMARY KEY,
  valor VARCHAR(255) NOT NULL
);

INSERT INTO configuracoes (chave, valor) VALUES
  ('valor_base_assinatura', '89.90'),
  ('valor_por_membro_extra', '15.00'),
  ('membros_incluidos', '2'),
  ('membros_maximo', '6')
ON CONFLICT (chave) DO NOTHING;

CREATE TABLE IF NOT EXISTS cores_diario (
  id SERIAL PRIMARY KEY,
  tipo VARCHAR(10) NOT NULL, -- 'disco' ou 'elastico'
  nome VARCHAR(50) NOT NULL,
  cor_hex VARCHAR(7),
  disponivel BOOLEAN DEFAULT true
);
