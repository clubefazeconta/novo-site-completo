-- Pagamento recusado no checkout (ex.: cartão recusado no Mercado Pago): aparece em Leads › Parou em.
ALTER TABLE checkouts ADD COLUMN recusado_em TIMESTAMPTZ;
ALTER TABLE checkouts ADD COLUMN recusa_motivo TEXT;
