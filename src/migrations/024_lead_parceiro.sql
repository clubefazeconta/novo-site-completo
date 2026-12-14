-- Lead que virou parceiro (preencheu o carrinho a pedido da equipe e não paga).
ALTER TABLE leads ADD COLUMN IF NOT EXISTS parceiro_id INT REFERENCES parceiros(id) ON DELETE SET NULL;
