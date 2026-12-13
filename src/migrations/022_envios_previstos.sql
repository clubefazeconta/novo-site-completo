-- Envios previstos: o envio nasce quando a mensalidade está prevista (próximos 30 dias), antes do pagamento.
-- Status financeiro (vem da cobrança) e status operacional (do envio) ficam separados.

-- Operacional: "pagamento_confirmado" passa a se chamar "a_preparar" (na fila, ainda fora de um lote).
-- "embalado" continua sendo o código de "Preparada". "cancelada": envio previsto que não vai mais sair.
ALTER TABLE envios DROP CONSTRAINT IF EXISTS envios_status_check;
UPDATE envios SET status = 'a_preparar' WHERE status = 'pagamento_confirmado';
ALTER TABLE envios ALTER COLUMN status SET DEFAULT 'a_preparar';
ALTER TABLE envios ADD CONSTRAINT envios_status_check CHECK (status IN ('a_preparar', 'em_producao', 'embalado', 'enviado', 'entregue', 'cancelada'));

-- Vencimento da mensalidade do envio (diferente do prazo de postagem).
ALTER TABLE envios ADD COLUMN IF NOT EXISTS vencimento DATE;
UPDATE envios e SET vencimento = c.vencimento FROM cobrancas c WHERE c.id = e.cobranca_id AND e.vencimento IS NULL;
-- Quando o pagamento foi contado (mês pago e jornada). Envios antigos e já pagos contam desde a criação.
ALTER TABLE envios ADD COLUMN IF NOT EXISTS pago_confirmado_em TIMESTAMPTZ;
UPDATE envios SET pago_confirmado_em = criado_em WHERE pago_em IS NOT NULL AND pago_confirmado_em IS NULL;
-- Ocorrência para revisão da equipe (estorno, temática que deixou de valer, caderno que mudou…).
ALTER TABLE envios ADD COLUMN IF NOT EXISTS ocorrencia TEXT;
ALTER TABLE envios ADD COLUMN IF NOT EXISTS ocorrencia_em TIMESTAMPTZ;
ALTER TABLE envios ADD COLUMN IF NOT EXISTS cancelado_em TIMESTAMPTZ;
ALTER TABLE envios ADD COLUMN IF NOT EXISTS estorno_sinalizado BOOLEAN NOT NULL DEFAULT false;

-- Cobranças: conciliadas de assinaturas antigas, cartão usado e contato de cobrança.
ALTER TABLE cobrancas ADD COLUMN IF NOT EXISTS historica BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE cobrancas ADD COLUMN IF NOT EXISTS asaas_assinatura_origem TEXT;
ALTER TABLE cobrancas ADD COLUMN IF NOT EXISTS cartao TEXT;
ALTER TABLE cobrancas ADD COLUMN IF NOT EXISTS ultimo_contato_em TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS cobrancas_situacao_venc ON cobrancas (situacao, vencimento);
