# Sistema Faz&Conta

Site de assinatura, painel do assinante e painel interno. Node/Express + Postgres, no Railway.

## Rodar localmente

```bash
cp .env.example .env   # preencha DATABASE_URL, JWT_SECRET e ADMIN_PASSWORD
npm install
npm run migrate
npm run dev            # http://localhost:3000/painel/
```

## Estrutura

- `index.js`: servidor
- `src/migrations/`: banco de dados (cada arquivo roda uma vez; ficam registrados na tabela `migracoes`)
- `src/routes/admin/`: API do painel interno (`/api/admin/...`)
- `src/lib/`: cálculo de preço e ajudantes
- `public/painel/`: telas do painel interno

## Atenção

A migração `001_sistema_novo.sql` apaga as tabelas do sistema antigo e cria as novas.
Ela roda sozinha no primeiro deploy desta versão.

## Etapas

1. Painel interno: Configurações, Boxes, Parceiros, Leads, Assinantes e fichas, Hoje (feito)
2. Carrinho, lead e pagamento pelo Asaas; webhooks; conferência diária das cobranças
3. Fila de produção, lotes, impressos, Melhor Envio e Envios
4. Painel do assinante (entrar por código, Minha box, Meus dados, pesquisa)
5. E-mails (Resend) e Relatórios
