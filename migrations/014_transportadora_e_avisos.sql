-- Fase 9 — guarda qual transportadora foi usada em cada envio (o link do
-- Melhor Rastreio exige o nome dela na URL, não só o código) e cria um
-- histórico de avisos por e-mail (pagamento confirmado / entrou em
-- produção / enviado), pra mostrar na tela do assinante.
ALTER TABLE boxes_recebidas ADD COLUMN IF NOT EXISTS transportadora VARCHAR(50);

CREATE TABLE IF NOT EXISTS avisos_email (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  tipo VARCHAR(30) NOT NULL, -- 'pagamento_confirmado' | 'entrou_producao' | 'enviado'
  referencia_id INTEGER,     -- id do pagamento ou da box relacionada
  enviado_em TIMESTAMP DEFAULT NOW()
);
