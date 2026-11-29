/* Wormman in the demo. (Rules: the mod's StretchPower.cs, WormBody.cs, HomemadeShiv.cs, PullItOut.cs, ShivPowers.cs
   and BrokenShackle.cs.)
   Stretch: every Attack hit deals that much more damage (the throw and the pull of his shiv too). At the end of his
   turn he snaps back: all of it turns into Block, plus 1 Block per Segment.
   Segments: how long he is (max 10). Grow adds them; Shed cuts them off to pay for a card (no Segments, no card).
   Dig: he goes Underground; at the start of his next turn he bursts out and deals that much to every enemy
   (not an Attack: Stretch doesn't add; Block soaks it).
   The Homemade Shiv: thrown, it sticks in the enemy (it sits in the exhaust pile) and the enemy bleeds 2. At the end of
   each of his turns it loses the bleed as HP (Block doesn't help), then the bleed grows by 1. Every turn it stays in,
   a free Pull It Out shows up in his hand: it rips the shiv out for the bleed as one Attack hit and puts the shiv back
   in his hand (gone at the end of the turn if unplayed). If the enemy it's in dies, or the throw kills, the shiv comes
   straight back. Broken Shackle: start the fight with 3 Stretch and 3 Segments.
   Simplified: the demo deck has only his starter cards plus four signature cards, so none of the powers and relics
   that change these rules (Taut, Infinite Noodle, Muscle Rings, Golden Shiv...) are here; no upgrades. A Dig burst that
   kills the last enemy wins on the next click (End turn), since the engine only checks for a win after a play or an
   enemy turn. */
