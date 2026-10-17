-- Cobranças lidas do Asaas: guarda o status original, o link da fatura e aceita estorno.
ALTER TABLE cobrancas ADD COLUMN asaas_status TEXT;
ALTER TABLE cobrancas ADD COLUMN link_fatura TEXT;
ALTER TABLE cobrancas ADD COLUMN forma_pagamento TEXT;
ALTER TABLE cobrancas DROP CONSTRAINT cobrancas_situacao_check;
ALTER TABLE cobrancas ADD CONSTRAINT cobrancas_situacao_check CHECK (situacao IN ('prevista', 'paga', 'recusada', 'vencida_sem_resposta', 'estornada'));
