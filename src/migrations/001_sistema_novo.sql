-- Sistema novo Faz&Conta.
-- Apaga as tabelas do sistema antigo (combinado: os dados antigos não precisam ser mantidos)
-- e cria a estrutura nova do zero.

DROP TABLE IF EXISTS
  assinaturas, avisos_email, boxes_recebidas, checkouts_pendentes, clientes, codigos_login,
  configuracoes, cores_diario, cupons, cupons_utilizados, enderecos, eventos_asaas_processados,
  melhor_envio_token, membros_familia, pagamentos, templates_email
CASCADE;

-- Códigos sequenciais que nunca se repetem
CREATE SEQUENCE seq_assinante START 1001;
CREATE SEQUENCE seq_assinatura START 1001;
CREATE SEQUENCE seq_envio START 1001;
CREATE SEQUENCE seq_lote START 1;

-- Arquivos enviados (fotos do diário, brinde, fotos da pesquisa, logo da etiqueta)
CREATE TABLE arquivos (
  id BIGSERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo_mime TEXT NOT NULL,
  dados BYTEA NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Configurações simples (chave e valor)
CREATE TABLE configuracoes (
  chave TEXT PRIMARY KEY,
  valor JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO configuracoes (chave, valor) VALUES
  ('preco_plano', '0'),
  ('valor_membro_extra', '15'),
  ('comissao_parceiro', '{"percentual": 10, "regra": "primeira"}'),
  ('comissao_embaixador1', '{"percentual": 5, "regra": "todas"}'),
  ('comissao_embaixador2', '{"percentual": 10, "regra": "todas"}'),
  ('remetente', '{"nome": "Clube Faz&Conta", "endereco": "Av Marcelino Bressiani, 1563", "cep": "07713-040", "cidade": "Caieiras", "uf": "SP"}');

CREATE TABLE cores_diario (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  hex TEXT NOT NULL,
  foto_id BIGINT REFERENCES arquivos(id) ON DELETE SET NULL,
  ativa BOOLEAN NOT NULL DEFAULT true,
  ordem INT NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE promocoes (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('membro_gratis', 'desconto_valor', 'desconto_percentual', 'brinde')),
  valor NUMERIC(10,2),
  qtd_membros INT,
  brinde_frase TEXT,
  brinde_imagem_id BIGINT REFERENCES arquivos(id) ON DELETE SET NULL,
  inicio DATE NOT NULL,
  fim DATE,
  aplica_em TEXT NOT NULL DEFAULT 'primeiro_mes' CHECK (aplica_em IN ('primeiro_mes', 'todas')),
  encerrada_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE parceiros (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT,
  documento TEXT,
  whatsapp TEXT,
  chave_pix TEXT,
  tipo TEXT NOT NULL CHECK (tipo IN ('parceiro', 'embaixador1', 'embaixador2')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cupons (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL,
  tipo_desconto TEXT NOT NULL CHECK (tipo_desconto IN ('valor', 'percentual')),
  valor NUMERIC(10,2) NOT NULL,
  aplica_em TEXT NOT NULL DEFAULT 'primeiro_mes' CHECK (aplica_em IN ('primeiro_mes', 'todas')),
  limite_usos INT,
  validade DATE,
  parceiro_id INT REFERENCES parceiros(id) ON DELETE SET NULL,
  encerrado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cupons_codigo_unico ON cupons (upper(codigo));
-- Um cupom por parceiro
CREATE UNIQUE INDEX cupons_um_por_parceiro ON cupons (parceiro_id) WHERE parceiro_id IS NOT NULL;

CREATE TABLE comissoes_pagas (
  id SERIAL PRIMARY KEY,
  parceiro_id INT NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  mes DATE NOT NULL,                       -- dia 1 do mês fechado
  valor NUMERIC(10,2) NOT NULL,
  pago_em DATE NOT NULL,
  observacao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (parceiro_id, mes)
);

CREATE TABLE perguntas_pesquisa (
  id SERIAL PRIMARY KEY,
  texto TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('nota', 'texto', 'sim_nao', 'multipla', 'unica', 'foto')),
  opcoes JSONB NOT NULL DEFAULT '[]',
  obrigatoria BOOLEAN NOT NULL DEFAULT false,
  ordem INT NOT NULL DEFAULT 0,
  ativa BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE checklist_embalagem (
  id SERIAL PRIMARY KEY,
  item TEXT NOT NULL,
  ordem INT NOT NULL DEFAULT 0
);
INSERT INTO checklist_embalagem (item, ordem) VALUES ('Caixa', 1), ('Cartão', 2);

CREATE TABLE templates_email (
  chave TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  quando TEXT NOT NULL,
  assunto TEXT NOT NULL,
  corpo TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT true,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO templates_email (chave, nome, quando, assunto, corpo) VALUES
  ('cadastro_recebido', 'Recebemos seu cadastro', '30 minutos depois de virar lead, se ainda não pagou',
   'Falta pouco para sua primeira box, {nome}!',
   'Oi, {nome}! Recebemos seu cadastro na Faz&Conta.\n\nPara finalizar sua assinatura, é só acessar o link abaixo (ele vale 7 dias):\n{link_pagamento}'),
  ('pagamento_confirmado', 'Pagamento confirmado', 'A cada mensalidade confirmada',
   'Pagamento confirmado: sua box entrou em produção',
   'Oi, {nome}! Seu pagamento foi confirmado e sua box já está na fila de produção. Enviamos em até 5 dias úteis.\n\nAcompanhe pelo painel: {link_painel}'),
  ('pedido_despachado', 'Pedido despachado', 'Quando a etiqueta é gerada',
   'Sua box saiu para entrega',
   'Oi, {nome}! Sua box está a caminho. Rastreio: {rastreio}'),
  ('entregue', 'Entregue', 'Quando o envio é marcado como entregue',
   'Sua box chegou! Conta pra gente como foi?',
   'Oi, {nome}! Sua box foi entregue. Responda a pesquisa até {prazo_pesquisa} e mande uma foto: ela vai impressa na próxima box.\n{link_pesquisa}'),
  ('lembrete_pesquisa', 'Lembrete da pesquisa', '3 dias antes do prazo, só para quem não respondeu',
   'Faltam 3 dias para responder a pesquisa',
   'Oi, {nome}! Ainda dá tempo de contar como foi a box até {prazo_pesquisa}.\n{link_pesquisa}'),
  ('codigo_acesso', 'Código de acesso', 'Quando a pessoa pede para entrar',
   'Seu código de acesso Faz&Conta',
   'Seu código é {codigo}. Ele vale por 30 minutos.');

CREATE TABLE boxes (
  id SERIAL PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('jornada', 'tematica')),
  numero INT,                               -- posição na jornada (Box 1, 2, 3…)
  nome TEXT,                                -- nome da temática (ex.: Natal 2026)
  capitulo TEXT NOT NULL,
  atividade TEXT NOT NULL,
  checklist JSONB NOT NULL DEFAULT '[]',    -- itens do checklist da atividade
  comprimento_cm NUMERIC(6,1),
  largura_cm NUMERIC(6,1),
  altura_cm NUMERIC(6,1),
  peso_kg NUMERIC(6,3),                     -- peso com 2 membros
  peso_extra_membro_kg NUMERIC(6,3) NOT NULL DEFAULT 0,
  janela_inicio DATE,
  janela_fim DATE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((tipo = 'jornada' AND numero IS NOT NULL) OR (tipo = 'tematica' AND janela_inicio IS NOT NULL AND janela_fim IS NOT NULL))
);
CREATE UNIQUE INDEX boxes_numero_unico ON boxes (numero) WHERE tipo = 'jornada';

CREATE TABLE assinantes (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE DEFAULT ('C' || nextval('seq_assinante')),
  nome TEXT NOT NULL,
  cpf TEXT NOT NULL UNIQUE,                 -- só números
  email TEXT NOT NULL,
  whatsapp TEXT,
  asaas_cliente_id TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assinantes_email ON assinantes (lower(email));

CREATE TABLE assinaturas (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE DEFAULT ('A' || nextval('seq_assinatura')),
  assinante_id INT NOT NULL REFERENCES assinantes(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'aguardando_pagamento', 'cancelada')),
  dia_pagamento INT,
  valor_mensal NUMERIC(10,2) NOT NULL,
  asaas_assinatura_id TEXT,
  cep TEXT, rua TEXT, numero TEXT, complemento TEXT, bairro TEXT, cidade TEXT, uf TEXT,
  cor_diario_id INT REFERENCES cores_diario(id) ON DELETE SET NULL,
  proxima_box_numero INT NOT NULL DEFAULT 1,
  meses_pagos INT NOT NULL DEFAULT 0,
  cupom_id INT REFERENCES cupons(id) ON DELETE SET NULL,
  promocao_id INT REFERENCES promocoes(id) ON DELETE SET NULL,
  regra_comissao JSONB,                     -- tipo e percentual do parceiro no dia em que assinou
  observacoes TEXT,
  origem TEXT NOT NULL DEFAULT 'carrinho' CHECK (origem IN ('carrinho', 'link', 'existente', 'painel')),
  cancelada_em TIMESTAMPTZ,
  motivo_cancelamento TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assinaturas_assinante ON assinaturas (assinante_id);

CREATE TABLE leads (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  cpf TEXT NOT NULL,
  email TEXT NOT NULL,
  whatsapp TEXT,
  cor_diario_id INT REFERENCES cores_diario(id) ON DELETE SET NULL,
  endereco JSONB,
  etapa TEXT NOT NULL DEFAULT 'endereco' CHECK (etapa IN ('endereco', 'pagamento')),
  temperatura TEXT CHECK (temperatura IN ('frio', 'morno', 'quente', 'perdido')),
  perdido_em TIMESTAMPTZ,
  observacoes TEXT,
  cupom_codigo TEXT,
  email_cadastro_enviado_em TIMESTAMPTZ,
  convertido_em TIMESTAMPTZ,
  assinatura_id INT REFERENCES assinaturas(id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- O mesmo CPF preenchendo de novo sem pagar atualiza o lead que já existe
CREATE UNIQUE INDEX leads_cpf_aberto ON leads (cpf) WHERE convertido_em IS NULL;

CREATE TABLE membros (
  id SERIAL PRIMARY KEY,
  assinatura_id INT REFERENCES assinaturas(id) ON DELETE CASCADE,
  lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  nascimento DATE,
  genero TEXT NOT NULL DEFAULT 'nao_informado' CHECK (genero IN ('feminino', 'masculino', 'nao_informado')),
  tipo TEXT NOT NULL CHECK (tipo IN ('adulto', 'crianca', 'extra')),
  ordem INT NOT NULL DEFAULT 0,
  CHECK (assinatura_id IS NOT NULL OR lead_id IS NOT NULL)
);

CREATE TABLE links_pagamento (
  id SERIAL PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL CHECK (tipo IN ('primeira', 'pendente')),
  lead_id INT REFERENCES leads(id) ON DELETE CASCADE,
  assinatura_id INT REFERENCES assinaturas(id) ON DELETE CASCADE,
  cupom_id INT REFERENCES cupons(id) ON DELETE SET NULL,
  desconto_tipo TEXT CHECK (desconto_tipo IN ('valor', 'percentual')),
  desconto_valor NUMERIC(10,2),
  desconto_aplica_em TEXT CHECK (desconto_aplica_em IN ('primeiro_mes', 'todas')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em TIMESTAMPTZ NOT NULL,
  pago_em TIMESTAMPTZ
);

CREATE TABLE cobrancas (
  id SERIAL PRIMARY KEY,
  assinatura_id INT NOT NULL REFERENCES assinaturas(id) ON DELETE CASCADE,
  asaas_cobranca_id TEXT UNIQUE,
  vencimento DATE,
  pago_em DATE,
  valor_cheio NUMERIC(10,2),
  desconto NUMERIC(10,2) NOT NULL DEFAULT 0,
  valor_pago NUMERIC(10,2),
  situacao TEXT NOT NULL DEFAULT 'prevista' CHECK (situacao IN ('prevista', 'paga', 'recusada', 'vencida_sem_resposta')),
  motivo TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cobrancas_assinatura ON cobrancas (assinatura_id);

CREATE TABLE lotes (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE DEFAULT ('L' || lpad(nextval('seq_lote')::text, 2, '0')),
  box_id INT REFERENCES boxes(id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  fechado_em TIMESTAMPTZ
);

CREATE TABLE envios (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE DEFAULT ('#' || nextval('seq_envio')),
  assinatura_id INT NOT NULL REFERENCES assinaturas(id) ON DELETE CASCADE,
  cobranca_id INT REFERENCES cobrancas(id) ON DELETE SET NULL,
  box_id INT REFERENCES boxes(id) ON DELETE SET NULL,
  leva_diario BOOLEAN NOT NULL DEFAULT false,
  cor_diario_id INT REFERENCES cores_diario(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pagamento_confirmado'
    CHECK (status IN ('pagamento_confirmado', 'em_producao', 'embalado', 'enviado', 'entregue')),
  pago_em DATE,
  valor_pago NUMERIC(10,2),
  prazo DATE,
  lote_id INT REFERENCES lotes(id) ON DELETE SET NULL,
  checklist JSONB NOT NULL DEFAULT '{}',    -- itens marcados
  logistica TEXT CHECK (logistica IN ('melhor_envio', 'propria')),
  me_servico TEXT,
  me_valor NUMERIC(10,2),
  me_etiqueta_id TEXT,
  rastreio TEXT,
  entregador TEXT,
  etiqueta_gerada_em TIMESTAMPTZ,
  enviado_em DATE,
  previsao_entrega DATE,
  entregue_em DATE,
  brinde JSONB,
  antigo BOOLEAN NOT NULL DEFAULT false,    -- envio cadastrado à mão (assinante que já existia)
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX envios_assinatura ON envios (assinatura_id);
CREATE INDEX envios_status ON envios (status);

CREATE TABLE respostas_pesquisa (
  id SERIAL PRIMARY KEY,
  envio_id INT NOT NULL REFERENCES envios(id) ON DELETE CASCADE,
  pergunta_id INT REFERENCES perguntas_pesquisa(id) ON DELETE SET NULL,
  pergunta_texto TEXT NOT NULL,             -- a pergunta como estava quando foi respondida
  tipo TEXT NOT NULL,
  resposta JSONB,
  foto_id BIGINT REFERENCES arquivos(id) ON DELETE SET NULL,
  respondida_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX respostas_envio ON respostas_pesquisa (envio_id);

CREATE TABLE codigos_acesso (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  codigo_hash TEXT NOT NULL,
  expira_em TIMESTAMPTZ NOT NULL,
  usado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE eventos_asaas (
  id SERIAL PRIMARY KEY,
  evento_id TEXT UNIQUE,
  tipo TEXT NOT NULL,
  payload JSONB NOT NULL,
  recebido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  processado_em TIMESTAMPTZ,
  erro TEXT
);
