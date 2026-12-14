-- Mensalidade paga antes do cadastro (assinante existente) que ainda não foi enviada: a equipe marca para gerar o envio.
ALTER TABLE cobrancas ADD COLUMN IF NOT EXISTS gerar_envio BOOLEAN NOT NULL DEFAULT false;
