-- Fase 4 — controle de idempotência dos eventos do webhook do Asaas
-- (o Asaas pode reenviar o mesmo evento mais de uma vez; essa tabela
-- garante que a gente só processa cada um uma única vez)
CREATE TABLE IF NOT EXISTS eventos_asaas_processados (
  id VARCHAR(100) PRIMARY KEY,
  processado_em TIMESTAMP DEFAULT NOW()
);
