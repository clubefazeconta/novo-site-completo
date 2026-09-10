-- Fase 4 (ajuste) — cada cobrança mensal vira uma linha própria, com seu
-- próprio status, em vez de só um resumo geral na assinatura.
CREATE TABLE IF NOT EXISTS pagamentos (
  id SERIAL PRIMARY KEY,
  assinatura_id INTEGER REFERENCES assinaturas(id),
  asaas_payment_id VARCHAR(50) UNIQUE,
  status VARCHAR(20) NOT NULL, -- PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED (espelha o Asaas)
  valor NUMERIC(10,2),
  vencimento DATE,
  pago_em TIMESTAMP,
  criado_em TIMESTAMP DEFAULT NOW()
);

-- Liga a box ao pagamento específico que a originou (em vez de só ao mês solto)
ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS pagamento_id INTEGER REFERENCES pagamentos(id);
