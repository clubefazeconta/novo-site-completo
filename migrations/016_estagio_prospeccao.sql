-- Fase 9 — funil de prospecção de verdade (só quem ainda não é assinante).
-- Etapas fixas, controladas por essa coluna; todo cliente novo nasce em
-- 'novo_lead'.
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS estagio_prospeccao VARCHAR(30) DEFAULT 'novo_lead';