(function () {
  const MAX_SEGMENTS = 10;                 // WormBody.MaxSegments
  const START_BLEED = 2, BLEED_GROWTH = 1;  // HomemadeShiv.StartBleed / BleedGrowth
  const SHACKLE_STRETCH = 3, SHACKLE_SEGMENTS = 3;   // Broken Shackle

  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  function stretch(g, n) {
    if (n <= 0) return;
    g.s.stretch += n;
    g.pop(g.player, `+${n} Stretch`, "buff");
  }
  function grow(g, n) {
    n = Math.min(n, MAX_SEGMENTS - g.s.segs);
    if (n <= 0) return;
    g.s.segs += n;
    g.pop(g.player, `+${plural(n, "Segment")}`, "buff");
  }
  function shed(g, n) {
    n = Math.min(n, g.s.segs);
    if (n <= 0) return 0;
    g.s.segs -= n;
    g.pop(g.player, `-${plural(n, "Segment")}`, "dmg");
    g.log(`He sheds ${plural(n, "Segment")}.`);
    return n;
  }
  function dig(g, n) {
    if (n <= 0) return;
    g.s.dig += n;
    g.pop(g.player, `Dig ${n}`, "buff");
    g.log(`He digs in: Underground ${g.s.dig}.`);
  }

  // ---------------------------------------------------------------- the shiv
  const pulls = g => g.hand.filter(c => c.id === "pull_it_out");
  function dropPulls(g) { g.hand = g.hand.filter(c => c.id !== "pull_it_out"); }

  // Back in his hand (out of the exhaust pile, where it sat while stuck). The bleeding stops.
  function shivBack(g, why) {
    const card = g.s.shiv;
    g.s.lodged = null; g.s.bleed = 0; g.s.shiv = null;
    if (!card) return;
    const i = g.exhausted.indexOf(card);
    if (i >= 0) g.exhausted.splice(i, 1);
    if (g.hand.length < 10) g.hand.push(card); else g.discard.push(card);
    dropPulls(g);
    if (why) g.log(why);
  }
  // The enemy it's in died: it comes straight back.
  function checkShiv(g) {
    if (g.s.lodged && g.s.lodged.dead) shivBack(g, "The enemy is down: your <b>Shiv</b> comes back to your hand.");
  }
  // One free Pull It Out in hand, showing the bleed.
  function givePull(g) {
    if (!g.s.lodged || g.hand.length >= 10) return;
    const c = pulls(g)[0] || g.addToHand("pull_it_out");
    c.vars.Damage = g.s.bleed;
    c.text = c.def.base.text.replace('<b class="v">0</b>', `<b class="v">${g.s.bleed}</b>`);
  }

  DEMO.register("wormman", {
    hp: 72,
    deck: ["strike_wormman", "strike_wormman", "strike_wormman", "strike_wormman", "defend_wormman", "defend_wormman",
           "defend_wormman", "defend_wormman", "homemade_shiv", "squirm"],
    extra: ["lunge", "dirt_clod", "burrow", "segment_swipe"],
    relic: { name: "Broken Shackle", icon: "data/wormman/icons/broken_shackle.webp",
             text: `Start each combat with ${SHACKLE_STRETCH} Stretch and ${SHACKLE_SEGMENTS} Segments.` },
    howTo: `<b>How he plays:</b> every point of <b>Stretch</b> makes each Attack hit harder, and at the end of the turn he
            snaps back: it all turns into Block, plus 1 for each <b>Segment</b> of his body (Grow adds them, Shed spends them).
            Throw the <b>Homemade Shiv</b> and it sticks: the enemy bleeds ${START_BLEED}, then ${BLEED_GROWTH} more every turn,
            until a free <b>Pull It Out</b> rips it out for the bleed as one hit and puts the shiv back in your hand.
            <b>Dig</b> takes him underground; next turn he bursts out and hits every enemy.
            <span class="dim">Starter deck plus Lunge, Dirt Clod, Burrow and Segment Swipe.</span>`,

    init(g) {
      g.s.stretch = 0; g.s.segs = 0; g.s.dig = 0; g.s.lodged = null; g.s.bleed = 0; g.s.shiv = null;
      stretch(g, SHACKLE_STRETCH);
      grow(g, SHACKLE_SEGMENTS);
      g.log(`Broken Shackle: ${SHACKLE_STRETCH} Stretch and ${SHACKLE_SEGMENTS} Segments.`);
    },
    startTurn(g) {
      if (g.s.dig > 0) {
        const n = g.s.dig;
        g.s.dig = 0;
        g.log(`He bursts out of the ground: ${n} damage to ALL enemies.`);
        for (const e of g.alive()) g.damage(e, n, { word: "BURST" });
        checkShiv(g);
      }
      givePull(g);
    },
    endTurn(g) {
      // snap back
      const n = g.s.stretch;
      if (n > 0) {
        g.s.stretch = 0;
        g.block(n + g.s.segs);
        g.log(`He snaps back: ${n} Stretch becomes ${n} Block${g.s.segs ? `, +${g.s.segs} for his Segments` : ""}.`);
      }
      // the bleed
      const e = g.s.lodged;
      if (e && !e.dead) {
        g.damage(e, g.s.bleed, { pierce: true, word: "BLEED" });
        g.log(`<b>${e.name}</b> bleeds for ${g.s.bleed}.`);
        if (e.dead) checkShiv(g);
        else { g.s.bleed += BLEED_GROWTH; g.pop(e, `Bleed ${g.s.bleed}`, "buff"); }
      }
      dropPulls(g);     // an unplayed Pull It Out is gone
    },
    afterPlay(g) { checkShiv(g); },
    modifyAttack(g, n) { return n + g.s.stretch; },

    status(g) {
      const snap = g.s.stretch > 0 ? g.s.stretch + g.s.segs : 0;
      const pips = Array.from({ length: MAX_SEGMENTS }, (_, i) =>
        `<span class="d-pip${i < g.s.segs ? " on" : ""}" title="Segment ${i + 1}">${i + 1}</span>`).join("");
      return `<div class="d-meter">
        <span class="d-lbl">Stretch <b>${g.s.stretch}</b> · Snaps back for <b>${snap}</b> Block</span>
        <div class="d-pips" title="Segments: ${g.s.segs} of ${MAX_SEGMENTS}">${pips}</div>
        <span class="d-lbl">Segments <b>${g.s.segs}</b>/${MAX_SEGMENTS} · ${g.s.dig > 0 ? `<b>Underground</b>: bursts out for <b>${g.s.dig}</b> next turn` : "Above ground"}</span>
      </div>`;
    },
    enemyStatus(g, e) {
      if (g.s.lodged !== e) return "";
      return `<div class="d-pws"><span class="d-pw Lodged" title="Your Shiv is stuck in it: it loses ${g.s.bleed} HP at the end of your turn, then the bleed grows by ${BLEED_GROWTH}. Pull It Out deals the bleed as one hit.">Shiv stuck · Bleed ${g.s.bleed}</span></div>`;
    },

    canPlay(g, c) {
      if (c.vars.Shed && g.s.segs < c.vars.Shed) return `Needs ${plural(c.vars.Shed, "Segment")} to shed`;
      if (c.id === "pull_it_out" && !g.s.lodged) return "Your Shiv isn't stuck in anything";
      return true;
    },
    where(g, c) {
      if (c.id === "homemade_shiv") return c._to;
      // Pull It Out never goes to a pile. (The engine drops a played Power instead of piling it, so it vanishes.)
      if (c.id === "pull_it_out") { c.type = "Power"; return "exhaust"; }
      return null;
    },

    cards: {
      strike_wormman: { target: "enemy", play: (g, c, t) => g.attack(t, c.vars.Damage) },
      defend_wormman: { target: "none", play: (g, c) => g.block(c.vars.Block) },
      squirm: { target: "none", play: (g, c) => { g.block(c.vars.Block); stretch(g, c.vars.StretchPower); } },
      homemade_shiv: { target: "enemy", play(g, c, t) {
        const r = g.attack(t, c.vars.Damage, { word: "SHANK" });
        if (r.killed || t.dead) { c._to = "hand"; g.log("The throw kills: your <b>Shiv</b> comes right back."); return; }
        c._to = "exhaust";
        g.s.shiv = c; g.s.lodged = t; g.s.bleed = START_BLEED;
        g.pop(t, `Bleed ${START_BLEED}`, "buff");
        g.log(`Your <b>Shiv</b> sticks in <b>${t.name}</b>: Bleed ${START_BLEED}.`);
      } },
      pull_it_out: { target: "none", play(g) {
        const e = g.s.lodged, bleed = g.s.bleed;
        if (e && !e.dead && bleed > 0) { g.attack(e, bleed, { word: "RIP" }); g.log(`You rip it out of <b>${e.name}</b>: ${bleed} bleed as one hit.`); }
        if (g.s.lodged) shivBack(g, "Your <b>Shiv</b> is back in your hand.");
      } },
      lunge: { target: "enemy", play: (g, c, t) => { g.attack(t, c.vars.Damage); stretch(g, c.vars.StretchPower); } },
      dirt_clod: { target: "enemy", play: (g, c, t) => { g.attack(t, c.vars.Damage); grow(g, c.vars.Grow); } },
      burrow: { target: "none", play: (g, c) => { g.block(c.vars.Block); dig(g, c.vars.Dig); } },
      segment_swipe: { target: "all", play(g, c) {
        shed(g, c.vars.Shed);
        for (let i = 0; i < c.vars.Repeat; i++) for (const e of g.alive()) g.attack(e, c.vars.Damage);
      } },
    },
  });
})();
