-- Guarda de qual ambiente do Asaas (sandbox ou produção) veio cada aviso do webhook.
ALTER TABLE eventos_asaas ADD COLUMN ambiente TEXT NOT NULL DEFAULT 'producao' CHECK (ambiente IN ('sandbox', 'producao'));
