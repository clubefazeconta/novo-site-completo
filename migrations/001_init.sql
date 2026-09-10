-- Fase 1 — Fundação: schema inicial do ambiente unificado Faz&Conta

CREATE TABLE IF NOT EXISTS clientes (
  id SERIAL PRIMARY KEY,
  nome VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  telefone VARCHAR(20),
  asaas_customer_id VARCHAR(50) UNIQUE,
  criado_em TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assinaturas (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  asaas_subscription_id VARCHAR(50) UNIQUE,
  status VARCHAR(20) NOT NULL,
  data_inicio DATE,
  proxima_cobranca DATE,
  atualizado_em TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS membros_familia (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  nome VARCHAR(255) NOT NULL,
  data_nascimento DATE,
  criado_em TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enderecos (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  cep VARCHAR(9),
  logradouro VARCHAR(255),
  numero VARCHAR(20),
  complemento VARCHAR(100),
  bairro VARCHAR(100),
  cidade VARCHAR(100),
  estado VARCHAR(2),
  padrao BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS boxes_recebidas (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  mes_referencia DATE,
  status_envio VARCHAR(30) DEFAULT 'aguardando',
  melhor_envios_etiqueta_id VARCHAR(50),
  codigo_rastreio VARCHAR(50),
  enviado_em TIMESTAMP,
  entregue_em TIMESTAMP
);

CREATE TABLE IF NOT EXISTS codigos_login (
  id SERIAL PRIMARY KEY,
  cliente_id INTEGER REFERENCES clientes(id),
  codigo VARCHAR(6),
  expira_em TIMESTAMP,
  usado BOOLEAN DEFAULT false,
  criado_em TIMESTAMP DEFAULT NOW()
);
