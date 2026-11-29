/* The Gardener in the demo. Seeds aren't played for their effect: played from the hand they're planted in the leftmost
   free pot of his Garden (5 pots; the card sits in the exhaust pile while it grows). At the end of his turn every plant
   grows 1 (+1 beside Stinkhorn); each growth raises its numbers, and after 3 growths it has bloomed (extra effect).
   At the start of each turn with plants he gets a free Harvest token (it vanishes at the end of the turn): pick a pot
   and that plant comes to his hand ripe, costing its harvest cost, to be played at its grown numbers; then it's a plain
   seed again in the discard pile. Feed N exhausts N cards from his hand (his pick) and every plant grows once per card.
   His starter relic, Watering Can, makes a random plant grow 1 at the start of his turn.
   (Rules: the mod's Garden/Garden.cs, Garden/SeedCard.cs, Cards/Seeds.cs, Cards/GardenCards.cs, Relics/GardenRelics.cs.)

   Simplified: only the rules the demo's cards use are here (no Overgrown/wild seeds, no plant eaters, so Blackthorn's
   "Neighbours: can't be eaten" never comes up; no Belladonna poison). The game's card-picking grids are replaced by
   clicking the pots (harvest, There, There) or the cards in hand (Feed). If he ends the turn halfway through a Feed,
   the rest is fed from the left of his hand. A pot can also be clicked to spend the Harvest in his hand directly.
   cards.json doesn't carry harvest costs or growth rules, so those are copied from Seeds.cs below; everything else
   reads c.vars.

   (The engine has no hook for clicks on the module's own status HTML, so a capturing click listener on the document
   handles the pots and Feed picks, then asks the engine to redraw by clicking a hidden data-act="cancel" button.) */
