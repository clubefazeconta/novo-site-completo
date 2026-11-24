-- Painel do assinante: data em que o envio ficou embalado (aparece na linha do tempo da família)
-- e o WhatsApp de atendimento (Configurações › E-mails), mostrado no "Falar no WhatsApp".
ALTER TABLE envios ADD COLUMN embalado_em TIMESTAMPTZ;
UPDATE envios SET embalado_em = coalesce(etiqueta_gerada_em, atualizado_em) WHERE status IN ('embalado', 'enviado', 'entregue');
INSERT INTO configuracoes (chave, valor) VALUES ('atendimento', '{"whatsapp": ""}') ON CONFLICT (chave) DO NOTHING;
CREATE INDEX codigos_acesso_email ON codigos_acesso (lower(email), criado_em DESC);
-- Cada código aceita poucas tentativas erradas antes de ser descartado.
ALTER TABLE codigos_acesso ADD COLUMN tentativas INT NOT NULL DEFAULT 0;
