-- Login do painel da equipe: e-mail autorizado + senha + código de 6 números no e-mail (computador confiável por 30 dias).
INSERT INTO configuracoes (chave, valor) VALUES ('admin_emails', '["contato@clubefazeconta.com.br", "li.moraes.9@gmail.com"]'::jsonb)
  ON CONFLICT (chave) DO NOTHING;
INSERT INTO templates_email (chave, nome, quando, assunto, corpo) VALUES ('codigo_admin', 'Código do painel da equipe',
  'Quando alguém da equipe entra no painel num computador novo',
  'Código para entrar no painel Faz e Conta',
  E'Seu código para entrar no painel da equipe Faz e Conta é:\n\n{codigo}\n\nEle vale por 15 minutos.\n\nSe não foi você que tentou entrar, troque a senha do painel e fale com a equipe.')
  ON CONFLICT (chave) DO NOTHING;
