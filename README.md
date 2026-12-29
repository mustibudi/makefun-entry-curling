# Button Weight

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/mustibudi/makefun-entry-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/mustibudi/makefun-entry-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)


A little curling game that runs in the browser, no build step and
nothing to load from the network. Open `game/index.html` and throw, or
serve the folder if your browser is picky about local files:

```
python3 -m http.server 8000
```

then visit `http://localhost:8000`.

## How it plays

Four ends, four stones each, you throw red and the computer throws
gold. Drag from your stone to set the line and the weight — the
dotted preview shows the curl, and the ring at the end turns red
when the stone would come off (short of the far hog line, or clean
through the house). Let go to throw.

Pick curl up / straight / curl down before throwing (keys Q, W, E
work too). While your stone slides, hold Space, press on the ice,
or hold the sweep button: sweeping carries it further and holds it
straighter, so a light throw can still be saved.

Scoring is the real thing: only the team with the stone closest to
the button scores, one point for every stone of theirs sitting
closer than your opponent's best. Winner of an end keeps the hammer
(throws last) next end; a blank end changes nothing.

The computer draws to the button, freezes onto your shot stone now
and then, and calls the takeout when you are sitting shot. It sweeps
its own light ones too.

## Files

- `game/index.html` / `game/style.css` — page, scoreboard, controls
- `game/game.js` — input, opponent, drawing
- `game/logic.js` — sheet geometry, friction, curl, collisions, scoring;
  kept apart from the drawing so it can be checked headlessly:

```
node -e "const c=require('./game/logic.js'); console.log(c.scoreEnd([]))"
```
