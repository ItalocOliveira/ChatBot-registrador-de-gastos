# Bot de Controle de Gastos

Um bot de WhatsApp mal-educado, mas competente, que anota seus gastos pra você. Manda `"gastei 50 no mercado"` e ele registra sozinho.

Feito com **Node.js**, **TypeScript**, **Evolution API** (conexão com o WhatsApp), **OpenAI (Structured Outputs)** e **Prisma ORM 7** com **Postgres**.

## Como funciona

```
WhatsApp ⇄ Evolution API ──webhook──▶ bot ⇄ OpenAI (só classifica)
                ▲                      │
                └──── sendText ◀───────┴──▶ Postgres (Prisma)
```

1. A Evolution API recebe a mensagem e chama `POST /webhook` no bot.
2. A OpenAI **classifica** a mensagem (gasto, resumo, saudação…) — não inventa números nem gera a resposta.
3. O código decide: grava o gasto, soma o mês, ou sorteia uma resposta pré-escrita.
4. O bot responde pela Evolution API (`POST /message/sendText/{instancia}`).

Detalhes de arquitetura e decisões: [AGENTS.md](AGENTS.md).

## Rodando localmente

Pré-requisitos: Node 22+, Docker Desktop, um Postgres (`DATABASE_URL`) e uma chave da OpenAI.

```bash
npm install
npx prisma generate
cp .env.example .env              # preencha DATABASE_URL, OPENAI_API_KEY, EVOLUTION_API_KEY
cp evolution.env.example evolution.env   # use a MESMA chave em AUTHENTICATION_API_KEY
docker compose up -d              # Evolution API + Postgres + Redis (da Evolution)
npm run dev                       # bot na porta 3000
npx ts-node scripts/setup-instancia.ts   # cria a instância + webhook (uma vez)
```

Depois, gere o QR em `http://localhost:8080/manager` (ou `GET /instance/connect/gastos` com o header `apikey`) e escaneie em WhatsApp → Aparelhos conectados.

## Deploy (Railway)

Serviços: **bot** (este repo, `Dockerfile`), **Evolution API** (imagem `evoapicloud/evolution-api:v2.3.8`), **Postgres** e **Redis** da Evolution.

- **Evolution:** volume em `/evolution/instances`; variáveis iguais às de `evolution.env.example`, com `SERVER_URL` público, `DATABASE_CONNECTION_URI` e `CACHE_REDIS_URI` apontando para os serviços do Railway e uma `AUTHENTICATION_API_KEY` forte.
- **Bot:** `DATABASE_URL`, `OPENAI_API_KEY`, `EVOLUTION_API_URL` (de preferência a URL privada da Evolution), `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`. O `CMD` roda `prisma migrate deploy` antes de iniciar.
- **Instância:** rode `scripts/setup-instancia.ts` uma vez apontando para a Evolution do Railway, com `WEBHOOK_URL` = `http://<servico-do-bot>.railway.internal:<PORT>/webhook`, e escaneie o QR.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | bot em desenvolvimento (`ts-node`) |
| `npm run build` / `npm start` | compila e roda `dist/main.js` |
