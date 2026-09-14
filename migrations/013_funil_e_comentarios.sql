-- Fase 9 — reorganização do painel: número da box inicial (pra migrar
-- assinantes que já estavam no meio da jornada antes do sistema existir),
-- e um campo de comentários livres por cliente.
ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS box_inicial INTEGER DEFAULT 0;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS comentarios TEXT;
