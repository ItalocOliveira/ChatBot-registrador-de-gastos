# AGENTS.md

Contexto para qualquer agente (humano ou IA) que for mexer neste projeto.

## O que é o projeto

Bot de WhatsApp para controle de gastos pessoais. O usuário manda uma mensagem em linguagem natural (ex: "gastei 50 no mercado") e o bot registra o gasto num Postgres, ou responde de forma apropriada se a mensagem não for um gasto completo.

O bot tem "personalidade": as respostas são informais e usam gírias/palavrão leve em português brasileiro, de propósito — é decisão de produto, não bug de tom.

A conexão com o WhatsApp é feita pela **Evolution API** (v2, Baileys), que roda como serviço separado. O projeto anterior usava WPPConnect; essa lib não existe mais aqui.

## Princípio arquitetural central: "a IA classifica, o código decide"

- A OpenAI (`src/services/extracaoGasto.service.ts`) **só classifica** a mensagem em um `tipo` (enum fechado via JSON Schema `strict: true`) e extrai `valor`/`categoria`/`descricao` quando aplicável.
- A IA **nunca gera texto de resposta livre** e **nunca acessa o banco** — não sabe totais, não pode inventar números.
- O resto (o que fazer, qual frase mandar, somas) é código, sem chamada à IA.

Motivos: custo e confiabilidade. **Não reintroduza geração de texto livre pela IA para as respostas.**

## Fluxo de uma mensagem

```
Evolution API ──POST /webhook──▶ main.ts ──▶ lib/webhook.ts (parseWebhook) ──▶ handlers/mensagem.handler.ts
                                                                                   │ Mensageiro.enviarTexto ──▶ lib/evolution.ts ──▶ Evolution API
                                                                                   ├─▶ services/* ──▶ repositories/* ──▶ Prisma ──▶ Postgres
                                                                                   └─▶ services/extracaoGasto.service.ts ──▶ OpenAI
```

- `main.ts`: bootstrap + servidor HTTP (`node:http`) com `POST /webhook*` e `GET /health`. Responde 200 **antes** de processar (IA + banco demoram) e dispara `handleMessage` sem bloquear a resposta HTTP.
- `lib/webhook.ts`: `parseWebhook(body)` converte o payload `messages.upsert` da Evolution em `MensagemRecebida` (`chatId`, `numero`, `nome`, `texto`, `isGrupo`, `fromMe`). Ignora outros eventos e mensagens sem texto.
- `handleMessage(mensageiro, msg, deps)`:
  1. Ignora grupos (`@g.us`), mensagens próprias (`fromMe`) e vazias.
  2. `usuariosService.findOrCreate({ numero, nome })` — roda em toda mensagem válida; tolera corrida (duas mensagens simultâneas do mesmo número, erro `P2002`).
  3. `extrairGasto(texto)` → `{ tipo, valor, categoria, descricao }`.
  4. Grava a mensagem crua em `Mensagem` (fire-and-forget com `.catch`, estoque para curadoria futura — ver abaixo).
  5. Roteia por tipo: `gasto` grava; `sugestao` grava em `Sugestao` (com checagem extra de que começa com `/sugestao`); `resumo` soma os gastos do mês **do usuário**; demais tipos só respondem com frase sorteada.
  6. Qualquer erro cai numa mensagem genérica ao usuário.

### Números, `chatId` e `@lid`

- O **`chatId`** (`key.remoteJid` do webhook) é o que se usa para **responder** (`enviarTexto`).
- O **`numero`** persistido em `Usuario`/`Mensagem`/`Sugestao` são só os **dígitos** (ex: `558393804313`). Para contatos `@lid`, a Evolution traz o telefone real em `key.remoteJidAlt`; `parseWebhook` usa ele. Se não vier, cai no JID inteiro (`...@lid`) — fallback de última instância que pode duplicar usuários.
- Não existe mais `resolverNumeroCanonico`/`getPnLidEntry` (era do WPPConnect).

### Cliente Evolution (`src/lib/evolution.ts`)

`EvolutionClient implements Mensageiro` (`enviarTexto(chatId, texto)`). Faz `POST {EVOLUTION_API_URL}/message/sendText/{EVOLUTION_INSTANCE}` com header `apikey`. O body manda `number`, `text` e `textMessage.text` juntos, porque a doc e as versões divergem — funciona na v2.3.8 testada. O handler depende da interface `Mensageiro`, não da classe (facilita mock).

## Tipos de mensagem (`TipoMensagem`, `src/types/gasto.ts`)

