-- Fase 3 — CPF é obrigatório pro Asaas criar cliente e cobrança
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS cpf VARCHAR(14);
