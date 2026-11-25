-- Mercado Pago lado a lado com o Asaas.
-- Configurações › Cobrança escolhe onde as assinaturas NOVAS são cobradas; cada assinatura fica no provedor em que nasceu.
-- O ambiente (sandbox/producao) continua na coluna asaas_ambiente, que passa a valer para os dois provedores.
ALTER TABLE assinaturas ADD COLUMN provedor TEXT NOT NULL DEFAULT 'asaas' CHECK (provedor IN ('asaas', 'mercadopago'));
ALTER TABLE assinaturas ADD COLUMN mp_assinatura_id TEXT UNIQUE;   -- id da preapproval no Mercado Pago

ALTER TABLE checkouts ADD COLUMN provedor TEXT NOT NULL DEFAULT 'asaas' CHECK (provedor IN ('asaas', 'mercadopago'));
ALTER TABLE checkouts ADD COLUMN mp_assinatura_id TEXT UNIQUE;

ALTER TABLE cobrancas ADD COLUMN mp_cobranca_id TEXT UNIQUE;       -- id da fatura (authorized_payment) no Mercado Pago
ALTER TABLE cobrancas ADD COLUMN mp_pagamento_id TEXT;             -- id do pagamento dessa fatura

-- Avisos do Mercado Pago. Não confiamos no conteúdo: cada aviso só diz "vá conferir", e o sistema lê os dados na API do MP.
CREATE TABLE eventos_mp (
  id SERIAL PRIMARY KEY,
  evento_id TEXT UNIQUE,
  tipo TEXT NOT NULL,
  recurso_id TEXT,
  ambiente TEXT NOT NULL CHECK (ambiente IN ('sandbox', 'producao')),
  payload JSONB NOT NULL,
  recebido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  processado_em TIMESTAMPTZ,
  tentativas INT NOT NULL DEFAULT 0,
  resultado TEXT,
  erro TEXT
);

INSERT INTO configuracoes (chave, valor) VALUES ('provedor_cobranca', '"asaas"') ON CONFLICT (chave) DO NOTHING;
-- No teste do Mercado Pago, o pagador precisa ser um usuário de teste do MP: o e-mail dele entra no lugar do e-mail da família.
INSERT INTO configuracoes (chave, valor) VALUES ('mp_email_teste', '""') ON CONFLICT (chave) DO NOTHING;
