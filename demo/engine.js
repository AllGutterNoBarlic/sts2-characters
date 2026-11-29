/* The "Try it" demo: one fight in the browser with a character's starter deck, his starter relic and his own rules,
   against original stand-in enemies built like the first fights of a run. Card names, text and numbers come from the
   site's own data (data/<key>/cards.json, read straight from the mod). Not the game: a small, honest imitation of it.

   A character is a module registered with DEMO.register(key, mod). The engine calls:
     mod.hp                     starting HP
     mod.deck                   card ids of the starter deck (ids = the art names in cards.json)
     mod.extra                  a few signature cards shuffled in so the demo shows more of him (optional)
     mod.relic                  {name, icon, text}: his starter relic, shown by the player (icon: a path or null)
     mod.howTo                  a few short lines of HTML: how he plays
     mod.init(g)                set up mod state in g.s (and anything else) at the start of the fight
     mod.startTurn(g)           after the turn's draw (the relic and powers that tick at the start of the turn)
     mod.endTurn(g)             before the hand is discarded
     mod.afterHit(g, hit)       after an enemy's attack lands on him: hit = {enemy, dealt, unblocked}
     mod.status(g)              HTML shown under his HP: his mechanic's state (a meter, a row of pots...)
     mod.cost(g, card)          optional: the card's cost right now (default card.cost)
     mod.canPlay(g, card)       optional: false (or a reason string) when the card can't be played right now
     mod.cards[id] = {target: "enemy" | "all" | "none", play(g, card, target)}   what each card does
     mod.afterPlay(g, card)     optional: after any card is played
     mod.where(g, card)         optional: "hand" | "exhaust" | "discard" to override where a played card goes
     mod.modifyAttack(g, n, target, opts)  optional: his Attack damage after Strength, before Weak/Vulnerable (Stretch...)
     mod.incoming(g, n, enemy)  optional: damage an enemy's attack is about to do to him, before Block (return the new n)
     mod.enemyTurnStart(g, e)   optional: at the start of each living enemy's turn, before it acts (Burn, bleed...)
     mod.enemyStatus(g, e)      optional: extra HTML under an enemy (Fuel drops, a shiv stuck in it...)
   Helpers on g (the fight):
     g.player, g.enemies, g.hand, g.drawPile, g.discard, g.exhausted, g.turn, g.s (mod state), g.card(id) (a new card)
     g.attack(target, base, opts)   an Attack hit from him: Strength, Weak, Vulnerable, Block. opts: {mult, noStrength,
                                    pierce (ignore Block), word (a big word to pop), silent}. Returns {dealt, unblocked,
                                    killed, overkill}
     g.damage(target, n, opts)      plain damage (not an Attack: no Strength or Weak), same return
     g.block(n)                     he gains Block
     g.power(creature, name, n)     add n of a power (Strength, Weak, Vulnerable, or any name the module uses)
     g.has(creature, name)          its amount (0 if none)
     g.draw(n), g.addToHand(id, opts), g.alive(), g.randomEnemy(), g.log(html), g.pop(creature, text, kind, size)
     g.energy (read/write), g.spend(n)
*/
(function () {
  const DEMO = window.DEMO = { mods: {} };
  DEMO.register = (key, mod) => { DEMO.mods[key] = mod; };

  // ---------------------------------------------------------------- the enemies (originals, not the game's monsters)
  // Each move: {name, kind: "attack" | "buff" | "debuff" | "block", dmg, hits, block, str, weak, vuln}
  const ENCOUNTERS = [
    { key: "slime", name: "Mossback Slime", sub: "One big, slow hitter.",
      enemies: [{ name: "Mossback Slime", hp: [44, 48], look: "slime", color: "#7fae5a",
                  moves: [{ name: "Slam", kind: "attack", dmg: 10 }, { name: "Spit", kind: "attack", dmg: 6, weak: 1 }],
                  pattern: "alternate" }] },
    { key: "acolyte", name: "Chanting Acolyte", sub: "Grows stronger every time it chants.",
      enemies: [{ name: "Chanting Acolyte", hp: [48, 52], look: "hood", color: "#8a6fb0",
                  moves: [{ name: "Chant", kind: "buff", str: 3 }, { name: "Jab", kind: "attack", dmg: 6 }],
                  pattern: "first-then-second" }] },
    { key: "gnawers", name: "Two Gnawers", sub: "A pair of small biters.",
      enemies: [{ name: "Gnawer", hp: [14, 17], look: "bug", color: "#c48a4a",
                  moves: [{ name: "Bite", kind: "attack", dmg: 6 }, { name: "Hunker", kind: "block", block: 5 }],
                  pattern: "alternate" },
                { name: "Gnawer", hp: [14, 17], look: "bug", color: "#b8743c",
                  moves: [{ name: "Hunker", kind: "block", block: 5 }, { name: "Bite", kind: "attack", dmg: 6 }],
                  pattern: "alternate" }] },
  ];
  DEMO.encounters = ENCOUNTERS;

  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------------------------------------------------------------- the fight
  let g = null, root = null, charInfo = null, cardDefs = null, mod = null, picked = null, encKey = "slime", busy = false;
  let uid = 0;

  function newCard(id) {
    const d = cardDefs[id];
    if (!d) throw new Error("no card " + id);
    return { uid: ++uid, id, def: d, name: d.name, type: d.type, cost: d.x ? 0 : Number(d.base.cost) || 0, x: d.x,
             vars: { ...d.vars }, kws: [...d.kws], text: d.base.text };
  }

  function creatureHit(target, n, opts = {}) {
    // n is already worked out; this takes it off Block, then HP
    n = Math.max(0, Math.floor(n));
    const before = target.hp;
    let unblocked = n;
    if (!opts.pierce && target.block > 0) {
      const soak = Math.min(target.block, n);
      target.block -= soak; unblocked = n - soak;
    }
    target.hp = Math.max(0, target.hp - unblocked);
    const killed = before > 0 && target.hp <= 0;
    const overkill = killed ? unblocked - before : 0;
    if (!opts.silent) pop(target, n > 0 ? (unblocked > 0 ? String(unblocked) : "Blocked") : "0", unblocked > 0 ? "dmg" : "blk");
    if (opts.word && n > 0) pop(target, opts.word, "word", Math.min(2.6, 0.9 + n / 40));
    if (killed) { target.dead = true; log(`<b>${esc(target.name)}</b> is defeated.`); }
    return { dealt: n, unblocked, killed, overkill: Math.max(0, overkill) };
  }

  const G = {
    get energy() { return g.player.energy; }, set energy(v) { g.player.energy = Math.max(0, v); },
    spend(n) { g.player.energy = Math.max(0, g.player.energy - n); },
    card: newCard,
    alive: () => g.enemies.filter(e => !e.dead),
    randomEnemy: () => { const a = g.enemies.filter(e => !e.dead); return a[Math.floor(Math.random() * a.length)]; },
    has: (c, name) => c.powers[name] || 0,
    power(c, name, n) {
      c.powers[name] = (c.powers[name] || 0) + n;
      if (c.powers[name] <= 0) delete c.powers[name];
      if (n && !["Wind Up"].includes(name)) pop(c, `${n > 0 ? "+" : ""}${n} ${name}`, "buff");
    },
    attack(target, base, opts = {}) {
      if (!target || target.dead) return { dealt: 0, unblocked: 0, killed: false, overkill: 0 };
      let n = base + (opts.noStrength ? 0 : G.has(g.player, "Strength"));
      if (mod.modifyAttack) n = mod.modifyAttack(g, n, target, opts);
      if (G.has(g.player, "Weak")) n *= 0.75;
      if (G.has(target, "Vulnerable")) n *= 1.5;
      n *= opts.mult || 1;
      return creatureHit(target, n, opts);
    },
    damage(target, n, opts = {}) {
      if (!target || target.dead) return { dealt: 0, unblocked: 0, killed: false, overkill: 0 };
      return creatureHit(target, n, opts);
    },
    block(n) { n = Math.floor(n); if (n <= 0) return; g.player.block += n; pop(g.player, `+${n} Block`, "blk"); },
    draw(n) {
      for (let i = 0; i < n; i++) {
        if (g.hand.length >= 10) break;
        if (!g.drawPile.length) { if (!g.discard.length) break; g.drawPile = shuffle(g.discard); g.discard = []; log("Your discard pile is shuffled back in."); }
        g.hand.push(g.drawPile.pop());
      }
    },
    addToHand(id, opts = {}) { const c = newCard(id); Object.assign(c, opts); if (g.hand.length < 10) g.hand.push(c); else g.discard.push(c); return c; },
    log: m => log(m),
    pop: (c, t, k, s) => pop(c, t, k, s),
  };

  function log(m) { g.logLines.push(m); if (g.logLines.length > 40) g.logLines.shift(); }

  // ---------------------------------------------------------------- floating numbers and words
  const pops = [];
  function pop(c, text, kind, size) { pops.push({ c, text, kind, size }); }
  function flushPops() {
    const n = pops.length;
    pops.splice(0).forEach((p, i) => {
      const host = root.querySelector(p.c === g.player ? ".d-player .d-fig" : `.d-enemy[data-i="${g.enemies.indexOf(p.c)}"] .d-fig`);
      if (!host) return;
      const el = document.createElement("div");
      el.className = "d-pop " + (p.kind || "");
      el.textContent = p.text;
      if (p.size) el.style.setProperty("--s", p.size);
      el.style.setProperty("--d", `${Math.min(i, 6) * 90}ms`);
      el.style.left = `${40 + (Math.random() * 30 - 15)}%`;
      host.appendChild(el);
      setTimeout(() => el.remove(), 1700 + Math.min(i, 6) * 90);
    });
    return n;
  }

  // ---------------------------------------------------------------- enemies' turns
  function chooseIntent(e) {
    if (e.pattern === "first-then-second") e.next = e.turns === 0 ? e.moves[0] : e.moves[1];
    else e.next = e.moves[(e.turns + e.offset) % e.moves.length];
  }

  function enemyTurn() {
    for (const e of g.enemies) {
      if (e.dead || g.player.hp <= 0) continue;
      e.block = 0;
      if (mod.enemyTurnStart) { mod.enemyTurnStart(g, e); if (e.dead || checkEnd()) continue; }
      const m = e.next;
      if (m.kind === "attack") {
        let n = m.dmg + G.has(e, "Strength");
        if (G.has(e, "Weak")) n *= 0.75;
        if (G.has(g.player, "Vulnerable")) n *= 1.5;
        if (mod.incoming) n = mod.incoming(g, n, e);
        for (let h = 0; h < (m.hits || 1); h++) {
          const r = creatureHit(g.player, n);
          log(`<b>${esc(e.name)}</b> uses ${m.name}: ${r.unblocked ? `${r.unblocked} damage` : "all blocked"}.`);
          if (mod.afterHit) mod.afterHit(g, { enemy: e, dealt: r.dealt, unblocked: r.unblocked });
          if (g.player.hp <= 0) break;
        }
      }
      if (m.kind === "block") { e.block += m.block; pop(e, `+${m.block} Block`, "blk"); log(`<b>${esc(e.name)}</b> hunkers down.`); }
      if (m.str) { G.power(e, "Strength", m.str); log(`<b>${esc(e.name)}</b> ${m.name.toLowerCase()}s: +${m.str} Strength.`); }
      if (m.weak) G.power(g.player, "Weak", m.weak);
      if (m.vuln) G.power(g.player, "Vulnerable", m.vuln);
      e.turns++;
      chooseIntent(e);
    }
    // debuffs tick down at the end of each side's turn
    for (const e of g.enemies) for (const k of ["Weak", "Vulnerable"]) if (e.powers[k]) G.power(e, k, -1);
  }

  // ---------------------------------------------------------------- the player's turn
  function startTurn() {
    g.turn++;
    g.player.block = 0;
    g.player.energy = g.player.maxEnergy;
    G.draw(5);
    if (mod.startTurn) mod.startTurn(g);
    if (checkEnd()) return;      // (something at the start of the turn, like Wormman's Dig burst, can end the fight)
    g.phase = "player";
  }

  function costOf(c) { return mod.cost ? mod.cost(g, c) : c.cost; }
  function playable(c) {
    if (g.phase !== "player") return "Not your turn";
    if (c.unplayable) return "Can't be played";
    const cost = costOf(c);
    if (cost > g.player.energy) return "Not enough energy";
    if (mod.canPlay) { const r = mod.canPlay(g, c); if (r !== true && r !== undefined) return r || "Can't be played now"; }
    if (!mod.cards[c.id]) return "Not in the demo";
    return null;
  }

  function play(c, target) {
    const spec = mod.cards[c.id];
    const cost = costOf(c);
    if (c.x) { c.xValue = g.player.energy; g.player.energy = 0; } else g.spend(cost);
    g.hand.splice(g.hand.indexOf(c), 1);
    log(`You play <b>${esc(c.name)}</b>.`);
    spec.play(g, c, target);
    if (mod.afterPlay) mod.afterPlay(g, c);
    let to = mod.where ? mod.where(g, c) : null;
    if (!to) to = c.kws.includes("Exhaust") || c.exhaustOnce || c.type === "Power" ? "exhaust" : "discard";
    if (to === "hand") g.hand.push(c);
    else if (to === "exhaust") { if (c.type !== "Power") g.exhausted.push(c); }
    else g.discard.push(c);
    checkEnd();
  }

  function endTurn() {
    if (g.phase !== "player") return;
    if (mod.endTurn) mod.endTurn(g);
    // the hand: Retain stays, the rest is discarded
    const keep = [];
    for (const c of g.hand) {
      if (c.kws.includes("Retain") || c.retainOnce) { c.retainOnce = false; keep.push(c); }
      else if (c.kws.includes("Ethereal")) g.exhausted.push(c);
      else g.discard.push(c);
    }
    g.hand = keep;
    for (const k of ["Weak", "Vulnerable"]) if (g.player.powers[k]) G.power(g.player, k, -1);
    for (const e of g.enemies) if (!e.dead) {} // (enemy block stays until their own turn)
    g.phase = "enemy";
    render();
    busy = true;
    setTimeout(() => {
      enemyTurn();
      busy = false;
      if (!checkEnd()) startTurn();
      render();
    }, 650);
  }

  function checkEnd() {
    if (g.player.hp <= 0) { g.phase = "lost"; log("<b>You were defeated.</b>"); return true; }
    if (g.enemies.every(e => e.dead)) { g.phase = "won"; log(`<b>Victory</b> in ${g.turn} ${g.turn === 1 ? "turn" : "turns"}.`); return true; }
    return false;
  }

  function newFight() {
    uid = 0;
    const enc = ENCOUNTERS.find(e => e.key === encKey) || ENCOUNTERS[0];
    g = Object.assign(Object.create(G), {
      player: { name: charInfo.name, hp: mod.hp, maxHp: mod.hp, block: 0, energy: 3, maxEnergy: 3, powers: {} },
      enemies: enc.enemies.map((d, i) => ({ ...d, hp: rnd(...d.hp), block: 0, powers: {}, turns: 0, offset: 0, dead: false })),
      hand: [], drawPile: [], discard: [], exhausted: [], turn: 0, s: {}, logLines: [], phase: "player",
    });
    g.enemies.forEach(e => { e.maxHp = e.hp; if (e.pattern === "alternate" && e.moves.length > 1 && enc.enemies.length === 1) e.offset = rnd(0, 1); chooseIntent(e); });
    g.drawPile = shuffle([...mod.deck, ...(mod.extra || [])].map(newCard));
    const innate = g.drawPile.filter(c => c.kws.includes("Innate"));
    g.drawPile = [...g.drawPile.filter(c => !innate.includes(c)), ...innate];      // (drawn first)
    if (mod.init) mod.init(g);
    log(`A <b>${esc(enc.name)}</b> fight begins.`);
    startTurn();
    picked = null;
    render();
  }

  // ---------------------------------------------------------------- drawing it
  function figure(c, isPlayer) {
    if (isPlayer) return `<img class="d-me" src="${charInfo.combat || charInfo.cover}" alt="">`;
    return `<div class="d-mon ${c.look}" style="--c:${c.color}"><i></i><i></i></div>`;
  }
  function bars(c) {
    const pct = Math.max(0, c.hp / c.maxHp * 100);
    const pw = Object.entries(c.powers).filter(([k]) => k !== "Wind Up").map(([k, v]) => `<span class="d-pw ${k.split(" ")[0]}">${esc(k)} ${v}</span>`).join("");
    return `<div class="d-hp"><div style="width:${pct}%"></div><span>${c.hp} / ${c.maxHp}</span>${c.block ? `<b class="d-blk">${c.block}</b>` : ""}</div>
            <div class="d-pws">${pw}</div>`;
  }
  function intent(e) {
    const m = e.next; if (!m) return "";
    if (m.kind === "attack") {
      let n = m.dmg + G.has(e, "Strength");
      if (G.has(e, "Weak")) n *= 0.75;
      if (G.has(g.player, "Vulnerable")) n *= 1.5;
      n = Math.floor(n);
      return `<div class="d-intent atk" title="${esc(m.name)}: attacks for ${n}${m.weak ? " and applies Weak" : ""}">⚔ ${n}${m.hits > 1 ? `×${m.hits}` : ""}${m.weak ? " +Weak" : ""}</div>`;
    }
    if (m.kind === "block") return `<div class="d-intent blk" title="${esc(m.name)}: gains Block">🛡 Block</div>`;
    return `<div class="d-intent buf" title="${esc(m.name)}: gets stronger">▲ ${esc(m.name)}</div>`;
  }
  function cardEl(c) {
    const why = playable(c), cost = c.x ? "X" : costOf(c);
    return `<button class="card d-card ${c.type} ${c.def.rarity}${why ? " no" : ""}${picked === c ? " picked" : ""}" data-uid="${c.uid}" title="${why ? esc(why) : ""}">
      <div class="cost${cost < c.cost ? " down" : ""}">${cost}</div>
      <div class="name">${esc(c.name)}</div>
      <div class="pic">${c.def.art ? `<img class="art" src="${c.def.art}" alt="">` : '<div class="art none"></div>'}</div>
      <div class="type">${c.type}</div>
      <div class="text"><div>${c.text}</div></div></button>`;
  }

  function render() {
    if (!root || !g) return;
    const targeting = picked && mod.cards[picked.id]?.target === "enemy";
    const over = g.phase === "won" || g.phase === "lost";
    root.innerHTML = `
      <div class="d-top">
        <div class="d-encs" role="group" aria-label="Pick a fight">${ENCOUNTERS.map(e =>
          `<button class="chip" data-enc="${e.key}" aria-pressed="${e.key === encKey}" title="${esc(e.sub)}">${esc(e.name)}</button>`).join("")}</div>
        <button class="chip" data-act="restart">Restart</button>
      </div>
      <div class="d-how">${mod.howTo}</div>
      <div class="d-field${targeting ? " targeting" : ""}">
        <div class="d-side d-player">
          <div class="d-fig">${figure(g.player, true)}</div>
          <div class="d-nm">${esc(g.player.name)}</div>
          ${bars(g.player)}
          <div class="d-status">${mod.status ? mod.status(g) : ""}</div>
          ${mod.relic ? `<div class="d-relic" title="${esc(mod.relic.name)}: ${esc(mod.relic.text)}">${mod.relic.icon ? `<img src="${mod.relic.icon}" alt="">` : ""}<span><b>${esc(mod.relic.name)}</b> ${esc(mod.relic.text)}</span></div>` : ""}
        </div>
        <div class="d-side d-enemies">${g.enemies.map((e, i) => `
          <div class="d-enemy${e.dead ? " dead" : ""}" data-i="${i}" ${targeting && !e.dead ? 'role="button" tabindex="0" aria-label="Target ' + esc(e.name) + '"' : ""}>
            ${e.dead ? "" : intent(e)}
            <div class="d-fig">${figure(e)}</div>
            <div class="d-nm">${esc(e.name)}</div>
            ${bars(e)}
            ${mod.enemyStatus && !e.dead ? `<div class="d-estatus">${mod.enemyStatus(g, e)}</div>` : ""}
          </div>`).join("")}</div>
      </div>
      ${over ? `<div class="d-over ${g.phase}"><h3>${g.phase === "won" ? "Victory!" : "Defeated"}</h3>
          <p>${g.phase === "won" ? `Won in ${g.turn} ${g.turn === 1 ? "turn" : "turns"} with ${g.player.hp} HP left.` : `You lasted ${g.turn} turns.`}</p>
          <button class="chip" data-act="restart" aria-pressed="true">Play again</button></div>` : ""}
      <div class="d-ctl">
        <div class="d-orb" title="Energy">${g.player.energy}<small>/${g.player.maxEnergy}</small></div>
        <div class="d-piles"><span title="Draw pile">Draw ${g.drawPile.length}</span><span title="Discard pile">Discard ${g.discard.length}</span>${g.exhausted.length ? `<span>Exhausted ${g.exhausted.length}</span>` : ""}</div>
        <div class="d-hint">${targeting ? `Pick an enemy for <b>${esc(picked.name)}</b>. <button class="d-x" data-act="cancel">Cancel</button>` : g.phase === "enemy" ? "Enemy turn…" : over ? "" : "Click a card to play it."}</div>
        <button class="d-end" data-act="end" ${g.phase !== "player" ? "disabled" : ""}>End turn</button>
      </div>
      <div class="d-hand">${g.hand.map(cardEl).join("") || '<p class="empty">No cards in hand.</p>'}</div>
      <details class="d-log"><summary>Fight log</summary><ol>${g.logLines.slice().reverse().map(l => `<li>${l}</li>`).join("")}</ol></details>`;
    flushPops();
  }

  function onClick(ev) {
    if (busy) return;
    const t = ev.target.closest("[data-act],[data-enc],.d-card,.d-enemy");
    if (!t || !g) return;
    if (t.dataset.enc) { encKey = t.dataset.enc; newFight(); return; }
    if (t.dataset.act === "restart") { newFight(); return; }
    if (t.dataset.act === "end") { picked = null; endTurn(); return; }
    if (t.dataset.act === "cancel") { picked = null; render(); return; }
    if (g.phase !== "player") return;
    if (t.classList.contains("d-card")) {
      const c = g.hand.find(x => x.uid === Number(t.dataset.uid));
      if (!c) return;
      const why = playable(c);
      if (why) { picked = null; log(`<span class="dim">${esc(c.name)}: ${esc(why)}.</span>`); render(); return; }
      const spec = mod.cards[c.id];
      if (spec.target === "enemy") {
        const alive = G.alive();
        if (alive.length === 1) { picked = null; play(c, alive[0]); render(); return; }
        picked = picked === c ? null : c; render(); return;
      }
      picked = null; play(c, null); render(); return;
    }
    if (t.classList.contains("d-enemy") && picked) {
      const e = g.enemies[Number(t.dataset.i)];
      if (!e || e.dead) return;
      const c = picked; picked = null; play(c, e); render();
    }
  }

  // ---------------------------------------------------------------- entry point (from index.html)
  window.startDemo = async function (ch) {
    const main = document.getElementById("main");
    document.getElementById("count").textContent = "Try a fight";
    charInfo = ch;
    mod = DEMO.mods[ch.key];
    if (!mod) { main.innerHTML = '<p class="empty">No demo for this character yet.</p>'; return; }
    main.innerHTML = '<div class="demo" id="demo"><p class="empty">Loading…</p></div>';
    root = document.getElementById("demo");
    const cards = window.siteCards && window.siteCards.length ? window.siteCards :
      await fetch(`data/${ch.key}/cards.json`).then(r => r.json());
    cardDefs = Object.fromEntries(cards.map(c => [c.id, c]));
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("d-enemy")) { e.preventDefault(); onClick(e); } });
    newFight();
  };
})();
