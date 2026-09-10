-- Fase 6 (ajuste) — permite apagar uma assinatura de teste sem precisar
-- apagar manualmente os pagamentos ligados a ela primeiro. Isso não afeta
-- o uso normal do sistema (nunca apagamos assinatura de verdade, só
-- mudamos o status dela).

ALTER TABLE pagamentos DROP CONSTRAINT IF EXISTS pagamentos_assinatura_id_fkey;
ALTER TABLE pagamentos ADD CONSTRAINT pagamentos_assinatura_id_fkey
  FOREIGN KEY (assinatura_id) REFERENCES assinaturas(id) ON DELETE CASCADE;

ALTER TABLE cupons_utilizados DROP CONSTRAINT IF EXISTS cupons_utilizados_assinatura_id_fkey;
ALTER TABLE cupons_utilizados ADD CONSTRAINT cupons_utilizados_assinatura_id_fkey
  FOREIGN KEY (assinatura_id) REFERENCES assinaturas(id) ON DELETE CASCADE;

ALTER TABLE boxes_recebidas DROP CONSTRAINT IF EXISTS boxes_recebidas_pagamento_id_fkey;
ALTER TABLE boxes_recebidas ADD CONSTRAINT boxes_recebidas_pagamento_id_fkey
  FOREIGN KEY (pagamento_id) REFERENCES pagamentos(id) ON DELETE CASCADE;
