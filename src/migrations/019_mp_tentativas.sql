-- Mercado Pago tenta cobrar de novo sozinho quando a mensalidade é recusada.
-- Guardamos quantas tentativas já foram feitas, a última e se ele ainda vai tentar (status 'recycling').
ALTER TABLE cobrancas ADD COLUMN tentativas INT;
ALTER TABLE cobrancas ADD COLUMN ultima_tentativa_em TIMESTAMPTZ;
ALTER TABLE cobrancas ADD COLUMN mp_status TEXT;  -- scheduled, processed, recycling, canceled (status da fatura no MP)
