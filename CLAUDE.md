# GOMEN — Sorry! online para 2 jogadores

> Coloque este arquivo na raiz do projeto e renomeie para `CLAUDE.md` (ou peça ao Claude Code para lê-lo). Ele é a fonte da verdade do projeto.

## 1. Visão geral

- **Gomen** é uma recriação completa do jogo de tabuleiro *Sorry!* (Hasbro), jogável no navegador.
- Só **2 jogadores** (as duas únicas contas que vão existir). Cadastro, login e salas.
- Mesmas regras, mesmo tabuleiro (60 casas no perímetro, 4 lados, 2 escorregadores por lado, zona segura + Home).
- Em tempo real: um jogador joga, o outro vê na hora.
- **Servidor é a autoridade**: o cliente só envia a intenção ("quero mover o peão 2 com esta carta"); o servidor valida, aplica e devolve o novo estado. Nada de lógica de regra confiada ao navegador.
- **Cartas em camadas**: a imagem da carta (arte, **sem nenhum texto**) fica por baixo e o conteúdo (número, texto de efeito) é **desenhado por código** (HTML/CSS) por cima. Você só gera/troca imagens; o Claude Code escreve os números e textos.

## 2. Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | TypeScript em tudo | Tipos compartilhados entre servidor e cliente |
| Servidor | Node.js + Fastify + Socket.IO | Tempo real simples, salas nativas |
| Banco | SQLite (`better-sqlite3`) + Drizzle ORM | Zero configuração, ótimo para 2 usuários |
| Auth | e-mail/usuário + senha (`argon2` ou `bcrypt`), sessão em cookie `httpOnly` | Simples e seguro |
| Cliente | React + Vite + Zustand | Leve e rápido |
| Tabuleiro | SVG gerado por código | Geometria exata; nada de imagem de tabuleiro "desenhada por IA" |
| Animação | Framer Motion (ou CSS) | Peões deslizando, carta virando |
| Testes | Vitest | Motor de regras 100% testado |
| Deploy | Docker + qualquer VPS/Render/Fly/Railway | Um container só |

Estrutura de pastas (monorepo com npm workspaces):

```
gomen/
├─ CLAUDE.md                 # este arquivo
├─ package.json              # workspaces
├─ packages/
│  ├─ engine/                # motor de regras PURO (sem rede, sem banco)
│  │  ├─ src/board.ts        # geometria do tabuleiro
│  │  ├─ src/cards.ts        # baralho e definição das cartas
│  │  ├─ src/rules.ts        # movimentos legais, aplicar jogada
│  │  ├─ src/types.ts
│  │  └─ test/*.test.ts
│  ├─ server/
│  │  ├─ src/index.ts        # Fastify + Socket.IO
│  │  ├─ src/auth.ts
│  │  ├─ src/db.ts
│  │  ├─ src/rooms.ts
│  │  └─ src/gameHandlers.ts
│  └─ client/
│     ├─ src/pages/ (Login, Register, Lobby, Room)
│     ├─ src/components/ (Board, Pawn, Card, Deck, Dice-less HUD)
│     ├─ src/store/
│     └─ public/assets/      # imagens (ver seção 8)
└─ Dockerfile
```

## 3. Regras do jogo (fonte da verdade do motor)

### Objetivo
Levar os **4 peões** da sua cor da área **Start** até a área **Home**. Vence quem colocar os 4 em Home primeiro. Cada jogador joga com **um personagem** (4 cópias da mesma figura). Nesta versão: **Samurai** (lado 0) contra **Oni** (lado 2), em lados opostos. Personagem e lado ficam configuráveis em `PLAYER_THEMES` (seção 8).

### Turno
1. Comprar a carta do topo do baralho.
2. Executar o efeito (se houver jogada legal, é **obrigatório** jogar).
3. Se não houver nenhuma jogada legal, o turno é perdido.
4. Cartas **2** dão direito a comprar de novo depois de jogar.
5. Baralho acabou: embaralhar o descarte e continuar.

### Baralho (45 cartas)

