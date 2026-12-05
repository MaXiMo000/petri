# Petri

A rock pool where every creature was designed by someone, then left to evolve.

Design a creature, let it go, and follow its family for as long as it lasts. Each birth copies the parent's genes with small mutations, so families drift away from the original design over the generations, and some die out.

## Features

- **Live pool**: dozens of creatures swim, feed and breed in real time over shader-drawn water with moving caustics.
- **Designer**: pick color, length, width, spots, frills, tail, fins, eyes, speed and sight, and watch a live preview swim as you change them.
- **Families**: every creature has a Latin-style name, a generation number and a family history. Tap one to follow it with the camera.
- **Works everywhere**: phones (upright and on their side), tablets and desktops, with keyboard support, screen-reader labels and reduced-motion support.

## Status

The pool currently runs in each visitor's browser. A shared server, so everyone sees the same pool, comes next.

## Run locally

There is no build step and there are no dependencies. Serve the `web` folder with any static file server, for example:

```bash
python3 -m http.server 5195 --directory web
```

Then open http://localhost:5195. The page uses ES modules, so opening `index.html` straight from disk will not work.

## Tests

The simulation has self-checks that run on Node 20 or newer:

```bash
node --test tests/
```

## Project layout

```
web/
  index.html            Page markup: side panel, pool, creature card, designer dialog
  styles/
    app.css             Tokens, base styles, buttons and the page layout
    card.css            Creature card (side panel on wide screens, bottom sheet on phones)
    designer.css        Designer dialog
  src/
    main.js             Wires the modules together and runs the frame loop
    util.js             Small math helpers and shared media queries
    sim/
      genome.js         Genes, their limits, mutation and plain-language descriptions
      names.js          Designer handles and Latin-style creature names
      world.js          The pool simulation: movement, food, births, deaths, events
    render/
      body.js           Body outline and parts (fins, tails, frills, spots, eyes)
      creature.js       Color palette, creatures, shadows and food
      water.js          WebGL water shader
      scene.js          Camera, follow mode, hit testing and ripples
    ui/
      card.js           Creature card and the selected-creature state
      designer.js       Designer dialog and its live preview
      hud.js            Population stats and the event chip
tests/
  sim.test.mjs          Simulation self-checks
```

## License

[MIT](LICENSE)
