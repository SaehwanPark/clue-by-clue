# Minesweeper Rules

## Goal

Reveal every safe tile. Revealing a mine ends the game. You do not have to flag every mine to win.

## Tiles and numbers

- A number shows how many mines are in the up to eight surrounding tiles, including diagonals.
- The board does not wrap at its edges.
- Revealing an empty tile opens the connected empty area and its numbered border. Flags stop this expansion.

## Flags and chords

- A flag marks a tile you believe contains a mine. You can place more flags than the board has mines; the remaining-mine display is only an estimate.
- Click or press Enter/Space on an open number to reveal its closed, unflagged neighbours when the adjacent flag count matches the number. This is called a chord. A wrong flag can make a chord reveal a mine.

## Starting a game

- **Classic:** the tile you reveal first is safe, but it may show a number instead of an empty area.
- **Auto-start:** the board is fixed first and safe tiles are opened automatically. Auto-start reduces the initial guessing; it does not guarantee that the whole game can be solved without guessing.

## Controls

| Action | Control |
|---|---|
| Reveal or chord | Left-click, Enter, or Space |
| Flag or unflag | Right-click or F |
| Move focus | Arrow keys |
| Touch flagging | Turn on Flag mode, then tap a tile |

Clue by Clue also includes optional hints and a first-click guard for tiles already shown to be mines. See the [README](../README.md) for those features.
