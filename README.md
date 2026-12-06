# Petri

A rock pool where every creature was designed by someone, then left to evolve.

Design a creature, let it go, and follow its family for as long as it lasts. Each birth copies the parent's genes with small mutations, so families drift away from the original design over the generations, and some die out.

## Features

- **Live pool**: dozens of creatures swim, feed and breed in real time over shader-drawn water with moving caustics.
- **Three body types**: fish, rays with rippling wings, and jellies that pulse through the water trailing tentacles.
- **Designer**: pick a body type, color, length, width, spots, frills, tail, fins or tentacles, eyes, speed and sight, and watch a live preview swim as you change them.
- **Rare traits**: some creatures are born with something nobody can design, from uncommon feelers, tiger bands and glowing spots to rare iridescent and glass bodies and two mythic skins, gilded and starlit, about 1 in 9,000 births. Traits run in families, so a lucky birth can start a line of them.
- **Daily treats**: every day you get three plankton blooms, two golden krill and one moon pearl to drop anywhere in the pool. Krill makes whoever eats it ready to breed. A moon pearl makes the next young of whoever swallows it far more likely to carry rare traits.
- **Field guide**: every rare trait, grouped by rarity, with its odds. A trait is added the first time you open the card of a creature that has it.
- **Your families**: the families you started are listed in the side panel with their size and generation. Pick one to find its youngest member.
- **Your pool keeps going**: the pool is saved in your browser. When you come back, it catches up on the time you were away and tells you how your family did.
- **Families**: every creature has a Latin-style name, a generation number and a family history. Tap one to follow it with the camera.
- **Works everywhere**: phones (upright and on their side), tablets and desktops, with keyboard support, screen-reader labels and reduced-motion support.

## Status

The pool runs and is saved in each visitor's browser. A shared server, so everyone sees the same pool, comes next.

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
  index.html            Page markup: side panel, pool, creature card, designer, treats and field guide
  styles/
    app.css             Tokens, base styles, buttons, rarity badges and the page layout
    card.css            Creature card (side panel on wide screens, bottom sheet on phones)
    dialog.css          Shared dialog and sheet styles
    designer.css        Designer dialog
    treats.css          Today's treats
    guide.css           Field guide
  src/
    main.js             Wires the modules together, saves the pool and runs the frame loop
    util.js             Small math and text helpers and shared media queries
    storage.js          Reading and writing saved data in the browser
    sim/
      genome.js         Genes, body types, their limits, mutation and plain-language descriptions
      traits.js         Rare traits, rarity tiers and how traits are inherited
      names.js          Designer handles and Latin-style creature names
      world.js          The pool simulation: movement, food, treats, births, deaths, events, saving
    render/
      body.js           Body outlines and parts for each body type (fins, tentacles, spots, eyes)
      creature.js       Color palette, rare skins, creatures, shadows and food
      water.js          WebGL water shader
      scene.js          Camera, follow mode, hit testing and ripples
    ui/
      dom.js            Element helpers
      sheet.js          Closing behavior shared by the small dialogs
      card.js           Creature card and the selected-creature state
      designer.js       Designer dialog and its live preview
      treats.js         Today's treats and the daily allowance
      guide.js          Field guide and the traits you have spotted
      families.js       Your families in the side panel
      hud.js            Population stats and the event chip
tests/
  sim.test.mjs          Simulation self-checks
```

## License

[MIT](LICENSE)
