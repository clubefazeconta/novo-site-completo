-- Fase 5 — campos adicionais pra área do cliente (box atual + histórico)

ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS data_pagamento DATE;
ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS data_prevista_envio DATE;
-- Texto curto com o último status conhecido dos Correios/transportadora
-- (ex: "Objeto postado", "Em trânsito", "Entregue") — atualizado depois,
-- na Fase 7, quando a integração com o rastreio do Melhor Envios existir.
ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS ultimo_status_rastreio VARCHAR(100);
