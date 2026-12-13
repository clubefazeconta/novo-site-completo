-- Link de mensalidade pendente (Asaas): guarda qual cobrança ele paga. O link abre a página de pagamento do Asaas
-- só com cartão de crédito (igual ao carrinho), em vez da fatura, que aceita débito.
ALTER TABLE links_pagamento ADD COLUMN IF NOT EXISTS cobranca_id INTEGER REFERENCES cobrancas(id) ON DELETE SET NULL;
ALTER TABLE links_pagamento ADD COLUMN IF NOT EXISTS asaas_assinatura_anterior TEXT;
