-- Fase 9 — previsão de entrega, calculada a partir do prazo (em dias) que
-- a transportadora informou na cotação escolhida.
ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS previsao_entrega DATE;
