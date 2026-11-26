-- Carrinho em 4 etapas: o lead nasce na etapa "Bem-vindo", só com o e-mail.
-- Nome e CPF chegam depois, em "Meus dados". A etapa guarda onde a pessoa parou.
ALTER TABLE leads ALTER COLUMN nome DROP NOT NULL;
ALTER TABLE leads ALTER COLUMN cpf DROP NOT NULL;
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_etapa_check;
ALTER TABLE leads ADD CONSTRAINT leads_etapa_check CHECK (etapa IN ('familia', 'dados', 'endereco', 'pagamento'));
CREATE INDEX IF NOT EXISTS leads_email_aberto ON leads (lower(email)) WHERE convertido_em IS NULL;

UPDATE templates_email SET quando = '30 minutos depois que a pessoa digita o e-mail no carrinho, se ainda não pagou'
WHERE chave = 'cadastro_recebido';
