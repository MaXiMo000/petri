# Petri

A shared rock pool online where the creatures people design are left to evolve.

**Live at [petri-kz0k.onrender.com](https://petri-kz0k.onrender.com)**

![The live pool on a desktop: inked fish, squid, eels and jellies swim round a rock while the camera follows a banded squid, whose card shows its traits and how its family has changed over 12 generations](docs/pool.jpg)

Design a creature, let it go, and follow its family for as long as it lasts. Each birth copies the parent's genes with small mutations, so families drift away from the original design over the generations, and some die out.

## Features

- **One shared pool**: the pool runs on the server around the clock, and everyone who opens the page watches the same creatures live. Releases, births, deaths and treat drops show up for everyone within a quarter of a second.
- **Five body types**: fish, rays with rippling wings, jellies that pulse along trailing tentacles, eels that ripple their whole length, and squid that jet mantle-first with their arms trailing behind.
- **Room to swim**: every creature keeps a little water around it. It turns away from a body just ahead, slows if one is in its way and eases off any it bumps, so crowds gather round food and schools swim together without passing through each other.
- **Habits**: a creature roams the pool, swims in a school with its family (saving energy in their wake), or lurks in place and burns little while it waits for food to drift by.
- **Hunters**: a designed or wild creature can hunt as well as graze. It catches creatures much smaller than itself, only from families big enough to spare one, and burns more energy the more hunters share the pool. Prey flee when they see a hunter coming.
- **Hybrids**: now and then two creatures of the same body type from different families have a hybrid young. It blends its parents' genes, takes half of each genus name, and counts for both designers. Like mules, hybrids do not cross again; they only breed within their own family.
- **Day and night**: a full day and night in the pool takes two minutes. In the dark everyone sees less, except creatures that glow.
- **Weather**: between calm spells a storm sweeps the pool with a current and stirs up food, a plankton bloom turns the water green and feeds everyone, or a red tide makes everyone burn energy faster.
- **Rocks and kelp**: every pool has its own rocks that creatures swim around and kelp beds where they hide from hunters. Lurkers rest more cheaply in the kelp.
- **Designer**: pick a body type, color, length, width, spots, frills, tail, fins or tentacles, eyes, speed, sight, habit and diet, and watch a live preview swim as you change them.
- **Families that can take hold**: kin compete for the same food, so big families burn more energy, and small families breed sooner and still breed when the pool is crowded. A new design arrives well fed beside a patch of plankton and gets a fair start.
- **Room for everyone**: the pool makes room for the families in it. Past the first few, every living family adds room and food for six more creatures, up to a ceiling that keeps the page smooth on phones. A brim-full pool still takes every new design: the oldest member of its biggest family drifts out on the tide to make way.
- **Zoom and pan**: scroll or pinch to zoom into the pool, drag to look around, or press + and -.
- **Rare traits**: some creatures are born with something nobody can design, from uncommon feelers, tiger bands and glowing spots to rare iridescent and glass bodies and two mythic skins, gilded and starlit, about 1 in 9,000 births. Traits run in families, so a lucky birth can start a line of them.
- **Daily treats**: every visitor gets three plankton blooms, two golden krill and one moon pearl a day to drop anywhere in the pool. Krill makes whoever eats it ready to breed. A moon pearl makes the next young of whoever swallows it far more likely to carry rare traits.
- **Family stories**: a designed family's card keeps its story: how it began, generation milestones, first rare young, catches, peak size and how it ended.
- **Then and now**: a creature's card shows the first member of its family beside it, and what has changed since.
- **Design one like it**: start a design from any creature in the pool. The designer also shows how many of each body type are swimming right now.
- **Pictures**: save any creature as a portrait picture with its name, generation and designer, ready to post.
- **Designer pages**: every designer has a public page with their families, total births, longest line, badges (such as 50 generations, a rare trait bred or a hybrid) and the rare traits their families bred. A name belongs to the browser that used it first, and its designer key moves it to another phone or computer.
- **Share links**: any family or designer page can be shared. On phones it opens the share sheet; elsewhere the link is copied. Opening `/#f12` follows family 12 and `/#@mira` opens a designer's page.
- **Pool records**: the biggest families right now, the longest lines ever, the top designers and the latest rare births.
- **Weekly challenge**: a new contest every Monday, such as the longest line of eels or the biggest family of jellies. Families released that week enter automatically, and the winner earns a badge.
- **Rise and fall**: a chart of how many of each family were alive over the last few hundred pool days. Point at a band, or use the arrow keys, to pick out a family.
- **Field guide**: every rare trait, grouped by rarity, with its odds and who first bred it in the pool. A trait is added to your guide the first time you open the card of a creature that has it.
- **Your families**: the families you started are listed in the side panel. A family that died out can be brought back once, from the genes of its last member.
- **While you were away**: when you come back, a digest tells what each of your families did since you last looked: how many young were born and the dated moments of its story since then, such as rare young, hybrids, milestones, catches and dying out. Watch one from there, or bring one back.
- **Wild families**: when the pool runs low, wild families drift in on the tide, so it never empties. The tide also brings back any body type, or hunters, that died out, so the pool stays varied.
- **Sound**: gentle water and bubbles made in the browser, rougher in a storm and hushed at night. Off until you turn it on.
- **Works everywhere**: phones (upright and on their side), tablets and desktops, with keyboard support, screen-reader labels and reduced-motion support.

## Run locally

You need Node 22 or newer. There is no build step and there are no dependencies: the server reads the page into memory at startup and gives every file a content-hashed URL, with an import map that points each module at its own, so browsers keep scripts and styles for a year and fetch only what changed.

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

The whole pool lives in one server process, so run **exactly one instance** with a **persistent disk** mounted at `DATA_DIR`. The server saves in the background every 30 seconds and when it is stopped; each file is written in full to a temporary file and then swapped in, so a crash never leaves half a save. After a restart it answers straight away and replays up to an hour of the time it was down in the background, a slice at a time; visitors see how far along it is and the pool appears when it is done.

**Render**: the repository includes a Blueprint (`render.yaml`). In Render choose New, then Blueprint, and pick this repository. It sets up a Docker web service on the Starter plan with a 1 GB disk at `/data`. Free plans have no persistent disk and go to sleep, so the pool would reset.

**Anywhere with Docker**:

```bash
docker build -t petri .
docker run -d -p 8080:8080 -v petri-data:/data -e TRUST_PROXY=1 -e NODE_ENV=production petri
```

On your own address, change the `og:image` link in `web/index.html` to match, so shared links show the picture. `npm run preview` redraws that picture (`web/preview.jpg`) and the one at the top of this README from the real page in headless Chrome.

Put it behind HTTPS (most hosts do this for you). `GET /health` answers `200` while the server is up, with `"live": false` while it is still replaying.

## Tests

```bash
npm test
```

The tests cover the simulation (personal space, room for more families, hunting, kelp shelter, rocks, hybrids, lasting variety, saving), the wire format and the server: the page and its headers, the live stream, releases, names, treats, records, family stories, badges, the weekly challenge, bringing families back, limits per network, restarts that replay downtime in the background, and saves. The drawing code is checked for making no gradients or color strings once the first frame is done.

```bash
npm run test:browser
```

A smoke test of the real page in headless Chrome: it joins the pool, checks that the water and creatures are drawn, releases a design and follows it, and fails on any console error or blocked request. It uses the Chrome or Chromium already installed (set `CHROME_PATH` if it is somewhere unusual) and downloads nothing.

GitHub Actions runs both on every push and pull request, builds the Docker image, starts it and checks its security headers.

## Project layout

```
server/
  main.js               Reads settings and starts the server; saves on shutdown
  app.js                Runs the shared pool, saves it, sets security headers and routes requests
  stream.js             The live stream: the whole pool on connect, then small updates
  api.js                Releases, treats, records, designer pages and family lookups
  records.js            Public history: designed families and their stories, firsts and rare births
  history.js            How many of each family were alive, sampled for the chart
  visitors.js           Designer names, daily treats and release limits
  limiter.js            Requests per network per minute
  address.js            Visitor addresses, and the network each one counts against
  blocklist.js          Names that are not allowed
  static.js             Serves the page from memory: gzip, hashed URLs, the import map and module preloads
  store.js              Loading JSON files, and saving them whole in the background, one save at a time
web/
  index.html            Page markup: side panel, pool, card, designer, treats, guide, records, designer page, designer key
  favicon.svg           Tab icon
  preview.jpg           Picture shown when a link to the site is shared
  fonts/                Bricolage Grotesque (latin letters), served from here, and its licence (SIL OFL 1.1)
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
    sound.js            Ambient water sound and bubbles (Web Audio), off by default
    sim/                The simulation, shared by the server and the page
      genome.js         Genes, body types and their shapes, limits, mutation and plain-language descriptions
      traits.js         Rare traits, rarity tiers and how traits are inherited
      treats.js         Daily treats: allowance, the food they drop and their names
      names.js          Designer handles, Latin-style creature names and hybrid names
      weather.js        Weather spells and how each changes food and energy
      scenery.js        Rocks and kelp beds: placing, checking and colliding with them
      challenges.js     The weekly challenges, their weeks and standings
      badges.js         Designer badges and what earns each one
      world.js          The pool simulation: movement, personal space, hunting, food, births, hybrids, night, weather, saving
      wire.js           The live stream's message format, for both ends
    live/
      connection.js     The live stream and API calls, with reconnecting
      mirror.js         The page's copy of the pool, eased smoothly between updates
      mine.js           The families this browser released, and what is new since it last saw them
    render/
      body.js           Body outlines and parts for each body type (fins, tentacles, spots, eyes)
      creature.js       Color palette, rare skins, creatures, shadows, food and night lighting
      portrait.js       A creature posed for a portrait, shared by the card and saved pictures
      scenery.js        Rocks and swaying kelp
      water.js          WebGL water shader, with night and weather tints
      scene.js          Camera, follow mode, zoom and pan, hit testing and ripples
    ui/
      dom.js            Element helpers
      sheet.js          Closing behavior shared by the small dialogs
      share.js          Sharing links and copying text
      family-row.js     A family as a row, shared by the panel, records and designer pages
      card.js           Creature card, family story and the selected-creature state
      photo.js          Saving a creature as a picture
      designer.js       Designer dialog and its live preview
      treats.js         Today's treats
      guide.js          Field guide and the traits you have spotted
      records.js        Pool records
      challenge.js      The weekly challenge, in the panel and the records
      history-chart.js  The rise and fall chart
      profile.js        Designer pages
      key.js            The designer key: use your names on another device
      families.js       Your families in the side panel
      away.js           While you were away: what your families did since you last looked
      hud.js            Population stats and the event chip
      pool-gestures.js  Zoom and pan input on the pool (wheel, drag, pinch, keys)
scripts/
  preview.mjs           Redraws the link preview and README pictures from the real page
docs/
  pool.jpg              The picture at the top of this README
tests/
  sim.test.mjs          Simulation and wire format checks
  server.test.mjs       Server checks against a running server
  render.test.mjs       Drawing checks: after the first frame, none makes gradients or color strings
  page.test.mjs         Page logic: your families and what is new since you last looked
  browser.mjs           Smoke test of the page in headless Chrome
  chrome.mjs            Starts headless Chrome and drives it over the DevTools protocol
.github/                CI workflow and Dependabot settings
Dockerfile              Production image, base image pinned by digest
render.yaml             Render Blueprint
```

## License

[MIT](LICENSE)
