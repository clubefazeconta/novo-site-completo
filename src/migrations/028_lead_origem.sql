-- De onde veio o lead: UTMs do primeiro acesso e como o cupom chegou (pelo link do parceiro ou digitado no pagamento).
ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm JSONB;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS cupom_via TEXT CHECK (cupom_via IN ('link', 'digitado'));
UPDATE leads SET cupom_via = 'link' WHERE cupom_codigo IS NOT NULL AND cupom_via IS NULL;
