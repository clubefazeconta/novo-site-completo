-- Carrinho: cada ida para a página de pagamento do Asaas (checkout) fica registrada,
-- com os valores e descontos calculados na hora, para converter o lead quando o pagamento chegar.
CREATE TABLE checkouts (
  id SERIAL PRIMARY KEY,
  asaas_checkout_id TEXT UNIQUE,
  ambiente TEXT NOT NULL CHECK (ambiente IN ('sandbox', 'producao')),
  lead_id INT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  link_id INT REFERENCES links_pagamento(id) ON DELETE SET NULL,
  cupom_id INT REFERENCES cupons(id) ON DELETE SET NULL,
  promocao_id INT REFERENCES promocoes(id) ON DELETE SET NULL,
  desconto JSONB,
  total_membros INT NOT NULL,
  valor_primeira NUMERIC(10,2) NOT NULL,
  valor_seguintes NUMERIC(10,2) NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  pago_em TIMESTAMPTZ,
  assinatura_id INT REFERENCES assinaturas(id) ON DELETE SET NULL,
  erro TEXT
);
CREATE INDEX checkouts_lead ON checkouts (lead_id);

-- Em qual ambiente do Asaas cada assinatura existe (sandbox ou produção).
ALTER TABLE assinaturas ADD COLUMN asaas_ambiente TEXT NOT NULL DEFAULT 'sandbox' CHECK (asaas_ambiente IN ('sandbox', 'producao'));

-- Ambiente usado para cobrar no carrinho. Começa no sandbox; muda para produção quando for lançar.
INSERT INTO configuracoes (chave, valor) VALUES ('asaas_ambiente_cobranca', '"sandbox"') ON CONFLICT (chave) DO NOTHING;

-- Processamento dos avisos do webhook: quantas tentativas e o que aconteceu.
ALTER TABLE eventos_asaas ADD COLUMN tentativas INT NOT NULL DEFAULT 0;
ALTER TABLE eventos_asaas ADD COLUMN resultado TEXT;
