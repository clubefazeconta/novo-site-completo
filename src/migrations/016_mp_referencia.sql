-- Referência enviada ao Mercado Pago (external_reference), no formato checkout-14-nome-da-familia.
-- Checkouts antigos sem ela usam checkout-<id>.
ALTER TABLE checkouts ADD COLUMN mp_referencia TEXT;
