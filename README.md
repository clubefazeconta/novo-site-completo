# Faz&Conta — Ambiente Unificado

Fase 1: fundação do projeto.

## Passo a passo

1. **Criar o repositório**
   - Crie um repo novo no GitHub (ex: `faz-conta-site`) e suba esta pasta nele.

2. **Criar o projeto no Railway**
   - No Railway, "New Project" → "Deploy from GitHub repo" → selecione o repositório.
   - Adicione um plugin **PostgreSQL** ao mesmo projeto (Railway já cria a variável
     `DATABASE_URL` automaticamente e a injeta no serviço).

3. **Rodar a migration (criar as tabelas)**
   - Localmente, copie `.env.example` para `.env` e cole o valor de `DATABASE_URL`
     que aparece na aba "Variables" do plugin Postgres no Railway.
   - Rode:
     ```
     npm install
     npm run migrate
     ```
   - Isso cria as 6 tabelas da Fase 1 (`clientes`, `assinaturas`, `membros_familia`,
     `enderecos`, `boxes_recebidas`, `codigos_login`).

4. **Conferir que subiu certo**
   - Depois do deploy no Railway, acesse `/health` na URL do serviço — deve
     responder `{"status":"ok","banco":"conectado"}`.

## Próxima fase

Fase 2: login por código (endpoint de gerar código + endpoint de validar código).
