-- Cobrança vencida no Asaas vira "atrasada" (separada de "recusada", que fica para cartão recusado).
ALTER TABLE cobrancas DROP CONSTRAINT cobrancas_situacao_check;
ALTER TABLE cobrancas ADD CONSTRAINT cobrancas_situacao_check CHECK (situacao IN ('prevista', 'paga', 'recusada', 'atrasada', 'vencida_sem_resposta', 'estornada'));
UPDATE cobrancas SET situacao = 'atrasada' WHERE asaas_status IN ('OVERDUE', 'DUNNING_REQUESTED');
