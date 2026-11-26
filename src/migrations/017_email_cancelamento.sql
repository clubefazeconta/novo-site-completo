-- E-mail para a família quando a assinatura é cancelada no painel.
INSERT INTO templates_email (chave, nome, quando, assunto, corpo) VALUES
  ('assinatura_cancelada', 'Assinatura cancelada', 'Quando a equipe cancela a assinatura no painel',
   'Sua assinatura Faz&Conta foi cancelada',
   E'Oi, {nome}! Confirmamos o cancelamento da sua assinatura {assinatura}. Nenhuma nova cobrança será feita no seu cartão.\n\nSe alguma box já paga ainda estiver a caminho, ela chega normalmente.\n\nQuando quiser voltar, é só falar com a gente: {link_contato}\nA jornada de vocês continua de onde parou.')
ON CONFLICT (chave) DO NOTHING;