| Carta | Qtd | Efeito |
|---|---|---|
| 1 | 5 | Tirar um peão do Start para a casa de saída **ou** andar 1 |
| 2 | 4 | Tirar um peão do Start **ou** andar 2. **Compra de novo** |
| 3 | 4 | Andar 3 |
| 4 | 4 | Andar **4 para trás** |
| 5 | 4 | Andar 5 |
| 7 | 4 | Andar 7 com um peão **ou dividir** entre dois peões (ex.: 3+4, 2+5…) |
| 8 | 4 | Andar 8 |
| 10 | 4 | Andar 10 **ou** andar 1 para trás |
| 11 | 4 | Andar 11 **ou** trocar de lugar com um peão adversário (opcional; se não puder nenhum dos dois, perde a vez) |
| 12 | 4 | Andar 12 |
| Sorry! | 4 | Pegar um peão seu do Start e colocar no lugar de um peão adversário que esteja no circuito; o adversário volta ao Start. Sem peão no Start ou sem alvo: perde a vez |

Não existem cartas 6 e 9.

### Regras de movimento
- Movimento sempre no sentido horário (exceto cartas de recuo).
- **Não pode terminar em casa ocupada por peão da própria cor** (jogada ilegal).
- **Terminar em casa de adversário**: o adversário é *bumpado* (volta ao Start).
- **Escorregador (slide)**: terminar a jogada na **ponta inicial** de um escorregador de **outra cor** faz o peão deslizar até o fim, **bumpando todos os peões no caminho, inclusive os seus**. Escorregador da própria cor não faz nada.
- Peões **dentro da zona segura** nunca podem ser bumpados, trocados (11) nem alvo de Sorry!.
- **Zona segura**: 5 casas + Home, entrada pelo lado da cor do jogador. Só se entra nela andando para a frente passando pela casa de entrada.
- **Home exige contagem exata**: se a carta passa do Home, o peão não pode usar aquela carta.
- Carta **7 dividida**: os dois peões devem se mover juntos exatamente 7; as duas metades têm que ser legais. Um peão pode terminar no Home usando parte do 7.
- Troca da carta 11: não vale com peão em Start/zona segura/Home; se a troca fizer um peão cair na ponta de escorregador de outra cor, ele desliza.
- Sorry! que coloca peão na ponta de escorregador de outra cor: desliza também.
- Recuos (4 e 10→1) acontecem só no circuito (peão em zona segura/Start não recua).

## 4. Modelo do tabuleiro (constantes do motor)

Circuito com **60 casas** numeradas `0..59` no sentido horário. Cada lado tem 15 casas; o lado `k` (0..3) começa em `base = 15 * k`.

Para cada lado `k`:

- **Escorregador curto**: casas `base+1 .. base+4` (4 casas, ponta inicial = `base+1`).
- **Escorregador longo**: casas `base+9 .. base+13` (5 casas, ponta inicial = `base+9`).
- **Entrada da zona segura**: casa `base+2`.
- **Saída do Start** (onde o peão aparece com 1/2): casa `base+4`.
- Zona segura: 5 casas (`safe 0..4`) seguidas de Home.

> ⚠️ Esses números vêm da memória do tabuleiro oficial. **Antes de seguir, compare com uma foto do tabuleiro real e ajuste só as constantes** em `board.ts`. Todo o resto do código deve usar essas constantes, nunca números soltos.

Layout visual: grade 16×16, casas do perímetro = células da borda (60). Cada casa = 1 célula. Zonas Start/Home/safe desenhadas no interior.

### Estado do peão

```ts
type Pawn =
  | { state: 'start' }
  | { state: 'track'; pos: number }      // 0..59
  | { state: 'safe'; index: number }     // 0..4
  | { state: 'home' };
```

Movimento para frente = andar casa por casa; ao estar em `base+2` da própria cor e ainda restarem passos, entra em `safe[0]`. Isso permite o "truque" clássico: recuar 4 e depois entrar mais rápido na zona segura. **Implementar andando passo a passo** (simples e correto), não com fórmula.

## 5. Estado do jogo e eventos

