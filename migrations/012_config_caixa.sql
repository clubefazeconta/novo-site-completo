-- Fase 8 — configurações da caixa e do envio, editáveis no painel do
-- mesmo jeito que o preço. O peso é só um padrão inicial: como o peso
-- varia por quantidade de membros/mês, dá pra editar na hora de cotar.
INSERT INTO configuracoes (chave, valor) VALUES
  ('caixa_altura_cm', '9'),
  ('caixa_largura_cm', '20'),
  ('caixa_comprimento_cm', '32'),
  ('caixa_peso_padrao_kg', '0.5'),
  ('cep_origem', ''),
  ('remetente_nome', ''),
  ('remetente_documento', ''),
  ('remetente_telefone', ''),
  ('remetente_email', 'contato@clubefazeconta.com.br'),
  ('remetente_endereco', ''),
  ('remetente_numero', ''),
  ('remetente_bairro', ''),
  ('remetente_cidade', ''),
  ('remetente_uf', '')
ON CONFLICT (chave) DO NOTHING;
