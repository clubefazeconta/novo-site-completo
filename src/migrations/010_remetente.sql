-- Remetente impresso na etiqueta da logística própria (modelo da Faz&Conta).
INSERT INTO configuracoes (chave, valor) VALUES ('remetente',
  '{"nome": "Clube Faz&Conta", "endereco": "Av Marcelino Bressiani, 1563", "cep": "07713-040", "cidade": "Caieiras", "uf": "SP"}')
ON CONFLICT (chave) DO NOTHING;
