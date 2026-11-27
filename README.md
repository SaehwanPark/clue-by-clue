# Clue by Clue

[![CI](https://github.com/SaehwanPark/clue-by-clue/actions/workflows/ci.yml/badge.svg)](https://github.com/SaehwanPark/clue-by-clue/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/SaehwanPark/clue-by-clue)](https://github.com/SaehwanPark/clue-by-clue/releases/latest)
[![MIT License](https://img.shields.io/github/license/SaehwanPark/clue-by-clue)](LICENSE)
[![Offline HTML](https://img.shields.io/badge/runtime-offline%20HTML-2ea44f)](#start-playing)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](package.json)

[한국어 README](README.ko.md)

Offline Minesweeper with a deterministic auto-start, public-clue hints, an obvious-mine click guard, and local high scores. The game is one HTML file and runs without a server or internet connection.

![Clue by Clue gameplay](docs/screenshots/gameplay.png)

## Start playing

1. Download `minesweeper.html` from the [latest release](https://github.com/SaehwanPark/clue-by-clue/releases/latest).
2. Open the file in a modern browser. No installation or account is required.

The interface starts in English. Choose 한국어 in the language menu to switch languages. Language and game preferences are stored in the browser when local file storage is available.

## What makes it different

- **Auto-start:** opens safe tiles until the public clues offer useful information. It does not promise a guess-free game.
- **Two kinds of hints:** deductions use public clues; rescue hints are offered only after a complete analysis finds no safe deduction.
- **Misclick guard:** the first click on a tile that a revealed clue proves to be a mine is stopped. Click it again to open it anyway.
- **Local records:** time, 3BV, efficiency, and hint use stay in this browser. There is no online leaderboard.

<details>
<summary>See the obvious-mine guard</summary>

![The obvious-mine guard highlights a tile and its supporting clue](docs/screenshots/mine-guard.png)
</details>

## Controls

| Action | Control |
|---|---|
| Reveal or chord | Left-click, Enter, or Space |
| Flag or unflag | Right-click or F |
| Move focus | Arrow keys |
| Touch flagging | Turn on Flag mode, then tap a tile |
| Pause | Pause button; the board is covered until you resume |

See [Minesweeper rules](docs/rules.md) or [지뢰찾기 규칙](docs/rules.ko.md) for the basic rules and controls.

## For contributors

```sh
npm ci
npm run typecheck && npm test
npm run build
npm run test:browser
```

The build writes `dist/minesweeper.html`. See [verification notes](docs/VERIFICATION.md) and the [implementation specification](docs/minesweeper-implementation-spec.md).
