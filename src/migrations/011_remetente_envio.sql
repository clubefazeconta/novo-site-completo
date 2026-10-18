-- Remetente com os campos que o Melhor Envio pede (endereço separado, documento, telefone e e-mail),
-- e as regras do envio: valor do seguro e nome do item da declaração de conteúdo.
UPDATE configuracoes SET valor = jsonb_build_object(
    'nome', valor->>'nome', 'documento', '', 'telefone', '', 'email', '',
    'rua', 'Av Marcelino Bressiani', 'numero', '1563', 'complemento', '', 'bairro', '',
    'cidade', valor->>'cidade', 'uf', valor->>'uf', 'cep', regexp_replace(valor->>'cep', '\D', '', 'g'))
  WHERE chave = 'remetente' AND valor ? 'endereco';
INSERT INTO configuracoes (chave, valor) VALUES ('envio', '{"seguro": 90, "item": "Faz e Conta", "servicos_ocultos": [1, 2]}')
  ON CONFLICT (chave) DO NOTHING;
