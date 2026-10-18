-- Registro dos e-mails automáticos: evita mandar o mesmo e-mail duas vezes e mostra o que saiu ou falhou.
CREATE TABLE emails_enviados (
  id SERIAL PRIMARY KEY,
  chave TEXT NOT NULL,                 -- qual e-mail (templates_email.chave)
  referencia TEXT NOT NULL,            -- ex.: envio:12, lead:5 (um e-mail por referência)
  para TEXT NOT NULL,
  assunto TEXT,
  status TEXT NOT NULL CHECK (status IN ('enviado', 'erro')),
  resend_id TEXT,
  erro TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chave, referencia)
);
-- Pedido despachado sai quando há rastreio (Melhor Envio) ou na hora da etiqueta (logística própria).
UPDATE templates_email SET quando = 'Quando a etiqueta é gerada (logística própria) ou quando o rastreio aparece (Melhor Envio)' WHERE chave = 'pedido_despachado';
