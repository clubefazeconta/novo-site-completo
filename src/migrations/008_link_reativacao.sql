-- Link de reativação: a família de uma assinatura cancelada paga de novo pela página segura do Asaas
-- e a mesma assinatura (A1001) volta a ficar ativa, com a jornada e o diário de onde pararam.
ALTER TABLE links_pagamento DROP CONSTRAINT links_pagamento_tipo_check;
ALTER TABLE links_pagamento ADD CONSTRAINT links_pagamento_tipo_check CHECK (tipo IN ('primeira', 'pendente', 'reativacao'));
-- "Manter valor anterior": a mensalidade fica igual à que a família pagava antes de cancelar.
ALTER TABLE links_pagamento ADD COLUMN valor_fixo NUMERIC(10,2);

-- O checkout passa a poder ser de um lead (assinatura nova) ou de uma assinatura cancelada (reativação).
ALTER TABLE checkouts ALTER COLUMN lead_id DROP NOT NULL;
ALTER TABLE checkouts ADD COLUMN reativa_assinatura_id INT REFERENCES assinaturas(id) ON DELETE CASCADE;
ALTER TABLE checkouts ADD CONSTRAINT checkouts_origem_check CHECK (lead_id IS NOT NULL OR reativa_assinatura_id IS NOT NULL);
