-- Fase 3 (ajuste) — cupom "só primeira cobrança" agora funciona com duas
-- cobranças separadas: uma avulsa (com desconto, paga hoje) e a assinatura
-- de verdade (preço cheio) só começa a cobrar a partir do segundo mês.
-- Por isso precisamos diferenciar os dois tipos de checkout pendente.
ALTER TABLE checkouts_pendentes ADD COLUMN IF NOT EXISTS tipo VARCHAR(30) DEFAULT 'RECORRENTE';
ALTER TABLE checkouts_pendentes ADD COLUMN IF NOT EXISTS assinatura_id INTEGER REFERENCES assinaturas(id);
ALTER TABLE checkouts_pendentes ADD COLUMN IF NOT EXISTS valor NUMERIC(10,2);
