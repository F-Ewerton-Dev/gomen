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

## Deploy

### Opção A — Docker (recomendado, ex.: Hostinger VPS)

```bash
cp .env.example .env         # defina INVITE_CODE e SESSION_SECRET fortes
docker compose up -d --build
```

O SQLite fica no volume `gomen-data` (persistente). A app escuta na porta 3000.

### Opção B — Hostinger VPS com HTTPS (proxy reverso)

1. No painel da Hostinger, crie um **VPS** e instale Docker.
2. Suba o projeto e rode `docker compose up -d --build`.
3. Aponte seu domínio (registro A) para o IP do VPS.
4. Coloque um proxy reverso na frente para TLS **e para repassar WebSocket**.

Exemplo com **Nginx**:

```nginx
server {
  server_name gomen.seudominio.com;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;      # necessário p/ Socket.IO
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Depois rode o Certbot (`certbot --nginx`) para o HTTPS. Como `NODE_ENV=production`,
o cookie de sessão sai com `secure`, então **use HTTPS**.

> Alternativa simples: **Caddy**, que resolve TLS sozinho —
> `gomen.seudominio.com { reverse_proxy 127.0.0.1:3000 }`.

### Opção C — Hostinger "Node.js hosting" (sem Docker)

1. Garanta **Node ≥ 23.4** no painel (ou ative WebSocket + use a flag
   `--experimental-sqlite` se só houver Node 22.x).
2. Faça `npm install` e `npm run build` (local ou no servidor) e suba:
   `packages/*/dist`, `packages/*/package.json`, `package.json`,
   `package-lock.json` e `packages/client/dist`.
3. No servidor: `npm ci --omit=dev`.
4. Defina o **arquivo de entrada**: `packages/server/dist/index.js`.
5. Configure as variáveis de ambiente e **habilite WebSocket** no painel.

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
