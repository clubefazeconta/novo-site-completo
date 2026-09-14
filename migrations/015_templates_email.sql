-- Fase 9 — modelos de e-mail editáveis pelo painel, com um interruptor
-- "ativo" por tipo (assim dá pra desligar um aviso sem mexer em código).
-- Corpo usa {{placeholders}} substituídos na hora de enviar.
CREATE TABLE IF NOT EXISTS templates_email (
  tipo VARCHAR(30) PRIMARY KEY, -- 'pagamento_confirmado' | 'entrou_producao' | 'enviado' | 'entregue'
  assunto VARCHAR(255) NOT NULL,
  corpo TEXT NOT NULL,
  ativo BOOLEAN DEFAULT true
);

INSERT INTO templates_email (tipo, assunto, corpo, ativo) VALUES
  ('pagamento_confirmado', 'Pagamento confirmado! 💛',
   '<p>Oi, {{nome}}!</p><p>Seu pagamento de R$ {{valor}} foi confirmado. Sua box já entra na fila de produção.</p>', false),
  ('entrou_producao', 'Sua box entrou em produção! 📦',
   '<p>Oi, {{nome}}!</p><p>Sua box da Faz & Conta desse mês já está sendo preparada. Assim que for postada, você recebe o código de rastreio por aqui.</p>', false),
  ('enviado', 'Sua box já saiu pra entrega! 📦',
   '<p>Oi, {{nome}}!</p><p>Sua box da Faz & Conta desse mês já foi postada e está a caminho.</p><p>Código de rastreio: <strong style="font-size:18px;">{{codigoRastreio}}</strong></p><p>Você pode acompanhar o rastreio pelo site da transportadora ou pelo <a href="{{linkRastreio}}">Melhor Rastreio</a>.</p>', false),
  ('entregue', 'Sua box chegou! 🎉',
   '<p>Oi, {{nome}}!</p><p>Sua box da Faz & Conta desse mês acabou de ser entregue. Aproveitem juntos! 💛</p>', true)
ON CONFLICT (tipo) DO NOTHING;
