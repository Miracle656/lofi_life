# Yeti Life: notes for Claude

Yeti Life is an entry for CLAY Hackathon III (Lofi the Yeti x Sui, "mini-game featuring
Lofi" track): a desktop-first 3D life sim on Sui testnet. `README.md` says what is built,
how it works and what has not been tested. Read it first.

## Layout

- `move/yeti_life/`: the Move package (`sources/`, `tests/`). `Published.toml` records the
  published package and its upgrade capability.
- `web/`: the game. React 19, Vite, TypeScript, three.js through React Three Fiber,
  `@mysten/sui` 2.x. `src/world/` is the 3D town, `src/ui/` the screens and phone,
  `src/game/` rules and tables, `src/chain/` everything that talks to Sui, `server/` the gas
  sponsor, memory and the live relay, `scripts/` the checks.

## Running it

```sh
cd web
pnpm install
cp .env.example .env.local   # then fill it in; see below
pnpm dev                     # http://localhost:5173
pnpm typecheck               # run after every change
```

`web/.env.local` is git-ignored and holds the keys: `SPONSOR_SECRET_KEY` (pays players'
gas) and the three `MEMWAL_*` values (the game's Walrus Memory account). On a new machine
copy the file over from the old one. `pnpm memory-setup` makes a *new* memory account, so
only run it if the old keys are gone.

Checks, all from `web/`: `pnpm smoke` (plays the game end to end on testnet), `pnpm costs`,
`pnpm defi-check`, `pnpm race-check`, `pnpm live-check`, `pnpm kombat-check`,
`pnpm memory-check DIGEST`. Move tests: `sui move test` in `move/yeti_life`.

## Rules that are not visible in the code

- **Secrets.** Never print or commit anything from `web/.env.local`. Never read the Sui CLI
  keystore. Scripts may use the keys; they must not echo them.
- **Testnet only.** SNOW is a game counter that cannot be bought or sold. No mini-game
  stakes real tokens on chance. Exchange features use test tokens.
- **Original work.** The yeti is generated in code (`web/src/world/yetiParts.ts`,
  `web/src/game/face.ts`). Do not copy Lofi's artwork files into the repo, and do not copy
  another game's content.
- **Do not commit or push unless asked.**
- `reports/` and `research_notes/` are git-ignored on purpose. Keep them out of the repo.
- **Sui tooling changed a lot in 2026.** Read `web/node_modules/@mysten/sui/docs/` and the
  framework source before writing Sui code from memory.
- **Upgrading the package** costs about 0.21 test SUI from the deployer address. After an
  upgrade, update `web/src/config.ts`: calls go to the new package address, while types and
  events keep the address of the version that first defined them.
- **Changing `web/vite.config.mts`, `.env*`, or `web/server/live.ts` / `socket.ts`** makes
  the dev server restart in place and reloads any open game tab.

## How to work here

- Plain words in the game's text. Name a button by what it does.
- Agree the form of a big new feature before building its UI.
- Anything visual needs feel from the first version. Look at it in the browser, in every
  state and from the camera behind the yeti, before calling it done. `/?studio` shows the
  yeti model and poses alone; `?room=N` shows a den interior; `?showcase` shows every den.
- To test as a player without touching a real wallet, use `http://127.0.0.1:5173` (a
  separate origin from `localhost`, with the development wallet).
- Voice chat is planned for later. Do not build it until asked.
