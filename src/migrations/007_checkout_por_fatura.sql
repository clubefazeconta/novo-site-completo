-- Teste do pagamento pela fatura da assinatura (carrinho à parte em /carrinho-teste).
ALTER TABLE checkouts ADD COLUMN modo TEXT NOT NULL DEFAULT 'checkout' CHECK (modo IN ('checkout', 'fatura'));
ALTER TABLE checkouts ADD COLUMN asaas_assinatura_id TEXT;
