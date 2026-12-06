# Petri

A shared rock pool online where the creatures people design are left to evolve.

Design a creature, let it go, and follow its family for as long as it lasts. Each birth copies the parent's genes with small mutations, so families drift away from the original design over the generations, and some die out.

## Features

- **One shared pool**: the pool runs on the server around the clock, and everyone who opens the page watches the same creatures live. Releases, births, deaths and treat drops show up for everyone within a quarter of a second.
- **Five body types**: fish, rays with rippling wings, jellies that pulse along trailing tentacles, eels that ripple their whole length, and squid that jet mantle-first with their arms trailing behind.
- **Habits**: a creature roams the pool, swims in a school with its family (saving energy in their wake), or lurks in place and burns little while it waits for food to drift by.
- **Designer**: pick a body type, color, length, width, spots, frills, tail, fins or tentacles, eyes, speed, sight and habit, and watch a live preview swim as you change them.
- **Families that can take hold**: kin compete for the same food, so big families burn more energy, and small families breed sooner and still breed when the pool is crowded. A new design arrives well fed beside a patch of plankton and gets a fair start.
- **Zoom and pan**: scroll or pinch to zoom into the pool, drag to look around, or press + and -.
- **Rare traits**: some creatures are born with something nobody can design, from uncommon feelers, tiger bands and glowing spots to rare iridescent and glass bodies and two mythic skins, gilded and starlit, about 1 in 9,000 births. Traits run in families, so a lucky birth can start a line of them.
- **Daily treats**: every visitor gets three plankton blooms, two golden krill and one moon pearl a day to drop anywhere in the pool. Krill makes whoever eats it ready to breed. A moon pearl makes the next young of whoever swallows it far more likely to carry rare traits.
- **Designer pages**: every designer has a public page with their families, total births, longest line and the rare traits their families bred. A name belongs to the browser that used it first, and its designer key moves it to another phone or computer.
- **Share links**: any family or designer page can be shared. On phones it opens the share sheet; elsewhere the link is copied. Opening `/#f12` follows family 12 and `/#@mira` opens a designer's page.
- **Pool records**: the biggest families right now, the longest lines ever, the top designers and the latest rare births.
- **Field guide**: every rare trait, grouped by rarity, with its odds and who first bred it in the pool. A trait is added to your guide the first time you open the card of a creature that has it.
- **Your families**: the families you started are listed in the side panel. When you come back, it tells you how they did while you were away.
- **Wild families**: when the pool runs low, wild families drift in on the tide, so it never empties.
- **Works everywhere**: phones (upright and on their side), tablets and desktops, with keyboard support, screen-reader labels and reduced-motion support.

## Run locally

You need Node 22 or newer. There is no build step and there are no dependencies.

```bash
npm start
```

Then open http://localhost:8080. The pool is saved in the `data` folder, so it carries on where it left off after a restart.

## Configuration

Settings come from environment variables. See `.env.example`.

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8080` | Port to listen on |
| `HOST` | `0.0.0.0` | Address to listen on |
| `DATA_DIR` | `data` | Folder for the saved pool, records and visitor limits. It must survive restarts. |
| `TRUST_PROXY` | unset | Set to `1` behind a reverse proxy. Visitor addresses then come from `CF-Connecting-IP` when Cloudflare is in front (as on Render), otherwise from the last `X-Forwarded-For` entry. |
| `NODE_ENV` | unset | `production` turns on Strict-Transport-Security. Use it only behind HTTPS. |

## Deploy

The whole pool lives in one server process, so run **exactly one instance** with a **persistent disk** mounted at `DATA_DIR`. The server saves every 30 seconds and when it is stopped, and after a restart it replays up to an hour of the time it was down.

**Render**: the repository includes a Blueprint (`render.yaml`). In Render choose New, then Blueprint, and pick this repository. It sets up a Docker web service on the Starter plan with a 1 GB disk at `/data`. Free plans have no persistent disk and go to sleep, so the pool would reset.

**Anywhere with Docker**:

```bash
docker build -t petri .
docker run -d -p 8080:8080 -v petri-data:/data -e TRUST_PROXY=1 -e NODE_ENV=production petri
```

Put it behind HTTPS (most hosts do this for you). `GET /health` answers `200` while the server is up.

## Tests

```bash
npm test
```

The tests cover the simulation, the wire format and the server: the page and its headers, the live stream, releases, names, treats, records and restarts.

## Project layout

```
server/
  main.js               Reads settings and starts the server; saves on shutdown
  app.js                Runs the shared pool, saves it, sets security headers and routes requests
  stream.js             The live stream: the whole pool on connect, then small updates
  api.js                Releases, treats, records, designer pages and family lookups
  records.js            Public history: designed families, firsts and rare births
  visitors.js           Designer names, daily treats and release limits
  limiter.js            Requests per address per minute
  blocklist.js          Names that are not allowed
  static.js             Serves the page from memory with gzip and ETags
  store.js              Saving and loading JSON files safely
web/
  index.html            Page markup: side panel, pool, card, designer, treats, guide, records, designer page, designer key
  favicon.svg           Tab icon
  styles/
    app.css             Tokens, base styles, buttons, rarity badges and the page layout
    card.css            Creature card (side panel on wide screens, bottom sheet on phones)
    dialog.css          Shared dialog and sheet styles
    designer.css        Designer dialog
    treats.css          Today's treats
    guide.css           Field guide
    records.css         Pool records, designer pages and the designer key
  src/
    main.js             Wires the page together and runs the frame loop
    util.js             Small math and text helpers, shared with the server
    media.js            Media queries and the page clock (browser only)
    storage.js          Reading and writing saved data in the browser
    sim/                The simulation, shared by the server and the page
      genome.js         Genes, body types, their limits, mutation and plain-language descriptions
      traits.js         Rare traits, rarity tiers and how traits are inherited
      treats.js         Daily treats: allowance, the food they drop and their names
      names.js          Designer handles and Latin-style creature names
      world.js          The pool simulation: movement, food, births, deaths, events, saving
      wire.js           The live stream's message format, for both ends
    live/
      connection.js     The live stream and API calls, with reconnecting
      mirror.js         The page's copy of the pool, eased smoothly between updates
      mine.js           The families this browser released
    render/
      body.js           Body outlines and parts for each body type (fins, tentacles, spots, eyes)
      creature.js       Color palette, rare skins, creatures, shadows and food
      water.js          WebGL water shader
      scene.js          Camera, follow mode, zoom and pan, hit testing and ripples
    ui/
      dom.js            Element helpers
      sheet.js          Closing behavior shared by the small dialogs
      share.js          Sharing links and copying text
      family-row.js     A family as a row, shared by the panel, records and designer pages
      card.js           Creature card and the selected-creature state
      designer.js       Designer dialog and its live preview
      treats.js         Today's treats
      guide.js          Field guide and the traits you have spotted
      records.js        Pool records
      profile.js        Designer pages
      key.js            The designer key: use your names on another device
      families.js       Your families in the side panel
      hud.js            Population stats and the event chip
      pool-gestures.js  Zoom and pan input on the pool (wheel, drag, pinch, keys)
tests/
  sim.test.mjs          Simulation and wire format checks
  server.test.mjs       Server checks against a running server
Dockerfile              Production image
render.yaml             Render Blueprint
```

## License

[MIT](LICENSE)