| Tipo | Significado | Ação |
|---|---|---|
| `gasto` | valor + item identificáveis | grava no banco |
| `sem_item` | tem valor, falta o item | só responde |
| `sem_preco` | tem item, falta o valor | só responde |
| `saudacao` / `agradecimento` / `outro` | conversa / fora do escopo | só responde |
| `resumo` | pedido de total do mês | consulta e responde com total |
| `sugestao` | começa com `/sugestao` | grava em `Sugestao` |
| `sugestao_mal_feita` | parece sugestão sem `/sugestao` | pede pra reenviar com o comando |
| `comando` | exatamente `/comandos` | responde com a lista de comandos |
| `comando_mal_feito` | `/comandos` + texto | pede pra mandar `/comandos` sozinho |

Novo tipo exige mexer em **três lugares**: `TipoMensagem`, `enum` do `SCHEMA_RESULTADO` + texto das `INSTRUCOES` (em `extracaoGasto.service.ts`) e `RESPOSTAS` (`src/config/respostas.ts`, o `Record` dá erro de compilação se faltar).

## Respostas (`src/config/respostas.ts`)

Lista fixa de frases por tipo; `sortearResposta(tipo)` sorteia evitando repetir a última daquele tipo (memória só em runtime). O sorteio é em código de propósito — LLMs favorecem sempre a mesma opção. Evite listas de 1 item (mata a variedade). `RESPOSTAS.comando` guarda a lista de comandos e **precisa ser atualizada manualmente** quando surgir comando novo.

## Camadas

`handler → services → repositories (implementam interfaces/I*Repository) → Prisma → Postgres`. Services dependem das **interfaces**, injetadas por construtor em `main.ts`. `lib/prisma.ts` é o único lugar que instancia `PrismaClient` (singleton `globalThis`, driver adapter `@prisma/adapter-pg`, exigido pelo Prisma 7). `src/env.ts` carrega `.env` só se o arquivo existir (em produção as variáveis vêm do ambiente) e precisa ser o **primeiro import** de `main.ts`.

## Banco de dados (Prisma 7)

- Models: `Gasto` (FK obrigatória para `Usuario`), `Usuario` (`numero` único), `Mensagem` e `Sugestao` (logs soltos, **sem FK** de propósito).
- `Gasto.valor` é `String` (conversão para número em código na soma). Cuidado ao mexer em cálculos monetários.
- `getGastosDoMes` calcula o intervalo do mês em JS (fuso do processo — em container costuma ser UTC).
- Client gerado em `src/generated/prisma` (ignorado pelo git): rode `npx prisma generate` após mudar o schema e `npx prisma migrate dev --name <algo>` para migrations.
- **Nunca rode `prisma migrate reset`, `db push --force-reset` ou `--accept-data-loss`, nem apague dados, sem confirmação explícita do usuário na mensagem atual.**

## Estoque de mensagens e `/sugestao`

- Toda mensagem válida é gravada em `Mensagem` (best-effort, não pode derrubar o fluxo) para curadoria manual futura de respostas. Não construa leitura/dashboard disso sem pedido explícito.
- `/sugestao <texto>` grava em `Sugestao` (`descricao` do resultado carrega o texto sem o prefixo). O handler confere o prefixo em código mesmo confiando na IA. Também só coleta — sem feature de leitura.

## Infra e variáveis de ambiente

- Local: `docker-compose.yml` sobe Evolution API (`evoapicloud/evolution-api:v2.3.8`) + Postgres + Redis próprios dela (não são o banco do bot). Config em `evolution.env` (não commitado; modelo em `evolution.env.example`).
- `scripts/setup-instancia.ts` cria a instância e o webhook (rodar uma vez). O QR sai em `/manager` ou `GET /instance/connect/<instancia>`.
- Bot: `DATABASE_URL`, `OPENAI_API_KEY`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` (igual à `AUTHENTICATION_API_KEY` da Evolution), `EVOLUTION_INSTANCE`, `PORT`, `WEBHOOK_URL` (só pro script), `DEBUG_WEBHOOK=true` (loga o corpo cru).
- `.env` só é lido no boot: **reinicie o bot depois de mudar variáveis** (já causou 401 ao rotacionar a chave).
- Deploy: `Dockerfile` (sem Chromium) roda `prisma migrate deploy` e `npm start`. Detalhes no README.

## O que evitar

- Não adicione fallback para cenários que o `strict: true` do JSON Schema já garante (ex: `tipo` fora do enum).
- Não faça a IA gerar a resposta final.
- Não instancie `PrismaClient` fora de `src/lib/prisma.ts`.
- Não esqueça `await` em chamadas ao Prisma/OpenAI/`enviarTexto`.
- O formato do webhook da Evolution não é bem documentado: ao mudar de versão da imagem, valide com `DEBUG_WEBHOOK=true` antes de confiar no parser.