(function () {
  const PLOTS = 5;            // Garden.BaseCapacity
  const BLOOM = 3;            // SeedCard.BloomAge
  const CAN_GROW = 1;         // Watering Can's Grow

  // Seeds.cs: harvest cost, target when ripe, growth rules [var, +amount, every N growths, from growth S],
  // extra growth for its neighbours, and what it does ripe.
  const SEEDS = {
    blackthorn: { harvest: 0, target: "enemy", grows: [["Damage", 3]],
      ripe(g, c, t) {
        if (c.bloomed) for (const e of g.alive()) g.attack(e, c.vars.Damage);
        else g.attack(t, c.vars.Damage);
      } },
    yew_hedge: { harvest: 0, target: "none", grows: [["Block", 3]],
      ripe: (g, c) => g.block(c.vars.Block) },
    hemlock: { harvest: 1, target: "enemy", grows: [["Damage", 4]],
      ripe(g, c, t) { for (let h = 0; h < (c.bloomed ? 2 : 1); h++) g.attack(t, c.vars.Damage); } },
    stinkhorn: { harvest: 0, target: "all", grows: [["WeakPower", 1, 2]], neighbours: 1,
      ripe(g, c) { for (const e of g.alive()) g.power(e, "Weak", c.vars.WeakPower); g.draw(c.vars.Cards); } },
  };
  const SHORT = { Damage: "dmg", Block: "Block", WeakPower: "Weak" };
  const RIPE = ":ripe";       // a ripe seed's id in the cards map (it targets differently from a seed being planted)

  const base = c => c.id.replace(RIPE, "");
  const seedOf = c => SEEDS[base(c)];
  const plants = g => g.s.plots.map((c, i) => c && { c, i }).filter(Boolean);
  const plotOf = (g, c) => g.s.plots.indexOf(c);
  const freePlot = g => g.s.plots.indexOf(null);
  const neighbours = (g, i) => [g.s.plots[i - 1], g.s.plots[i + 1]].filter(Boolean);
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

  // ---------------------------------------------------------------- growing

  function grow(g, c, steps) {
    const was = c.age >= BLOOM;
    for (let s = 0; s < steps; s++) {
      c.age++;
      for (const [key, amount, every = 1, start = 1] of seedOf(c).grows)
        if (c.age >= start && (c.age - start) % every === 0 && key in c.vars) c.vars[key] += amount;
    }
    if (!was && c.age >= BLOOM) { g.pop(g.player, `${c.name} blooms!`, "buff"); g.log(`<b>${esc(c.name)}</b> has bloomed.`); }
  }
  const growAll = (g, n) => plants(g).forEach(p => grow(g, p.c, n));

  function resetSeed(c) {
    c.id = base(c);
    c.vars = { ...c.def.vars };
    c.age = 0; c.ripe = false; c.bloomed = false; c.ripeCost = 0;
    c.text = c.def.base.text;
  }

  // ---------------------------------------------------------------- planting and harvesting

  function plant(g, c) {
    const i = freePlot(g);
    resetSeed(c);
    g.s.plots[i] = c;
    g.log(`<b>${esc(c.name)}</b> is planted in pot ${i + 1}.`);
    g.pop(g.player, "Planted", "buff");
  }

  // The ripe card's text: what it does at its grown numbers (grown ones in green), its Bloom line lit if it bloomed.
  function ripeText(c) {
    const m = c.def.base.text.match(/<span class="dim">Harvested:<br>([\s\S]*)<\/span>$/);
    if (!m) return c.def.base.text;
    const keys = Object.keys(c.def.vars), used = new Set();
    const nums = s => s.replace(/<b class="v">(\d+)<\/b>/g, (all, n) => {
      const k = keys.find(k => !used.has(k) && c.def.vars[k] === Number(n));
      if (!k) return all;
      used.add(k);
      return `<b class="${c.vars[k] !== c.def.vars[k] ? "upv" : "v"}">${c.vars[k]}</b>`;
    });
    const lines = m[1].split("<br>").filter(l => !/^(Grows|Neighbours):/.test(l))
      .map(l => /^Bloom:/.test(l) ? (c.bloomed ? `<b class="kw">Bloomed:</b>${nums(l.slice(6))}` : `<span class="dim">${nums(l)}</span>`) : nums(l));
    return `<b class="kw">Ripe</b>.<br>${lines.join("<br>")}`;
  }

  function harvest(g, i, free) {
    const c = g.s.plots[i];
    g.s.plots[i] = null;
    const k = g.exhausted.indexOf(c);
    if (k >= 0) g.exhausted.splice(k, 1);
    c.ripe = true;
    c.bloomed = c.age >= BLOOM;
    c.ripeCost = free ? 0 : seedOf(c).harvest;
    c.id = base(c) + RIPE;
    c.text = ripeText(c);
    if (g.hand.length < 10) g.hand.push(c); else g.discard.push(c);
    g.log(`<b>${esc(c.name)}</b> is harvested${c.bloomed ? ", bloomed" : ` after ${c.age} ${c.age === 1 ? "growth" : "growths"}`}${free ? " (free)" : ""}.`);
    g.pop(g.player, "Harvest", "buff");
  }

  // Pick a plant (to harvest, or to grow): straight away if there's only one, otherwise the pots light up.
  function choose(g, pick) {
    const ok = plants(g);
    if (!ok.length) return;
    if (ok.length === 1) { resolve(g, pick, ok[0].i); return; }
    g.s.pick = pick;
  }
  function resolve(g, pick, i) {
    if (pick.kind === "harvest") harvest(g, i, pick.free);
    else if (pick.kind === "grow") { g.log(`<b>${esc(g.s.plots[i].name)}</b> grows ${pick.n}.`); grow(g, g.s.plots[i], pick.n); }
  }

  // Feed N: exhaust N cards from the hand (not the Harvest token); every plant grows once per card.
  const feedable = g => g.hand.filter(c => c.id !== "harvest");
  function feedOne(g, c) {
    g.hand.splice(g.hand.indexOf(c), 1);
    g.exhausted.push(c);
    g.log(`<b>${esc(c.name)}</b> is fed to the garden.`);
    growAll(g, 1);
  }
  function feed(g, n) {
    const opts = feedable(g);
    if (n <= 0 || !opts.length) return;
    if (opts.length <= n) { opts.forEach(c => feedOne(g, c)); return; }
    g.s.pick = { kind: "feed", n };
  }

  // ---------------------------------------------------------------- clicks on the pots and on cards being fed

  let cur = null;      // the fight in progress
  function redraw() { const b = document.querySelector("#demo .gd-redraw"); if (b) b.click(); }
  function onClick(ev) {
    const g = cur;
    if (!g || g.phase !== "player" || !ev.target || !ev.target.closest) return;
    const t = ev.target.closest("[data-gpot],[data-gact],.d-card");
    if (!t || !t.closest("#demo") || !document.querySelector("#demo .gd-garden")) return;
    const pick = g.s.pick;
    if (t.dataset.gact === "cancel") {
      ev.stopPropagation();
      if (pick && pick.token) g.addToHand("harvest");
      g.s.pick = null;
    } else if (t.dataset.gpot !== undefined) {
      ev.stopPropagation();
      const i = Number(t.dataset.gpot), c = g.s.plots[i];
      if (!c) return;
      if (pick && pick.kind !== "feed") { g.s.pick = null; resolve(g, pick, i); }
      else if (!pick) {
        const tok = g.hand.find(x => x.id === "harvest");
        if (!tok) { g.log(`<span class="dim">${esc(c.name)}: grown ${Math.min(c.age, BLOOM)} of ${BLOOM}. No Harvest in hand.</span>`); }
        else { g.hand.splice(g.hand.indexOf(tok), 1); g.log("You play <b>Harvest</b>."); harvest(g, i, false); }
      }
    } else if (pick && pick.kind === "feed") {
      ev.stopPropagation();
      const c = g.hand.find(x => x.uid === Number(t.dataset.uid));
      if (!c || c.id === "harvest") return;
      feedOne(g, c);
      pick.n--;
      if (pick.n <= 0 || !feedable(g).length) g.s.pick = null;
    } else return;
    redraw();
  }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("click", onClick, true);

  // ---------------------------------------------------------------- the module

  const seedCards = {};
  for (const [id, s] of Object.entries(SEEDS)) {
    seedCards[id] = { target: "none", play: (g, c) => plant(g, c) };
    seedCards[id + RIPE] = { target: s.target, play(g, c, t) { s.ripe(g, c, t); resetSeed(c); } };
  }

  DEMO.register("gardener", {
    hp: 70,
    deck: ["strike_ashgrove", "strike_ashgrove", "strike_ashgrove", "yew_hedge", "defend_ashgrove", "defend_ashgrove",
           "defend_ashgrove", "defend_ashgrove", "blackthorn", "pruning"],
    extra: ["hemlock", "stinkhorn", "there_there", "trowel"],
    relic: { name: "Watering Can", icon: "data/gardener/icons/watering_can.webp", text: "At the start of your turn, a random plant grows 1." },
    howTo: `<b>How he plays:</b> Seeds aren't played, they're <b>planted</b> in one of his 5 pots, and every plant grows at the end of his turn, getting stronger;
            after 3 growths it has <b>bloomed</b> and does more. Each turn his Garden has plants he gets a free <b>Harvest</b>: pick a pot and that plant
            comes back to his hand, ripe, to be played at its grown numbers. <b>Feed</b> exhausts cards from his hand to make every plant grow.
            <span class="dim">Starter deck plus Hemlock, Stinkhorn, There, There and Trowel.</span>`,

    init(g) { cur = g; g.s.plots = Array(PLOTS).fill(null); g.s.pick = null; },
    startTurn(g) {
      const ps = plants(g);
      if (!ps.length) return;
      if (!g.hand.some(c => c.id === "harvest") && g.hand.length < 10) g.addToHand("harvest");
      const p = ps[Math.floor(Math.random() * ps.length)];
      g.log(`Watering Can: <b>${esc(p.c.name)}</b> grows ${CAN_GROW}.`);
      grow(g, p.c, CAN_GROW);
    },
    endTurn(g) {
      const pick = g.s.pick;
      g.s.pick = null;
      if (pick && pick.kind === "feed") feedable(g).slice(0, pick.n).forEach(c => feedOne(g, c));
      g.hand = g.hand.filter(c => c.id !== "harvest");        // (the token vanishes at the end of the turn)
      const ps = plants(g);
      if (!ps.length) return;
      const steps = ps.map(p => 1 + neighbours(g, p.i).reduce((n, x) => n + (seedOf(x).neighbours || 0), 0));
      ps.forEach((p, k) => grow(g, p.c, steps[k]));
      g.log(`The garden grows.`);
    },
    status(g) {
      const pick = g.s.pick, n = plants(g).length;
      const pots = g.s.plots.map((c, i) => {
        if (!c) return `<div style="min-height:86px;border:1px dashed color-mix(in srgb, var(--ash) 45%, transparent);border-radius:8px;display:grid;place-items:center;font-size:11px;color:var(--ash)">empty</div>`;
        const ready = c.age >= BLOOM, lit = pick && pick.kind !== "feed";
        const pips = Array.from({ length: BLOOM }, (_, k) =>
          `<i style="width:8px;height:8px;border-radius:50%;border:1px solid #000;background:${ready ? "#ffd75e" : k < c.age ? "#8fd16a" : "#2c2622"}"></i>`).join("");
        const now = seedOf(c).grows.map(([k]) => `${c.vars[k]} ${SHORT[k] || k}`).join(", ");
        const tip = `${c.name}, pot ${i + 1}: ${ready ? "bloomed!" : `grown ${c.age} of ${BLOOM}, blooms after ${BLOOM - c.age} more`}. Harvested now: ${now}.`;
        return `<button type="button" data-gpot="${i}" title="${esc(tip)}" aria-label="${esc(tip)}" style="all:unset;box-sizing:border-box;cursor:pointer;min-height:86px;padding:4px 2px;border-radius:8px;text-align:center;
                  background:#2c2622;border:${lit ? "2px solid var(--ember)" : `1px solid ${ready ? "#ffd75e" : "var(--line)"}`}">
            <img src="${c.def.art}" alt="" style="display:block;width:34px;height:34px;margin:0 auto;border-radius:50%;object-fit:cover;${ready ? "box-shadow:0 0 8px #ffd75e" : ""}">
            <span style="display:block;font:700 10px var(--body);line-height:1.15;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span>
            <span style="display:flex;gap:2px;justify-content:center;margin-top:3px">${pips}</span>
            <span style="display:block;font:600 10px var(--body);color:${ready ? "#ffd75e" : "var(--ash)"};margin-top:2px">${esc(now)}</span></button>`;
      }).join("");
      const hint = !pick ? "" : `<div style="margin-top:6px;font-size:13px">${pick.kind === "feed"
        ? `<b>Feed ${pick.n}:</b> click a card in your hand to feed it to the garden.`
        : `${pick.kind === "harvest" ? "Pick a plant to harvest" : `Pick a plant to grow ${pick.n}`}. <button type="button" class="d-x" data-gact="cancel">Cancel</button>`}</div>`;
      return `<div class="d-meter gd-garden"><span class="d-lbl">Garden <b>${n}</b>/${PLOTS} · plants bloom after <b>${BLOOM}</b> growths</span>
        <div style="display:grid;grid-template-columns:repeat(${PLOTS},minmax(0,1fr));gap:4px;margin-top:5px">${pots}</div>${hint}
        <button type="button" class="gd-redraw" data-act="cancel" hidden></button></div>`;
    },
    cost: (g, c) => c.ripe ? c.ripeCost : c.cost,
    canPlay(g, c) {
      if (g.s.pick) return g.s.pick.kind === "feed" ? true : "Pick a plant first";
      if (SEEDS[c.id] && freePlot(g) < 0) return "Your Garden is full";
      if (c.id === "harvest" && !plants(g).length) return "Nothing to harvest";
      if (c.id === "there_there" && !plants(g).length) return "No plants to tend";
      return true;
    },
    where(g, c) {
      if (c.id === "harvest") { c.type = "Power"; return "exhaust"; }   // (a Power isn't kept in a pile: the token just vanishes)
      if (SEEDS[c.id] && plotOf(g, c) >= 0) return "exhaust";           // (planted: in the exhaust pile while it grows, as in the game)
      return null;
    },

    cards: {
      strike_ashgrove: { target: "enemy", play: (g, c, t) => g.attack(t, c.vars.Damage) },
      defend_ashgrove: { target: "none", play: (g, c) => g.block(c.vars.Block) },
      pruning: { target: "enemy", play(g, c, t) { g.attack(t, c.vars.Damage); feed(g, c.vars.Feed); } },
      there_there: { target: "none", play: (g, c) => choose(g, { kind: "grow", n: c.vars.Grow }) },
      trowel: { target: "enemy", play(g, c, t) { g.attack(t, c.vars.Damage); choose(g, { kind: "harvest", free: true }); } },
      harvest: { target: "none", play: g => choose(g, { kind: "harvest", free: false, token: true }) },
      ...seedCards,
    },
  });
})();