```ts
type GameState = {
  roomId: string;
  players: [PlayerSeat, PlayerSeat];     // cor, userId, peões
  deck: Card[]; discard: Card[];
  current: 0 | 1;
  drawn: Card | null;                    // carta comprada no turno
  pendingExtraDraw: boolean;
  phase: 'waiting' | 'draw' | 'move' | 'finished';
  winner: 0 | 1 | null;
  log: string[];                         // histórico legível
};
```

Eventos Socket.IO (cliente → servidor): `room:create`, `room:join`, `game:draw`, `game:move` (`{pawnId, to|choice}`), `game:split7`, `game:pass` (quando não há jogada), `room:leave`.
Servidor → cliente: `game:state` (estado filtrado: o baralho **não** é enviado, só a quantidade), `game:legalMoves`, `game:error`, `room:presence`.

O servidor calcula `legalMoves` e envia; o cliente só destaca. Em qualquer `game:move`, o servidor revalida.
Reconexão: ao reconectar, o jogador recebe o estado atual. Persistir o estado da partida no SQLite a cada jogada.

## 6. Auth e limite de 2 pessoas

- Cadastro com `username` + senha. Hash com argon2.
- **Trava de convite**: variável `INVITE_CODE` no `.env`; o cadastro só funciona com esse código **e** só enquanto houver menos de 2 contas (`MAX_USERS=2`).
- Sessão por cookie `httpOnly`, `sameSite=lax`, `secure` em produção. Rate limit em login.
- Sala: o criador gera uma sala com código curto; o outro entra pelo código ou pela lista do lobby. Sala só aceita 2 usuários logados.

## 7. Cartas em camadas (requisito principal)

Cada carta no cliente é a pilha de duas camadas do mesmo tamanho (proporção 2:3):

- **Camada 1 — imagem (você gera, sem texto):** `cards/art/<valor>.png` se existir; se não existir, usa `cards/bg/front.png` (fundo único para todas). Verso: `cards/bg/back.png`.
- **Camada 2 — conteúdo (código, HTML/CSS):** número grande no centro, número pequeno no canto superior esquerdo e no inferior direito (invertido), texto de efeito embaixo, e ícone opcional em SVG.

```tsx
<div className="card" style={{ containerType: 'inline-size' }}>
  <img className="card-art" src={artFor(card.value)} />       {/* camada 1 */}
  <span className="corner tl">{label}</span>                  {/* camada 2 */}
  <span className="big">{label}</span>
  <p className="effect">{effectText}</p>
  <span className="corner br">{label}</span>
</div>
```

Regras de implementação:
- Os textos ficam num arquivo único `client/src/cards/cardText.ts` (valor → rótulo + texto de efeito em português), conforme a tabela da seção 3. Carta Sorry! mostra "GOMEN!" no lugar do número.
- Fonte configurável por variável CSS (`--card-font`), carregada via `@font-face`/Google Fonts. Tamanhos em unidades `cqw` (container query) para a carta escalar sem quebrar.
- Cor do texto e contorno (`-webkit-text-stroke` ou `text-shadow`) também por variável CSS, para ler bem em qualquer arte.
- Trocar o visual = substituir as imagens em `cards/art` ou `cards/bg`. Nenhum código muda. Para um tema novo, criar `/assets/themes/<tema>/...` e mudar a constante `THEME`.
- Zonas do conteúdo, **calibradas na arte real** `bg/front.png` (1024×1536 px; no CSS usar % dessas medidas). A arte tem ornamentos dourados nos 4 cantos, dragão no topo esquerdo, pagode no topo direito e flores nos cantos inferiores. A região mais calma é o miolo, entre y 520 e y 1000:

| Elemento | Posição (x · y) | Observação |
|---|---|---|
| Número de canto (sup. esquerdo) | 60–200 · 140–300 | abaixo do losango dourado |
| Número de canto (inf. direito, invertido) | 824–964 · 1236–1396 | acima do losango dourado |
| Número grande | 262–762 · 520–900 | zona mais calma |
| Texto de efeito | 140–884 · 920–1080 | fonte com tamanho automático, até 2 linhas |

