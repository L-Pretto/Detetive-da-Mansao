# 🕵️ Detetive da Mansão — Multiplayer pelo link

Jogo de tabuleiro estilo CLUE pra jogar com amigos, cada um do seu aparelho:
cria a sala, manda o código (ou o link) e todo mundo entra. Bots completam a
mesa se faltar gente.

## O que tem no jogo

- **4 tabuleiros**, cada um com seus 9 cômodos: Mansão Clássica, Mansão
  Vitoriana Noturna, Hotel Art Déco e Casarão Colonial
- **Dois conjuntos** de personagens e armas (clássicos e alternativos:
  Capitã Marina, Machado, Frasco de Veneno...)
- **1 ou 2 dados** (1 é o recomendado), passagens secretas, palpite com
  refutação privada, acusação final, folha de detetive que marca sozinha
- **Multiplayer de verdade**: sala com código de 6 letras, cartas e folha
  privadas de cada jogador (o servidor nunca mostra sua mão pros outros),
  turno passando entre os jogadores, bots em 3 dificuldades
- **Modo Casos**: 5 casos contra os bots
- **Passe de batalha** gratuito de 20 níveis com tema do mês, XP jogando,
  **conquistas** e **skins de dados** pra equipar (progresso salvo no aparelho)

## Como rodar no seu computador (pra testar)

Precisa do [Node.js](https://nodejs.org) instalado (versão 18 ou mais nova).

```bash
cd detetive-multiplayer
npm start
```

Abre http://localhost:3000 no navegador. Pra testar o multiplayer sozinho,
abre outra aba (ou aba anônima), entra com o código da sala e joga dos dois lados.

Teste automático (dois jogadores simulados + bot):

```bash
npm test
```

## Como publicar de graça (link pra mandar pros amigos)

O jogo inteiro (página + servidor de partidas) sobe num serviço só, então é
**uma conta só de hospedagem**. O caminho mais simples é o **Render**, que tem
plano gratuito sem cartão. Você também vai precisar de uma conta gratuita no
**GitHub** (é onde o código fica guardado; o Render lê de lá).

### Passo 1 — Conta no GitHub e subir o código

1. Cria conta em https://github.com (grátis, só e-mail e senha).
2. Clica em **New repository**, nome: `detetive-da-mansao`, deixa **Public**
   e clica em **Create repository**.
3. Na página do repositório novo, clica em **uploading an existing file**.
4. Arrasta **todos os arquivos e pastas** desta pasta `detetive-multiplayer`
   (server.js, package.json, render.yaml, README.md, pastas `public` e `test`)
   pra área de upload e clica em **Commit changes**.

### Passo 2 — Conta no Render e publicar

1. Cria conta em https://render.com clicando em **Get Started** e entrando
   **com a conta do GitHub** (botão "GitHub") — assim ele já enxerga seu código.
2. No painel, clica em **New +** → **Web Service**.
3. Escolhe o repositório `detetive-da-mansao` e clica em **Connect**.
4. Confere: **Build Command** `npm install`, **Start Command** `npm start`,
   **Instance Type** marcado como **Free**. (O arquivo `render.yaml` já traz
   isso pronto.)
5. Clica em **Create Web Service** e espera uns 2–3 minutos.
6. Pronto! O Render te dá um link tipo
   `https://detetive-da-mansao.onrender.com` — **esse é o link do jogo**.
   Manda pros amigos, cria a sala e passa o código.

### Coisas boas de saber do plano gratuito

- Se ninguém abrir o jogo por ~15 minutos, o servidor **dorme**. O primeiro
  acesso depois disso demora uns 30–60 segundos pra acordar — é normal,
  é só esperar a página carregar.
- As salas vivem na memória: se o servidor dormir ou reiniciar no meio de uma
  partida, a sala some e é só criar outra. (Progresso, skins e passe ficam
  salvos no aparelho de cada jogador, não se perdem.)
- Alternativa gratuita parecida: https://www.koyeb.com (mesma ideia:
  conecta o GitHub, comando de start `npm start`).

### Como atualizar o jogo depois

1. Pede a mudança pro Steve aqui no chat — ele edita os arquivos.
2. No GitHub, abre o repositório → **Add file** → **Upload files** e sobe os
   arquivos alterados (ele substitui os antigos) → **Commit changes**.
3. O Render percebe a mudança e republica sozinho em poucos minutos,
   **no mesmo link**. Quem abrir já pega a versão nova.

## Estrutura do projeto

```
detetive-multiplayer/
├── server.js          ← servidor de partidas (salas, regras, bots)
├── package.json
├── render.yaml        ← configuração pronta pro Render
├── public/
│   ├── index.html     ← página do jogo
│   ├── style.css
│   └── app.js         ← cliente (tabuleiro, passe, conquistas, skins)
└── test/
    └── simulate.js    ← teste automático com 2 jogadores + bot
```

Sem dependências externas: só Node puro. O servidor guarda o estado da partida
e manda pra cada jogador apenas o que ele pode ver — suas cartas nunca vazam
pros outros.
