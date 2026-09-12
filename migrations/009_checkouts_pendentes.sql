-- Fase 3 (ajuste) — troca de link de fatura direta pelo Asaas Checkout,
-- que permite restringir a tela de pagamento só a cartão de crédito (sem
-- a opção de débito aparecer junto). Como o Checkout só gera a assinatura
-- de verdade depois que o pagamento é concluído, guardamos as escolhas
-- (cupom, cores) aqui até esse momento.

CREATE TABLE IF NOT EXISTS checkouts_pendentes (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  asaas_checkout_id VARCHAR(50) UNIQUE,
  cupom_id INTEGER REFERENCES cupons(id),
  disco_cor_id INTEGER REFERENCES cores_diario(id),
  elastico_cor_id INTEGER REFERENCES cores_diario(id),
  valor_primeira_cobranca NUMERIC(10,2),
  criado_em TIMESTAMP DEFAULT NOW()
);