- Os cantos e o texto de efeito ficam sobre uma **plaquinha de papel** desenhada por código (`background: rgba(254,230,201,.88)`, `border-radius`, leve `box-shadow`), porque nos cantos inferiores a arte tem flores e a ponte, e sem a plaquinha o texto perde contraste.
- Cor do texto: vinho `#780000`, com contorno claro `#FEE6C9`. Fonte arredondada e grossa, no estilo do logo (ex.: *Baloo 2* ou *Fredoka*, do Google Fonts).

## 8. Lista de imagens (assets)

Detalhes e prompts de geração no arquivo `PROMPTS_IMAGENS_CHATGPT.md`.

| Arquivo | Tamanho | Transparente | Situação |
|---|---|---|---|
| `cards/bg/front.png` | 1024×1536 | cantos arredondados | pronto |
| `cards/bg/back.png` | 1024×1536 | cantos arredondados | **falta gerar** |
| `cards/art/*.png` (11, opcional, sem texto) | 1024×1536 | não | opcional |
| `board/background.png` | 1536×1536 | não | pronto |
| `pawns/samurai.png`, `kitsune.png`, `oni.png`, `daruma.png` | 512×512 | **sim** | pronto |
| `ui/logo.png` | 1536×1024 | **sim** | pronto |

### 8.1 Identidade visual (tema japonês / sakura)

Paleta tirada das imagens prontas (usar como variáveis CSS):

| Variável | Cor | Uso |
|---|---|---|
| `--papel` | `#FEE6C9` | fundo de painéis, plaquinhas, miolo das cartas |
| `--creme` | `#FEDFA6` | letras do logo, destaques |
| `--rosa` | `#F26584` | botões, seleção de casa |
| `--moldura` | `#F44453` | bordas, cabeçalhos |
| `--vinho` | `#780000` | texto principal e contornos |
| `--dourado` | `#FBC97D` | detalhes, brilho de jogada legal |

Os painéis (login, lobby, HUD) devem seguir esse estilo: papel creme, bordas rosa/vermelhas, cantos bem arredondados, nuvens e sakura de enfeite. Usar `board/background.png` como fundo da página.

### 8.2 Personagens (peões)

Cada jogador usa **4 cópias do mesmo personagem**. A mesma imagem se repete; para diferenciar peões do mesmo jogador, mostrar um número pequeno por código (1 a 4) ou deixar só a posição.

```ts
export const PLAYER_THEMES = {
  samurai: { img: 'pawns/samurai.png', color: '#FF5A6E', side: 0 },
  kitsune: { img: 'pawns/kitsune.png', color: '#FFB35C', side: 1 },
  oni:     { img: 'pawns/oni.png',     color: '#5CF08A', side: 2 },
  daruma:  { img: 'pawns/daruma.png',  color: '#4DE0E8', side: 3 },
};
```

- Padrão: **Samurai × Oni** (maior contraste entre os dois; o Daruma também é vermelho e confundiria com o Samurai).
- `color` é a cor do anel de brilho de cada base; usar essa cor para pintar o Start, a zona segura, o Home e as setas do lado do jogador no SVG do tabuleiro.
- Os peões têm um anel de brilho na base. Se ficar pesado no tabuleiro, esconder o anel com `clip-path` ou gerar versões sem anel.
- Imagens do tabuleiro: o fundo é decoração. As casas, escorregadores e zonas ficam por cima, desenhadas em SVG, com preenchimento **semitransparente** (papel `#FEE6C9` a ~85%) para ler bem sobre as nuvens e flores dos cantos.

## 9. Plano de execução no Claude Code

Peça uma fase por vez. Faça commit ao fim de cada uma e rode os testes.

### Fase 0 — Setup
> Leia o CLAUDE.md. Crie o monorepo com npm workspaces (`engine`, `server`, `client`), TypeScript estrito, ESLint, Prettier e Vitest. Não implemente regras ainda. Configure scripts `dev`, `build` e `test` na raiz.

