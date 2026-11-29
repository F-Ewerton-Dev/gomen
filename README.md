# Gomen 🌸

Recriação do jogo de tabuleiro *Sorry!* para **2 jogadores**, jogável no navegador, em tempo real. Tema japonês (sakura), personagens **Samurai × Oni**.

- **Motor de regras puro** (`@gomen/engine`) — 100% testado, sem rede nem banco.
- **Servidor autoritativo** (Fastify + Socket.IO + SQLite) — valida toda jogada.
- **Cliente** (React + Vite + Zustand) — tabuleiro em SVG, cartas em camadas, animações (Framer Motion).

> A fonte da verdade do projeto é o `CLAUDE.md`.

## Stack e decisões

| Camada | Escolha |
|---|---|
| Linguagem | TypeScript (monorepo npm workspaces) |
| Servidor | Node.js + Fastify + Socket.IO |
| Banco | SQLite via **`node:sqlite`** (builtin do Node) + SQL tipado |
| Auth | usuário + senha (**bcryptjs**), sessão em cookie `httpOnly` |
| Cliente | React + Vite + Zustand + Framer Motion |
| Testes | Vitest |

> **Nota sobre o banco:** o CLAUDE.md sugeria `better-sqlite3` + Drizzle, mas o
> `better-sqlite3` exige compilação nativa que falha no Node 26. Trocamos pelo
> módulo **`node:sqlite`** (SQLite embutido no Node, mesmo arquivo `.sqlite`,
> zero dependências nativas) e por **bcryptjs** (JS puro) no lugar do argon2.
> Requer **Node ≥ 23.4** (ou ≥ 22.5 com a flag `--experimental-sqlite`).

## Estrutura

```
gomen/
├─ packages/
│  ├─ engine/   # regras puras + testes (board, cards, rules, protocol)
│  ├─ server/   # Fastify + Socket.IO + node:sqlite + auth
│  └─ client/   # React + Vite (pages, components, board SVG, cartas)
├─ Dockerfile
├─ docker-compose.yml
└─ .env.example
```

## Rodando localmente

Requisitos: **Node ≥ 23.4** (testado no Node 26) e npm.

```bash
npm install
cp .env.example .env        # ajuste INVITE_CODE e SESSION_SECRET
npm run build               # compila engine, server e client
```

### Desenvolvimento (hot reload)

Em dois terminais:

```bash
npm run dev:server   # API + Socket.IO em http://localhost:3000
npm run dev:client   # Vite em http://localhost:5173 (proxy para o servidor)
```

Abra **http://localhost:5173**.

### Produção local (um processo só)

Depois do `npm run build`, o servidor serve o cliente compilado:

```bash
node --env-file-if-exists=.env packages/server/dist/index.js
# http://localhost:3000
```

## Testes

```bash
npm test                               # todos os pacotes
npm test --workspace @gomen/engine     # só o motor de regras
npm test --workspace @gomen/server     # integração de auth
```

O motor cobre todas as regras obrigatórias: sair do Start, escorregadores
(incluindo bumpar os próprios peões), bump, zona segura, Home exato, 7 dividido,
troca do 11, Sorry!, recuos, passar a vez, reembaralhar o descarte e vitória.

## Variáveis de ambiente (`.env`)

| Variável | Descrição |
|---|---|
| `INVITE_CODE` | Código necessário para cadastrar (trava de convite) |
| `SESSION_SECRET` | Segredo para assinar os cookies de sessão |
| `MAX_USERS` | Máximo de contas (padrão `2`) |
| `PORT` | Porta do servidor (padrão `3000`) |
| `DATABASE_PATH` | Caminho do arquivo SQLite |
| `NODE_ENV` | `development` ou `production` |

As duas únicas contas se cadastram com o `INVITE_CODE`; depois de 2 contas, o
cadastro fecha.

## Deploy (grátis): Vercel + Supabase

Arquitetura de produção: **frontend na Vercel** (grátis) + **Supabase** (grátis)
como backend — Postgres, Auth e Realtime — com o **engine do jogo rodando numa
Edge Function** (`supabase/functions/game`), que é a autoridade das jogadas.
Nada fica "ligado" cobrando; escala a zero.

```
Navegador (Vercel, SPA React)
   │  auth + leitura (Supabase JS, anon key)
   │  ações do jogo → Edge Function "game" (service role, roda o engine)
   ▼
Supabase: Postgres (rooms/profiles/friends) + Realtime (rooms) + Auth
```

### 1. Criar o projeto Supabase

1. Crie um projeto grátis em supabase.com.
2. **SQL Editor** → cole e rode o `supabase/schema.sql` (cria tabelas, RLS e Realtime).
3. **Authentication → Providers → Email**: **desative "Confirm email"**
   (as contas usam e-mail sintético `usuario@gomen.app`, sem caixa de entrada).
4. Em **Project Settings → API**, anote: `Project URL`, `anon public` e
   `service_role` (secreta).

### 2. Publicar a Edge Function

Com o [Supabase CLI](https://supabase.com/docs/guides/cli):

```bash
npm run sync:engine                      # copia o engine compilado p/ a função
supabase login
supabase link --project-ref SEU_REF
supabase functions deploy game
```

### 3. Criar as contas iniciais (opcional)

```bash
SUPABASE_URL=https://SEU-PROJETO.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=sua-service-role \
node supabase/seed.mjs
```

Cria **Hellen, Cloe e ewerton** (senha `password`), já amigas.

### 4. Publicar o frontend na Vercel

1. Importe o repositório na Vercel (ela lê o `vercel.json` da raiz: build do
   engine + client, saída em `packages/client/dist`, com rewrites de SPA).
2. Em **Settings → Environment Variables**, defina:
   - `VITE_SUPABASE_URL` = o Project URL
   - `VITE_SUPABASE_ANON_KEY` = a chave `anon public`
3. **Deploy.** Pronto — abra a URL da Vercel e jogue.

> **Rodando o frontend local contra o Supabase:** copie
> `packages/client/.env.example` para `packages/client/.env` com as duas
> variáveis e rode `npm run dev:client`.

### Alternativa: self-host (servidor Node + SQLite)

O pacote `@gomen/server` (Fastify + Socket.IO + SQLite) continua no repositório
como opção de self-host num VPS/Docker (`docker compose up -d --build`). Não é
necessário para o deploy Vercel + Supabase acima.

## Como jogar

1. A 1ª pessoa se cadastra com o `INVITE_CODE`, cria uma sala e compartilha o
   **código de 4 letras**.
2. A 2ª pessoa se cadastra (mesmo código de convite) e entra pela lista ou pelo
   código.
3. O criador clica **Começar partida**.
4. No seu turno: **Comprar carta** → clique num peão brilhante (ou escolha a
   jogada na lista) → o peão move. Vence quem levar os **4 peões** ao Home.

Reconexão é automática: ao recarregar, você volta à partida no estado atual.

## Trocar a arte

- Cartas: a arte (sem texto) fica em `packages/client/public/assets/cards/bg/front.png`.
  O número e o texto são desenhados por código — trocar a imagem muda o visual
  sem mexer no código. Zonas calibradas em `src/game.css` (`.card-*`).
- Personagens/peões: `public/assets/pawns/*.png`, configurados em
  `src/theme/players.ts` (`PLAYER_THEMES`).
- Tabuleiro: fundo em `public/assets/board/background.png`; as casas,
  escorregadores e zonas são **desenhadas em SVG** a partir das constantes do
  `engine` (geometria exata).