### Fase 1 — Motor de regras (o mais importante)
> No pacote `engine`, implemente `board.ts` com as constantes da seção 4, `cards.ts` com o baralho de 45 cartas e embaralhamento determinístico (aceitar seed para testes), e `rules.ts` com: `getLegalMoves(state, playerIdx)`, `applyMove(state, move)`, `drawCard(state)`. Cubra TODAS as regras da seção 3. Escreva testes Vitest para cada carta, escorregadores (incluindo bumpar os próprios peões), bump, entrada na zona segura, Home exato, 7 dividido, troca do 11, Sorry!, recuo e passar a vez.

Testes mínimos obrigatórios:
1. Carta 1/2 tira peão do Start para `base+4`; se a casa tem peão próprio, jogada ilegal.
2. Cair na ponta de escorregador adversário desliza e bumpa todos no caminho.
3. Cair no escorregador da própria cor não desliza.
4. Recuar 4 e depois entrar na zona segura.
5. Home só com contagem exata.
6. 7 dividido: combinações válidas e inválidas.
7. 11 sem jogada nenhuma = perde a vez.
8. Sorry! sem peão no Start / sem alvo = perde a vez.
9. Peão em zona segura imune a Sorry!, 11 e bump.
10. Baralho esgotado reembaralha o descarte.
11. Vitória com 4 peões em Home.

### Fase 2 — Servidor, banco e auth
> No pacote `server`, crie Fastify + SQLite (Drizzle) com cadastro/login/logout por cookie, `INVITE_CODE` e `MAX_USERS=2` (seção 6). Rate limit no login. Testes de integração para auth.

### Fase 3 — Salas e tempo real
> Adicione Socket.IO: criar/entrar em sala (máx. 2 usuários), iniciar partida, eventos da seção 5. O servidor usa o `engine`, valida toda jogada, persiste o estado a cada jogada e reenvia o estado ao reconectar. Nunca enviar o baralho ao cliente.

### Fase 4 — Cliente: telas e tabuleiro
> No `client`, crie Login/Cadastro/Lobby/Sala. Desenhe o tabuleiro em SVG a partir das constantes do `engine` (grade 16×16, 60 casas, escorregadores com triângulos, zonas Start/safe/Home de cada cor). Mostre peões em cima, destaque as jogadas legais (`game:legalMoves`) e envie `game:move` ao clicar.

### Fase 5 — Cartas em camadas e animações
> Crie o componente `Card` conforme a seção 7: imagem de arte por baixo (sem texto) e número, cantos e texto de efeito desenhados por código por cima, usando `cardText.ts`. Inclua animação de virar. Baralho e descarte visíveis. Peões (imagens de `pawns/`) deslizam casa a casa; escorregadores e bumps têm animação. Use `THEME` para trocar a pasta de fundos.

### Fase 6 — Polimento
> Log de jogadas legível, indicador de quem joga, som opcional, tela de vitória, responsivo (celular), mensagem quando o outro jogador desconecta.

### Fase 7 — Deploy
> Crie um Dockerfile multi-stage, `docker-compose.yml` com volume para o SQLite, variáveis `.env.example` (`INVITE_CODE`, `SESSION_SECRET`, `MAX_USERS`), HTTPS via proxy reverso, e instruções no README.

## 10. Convenções

- Motor de regras **sem efeitos colaterais** (funções puras, estado imutável).
- Nada de números mágicos de tabuleiro fora de `board.ts`.
- Todo bug de regra vira um teste antes de ser corrigido.
- Textos da interface em português.

## 11. Pontos para confirmar com o tabuleiro/regras oficiais

1. Posição exata dos escorregadores, da entrada da zona segura e da saída do Start (seção 4).
2. Se um recuo (4 ou 10→1) pode ser jogado por peão que acabou de sair do Start (assumido: sim, vai para trás no circuito).
3. Quando o 7 dividido leva um peão exatamente ao Home e o outro bumpa: ordem dos efeitos (assumido: aplicar peão a peão na ordem escolhida).
4. Regra de casa opcional: variante "Sorry! Pioneer" não será implementada.
