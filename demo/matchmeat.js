/* Matchmeat in the demo: Fuel on enemies does nothing until it's lit. Light It Up: each enemy takes its Fuel as damage
   and the Fuel becomes Burn; the grill cooks 1 more. Fuel added to a Burning enemy flares up instead (its Burn hits
   right away, then the Burn grows). Burn hits at the start of the enemy's turn, ignoring Block, then goes down by 1.
   Raw meat goes on the grill (a small effect, then it's exhausted); it cooks only when a card cooks it (Light It Up,
   Flambe, Turn Up the Heat: 1 each; v0.10.3, it used to cook every turn too) and comes to his hand when it has cooked
   enough. While he has Chef's Kiss it comes off Perfect (the cooked card's upgraded numbers plus its Perfect bonus);
   Chef's Kiss goes down by 1 at the end of his turn. A card makes each enemy flare up at most once. His starter relic, Chef's Hat, gives 2 at the start of the fight, and every
   Burning enemy that dies gives 1 more. (Rules: the mod's Fire/Fire.cs, Fire/Meat.cs, Cards/*.cs, Relics/FireRelics.cs.)
   Simplified: no allies, so the cooked meats that can feed "you or an ally" just feed him; Burn ticks on each enemy
   just before it acts (the game ticks every enemy at the start of their side's turn: same result here); the relic's
   2 Chef's Kiss is written here (relic numbers aren't in cards.json); a Perfect meat shows as "Name+" with its upgraded
   text; the grill's own rules that only other cards use (Flip, Rest the Meat, Slow Roast...) are left out. */
(function () {
  const START_KISS = 2;                                         // Chef's Hat (StrikeAnywhereMatches: Kiss 2)
  const COOKS = { raw_sausage: "sausage", raw_kebab: "kebab" }; // what each raw meat in the demo cooks into

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fuel = (g, e) => g.has(e, "Fuel");
  const burn = (g, e) => g.has(e, "Burn");
  // the cook time and the cooked name, read from the raw card's text ("Cooks into Sausage. Done after 1 cook.")
  const doneAfter = c => Number((/Done after (\d+) (?:cook|turn)/.exec(c.def.base.text) || [])[1]) || 1;
  const cookedName = c => (/Cooks into<\/b> <b class="kw">([^<]+)</.exec(c.def.base.text) || [])[1] || COOKS[c.id];

  function gainKiss(g, n) {
    if (n <= 0) return;
    g.s.kiss += n;
    g.pop(g.player, `+${n} Chef's Kiss`, "buff");
  }

  // A Burning enemy that dies gives a Chef's Kiss (BurnPower.AfterDamageReceived). Checked after anything that hurts.
  function payKisses(g) {
    for (const e of g.enemies)
      if (e.dead && burn(g, e) > 0 && !e._kissed) {
        e._kissed = true;
        gainKiss(g, 1);
        g.log(`<b>${esc(e.name)}</b> burned down: +1 Chef's Kiss.`);
      }
  }

  // Flare-up: its Burn hits now (ignores Block), then the Burn grows.
  function flare(g, e, add) {
    const b = burn(g, e);
    if (!b || e.dead) return;
    g.log(`<b>${esc(e.name)}</b> flares up for ${b}.`);
    g.damage(e, b, { pierce: true, word: "FLARE-UP" });
    if (!e.dead) g.power(e, "Burn", add);
    payKisses(g);
  }

  // Add Fuel; on a Burning enemy it flares up instead.
  function addFuel(g, e, n) {
    if (!e || e.dead || n <= 0) return;
    if (burn(g, e) > 0) flare(g, e, n);
    else g.power(e, "Fuel", n);
  }

  // One enemy's Fuel becomes Burn; with flash (Light It Up) it first takes its Fuel as damage.
  function ignite(g, e, flash) {
    const n = fuel(g, e);
    if (!n || e.dead) return;
    delete e.powers.Fuel;
    if (flash) g.damage(e, n, { word: "WHOOSH" });
    if (!e.dead) g.power(e, "Burn", n);
  }

  // ---------------------------------------------------------------- the grill
  function putOnGrill(g, c) {
    g.s.grill.push({ raw: c, cooked: COOKS[c.id], name: cookedName(c), turns: 0, need: doneAfter(c) });
    g.log(`${esc(c.name)} goes on the grill: done in ${doneAfter(c)}.`);
  }

  // Take a meat off the grill, into his hand: Perfect if he has Chef's Kiss. keep: served at the end of his turn, so
  // it stays in hand for next turn.
  function serve(g, m, keep) {
    payKisses(g);
    g.s.grill.splice(g.s.grill.indexOf(m), 1);
    const perfect = g.s.kiss > 0;
    const c = g.addToHand(m.cooked);
    if (perfect) {
      for (const [k, v] of Object.entries(c.def.upVars || {})) c.vars[k] = (c.vars[k] || 0) + v;
      if (c.def.up && c.def.up.text) c.text = c.def.up.text;
      c.name += "+";
      c.perfect = true;
    }
    if (keep) c.retainOnce = true;
    g.pop(g.player, perfect ? `Perfect ${c.def.name}!` : c.def.name, perfect ? "word" : "buff", perfect ? 1 : undefined);
    g.log(`${esc(c.def.name)} comes off the grill${perfect ? ", <b>Perfect</b>" : ""}.`);
  }

  function cookMore(g, n, keep = false) {
    for (const m of g.s.grill) m.turns += n;
    for (const m of g.s.grill.filter(m => m.turns >= m.need)) serve(g, m, keep);
  }

  function lightItUp(g) {
    for (const e of g.alive()) ignite(g, e, true);
    payKisses(g);
    cookMore(g, 1);
  }


  DEMO.register("matchmeat", {
    hp: 72,
    deck: ["strike_matchmeat", "strike_matchmeat", "strike_matchmeat", "turn_up_the_heat", "defend_matchmeat",
           "defend_matchmeat", "defend_matchmeat", "douse", "raw_sausage", "light_it_up"],
    extra: ["raw_kebab", "kindling", "grease_fire", "flambe"],
    relic: { name: "Chef's Hat", icon: "data/matchmeat/icons/strike_anywhere_matches.webp",
             text: `Start each combat with ${START_KISS} Chef's Kiss. Gain 1 when a Burning enemy dies.` },
    howTo: `<b>How he plays:</b> soak enemies in <b>Fuel</b> (it does nothing on its own), then <b>Light It Up</b>: each
            enemy takes its Fuel as damage and starts to <b>Burn</b> for that much, 1 less each turn, and Fuel added to a
            Burning enemy <b>flares up</b> (its Burn hits now and grows).
            Raw meat goes on the <b>Grill</b> and cooks only when a card cooks it (<b>Light It Up</b>, <b>Turn Up the
            Heat</b>: 1 each), then comes to your hand when it's done.
            While he has <b>Chef's Kiss</b> (2 to start, 1 more for every Burning enemy that dies, 1 less each turn) it
            comes off <b>Perfect</b>: upgraded, with a bonus.
            <span class="dim">Starter deck plus Raw Kebab, Kindling, Grease Fire and Flambé.</span>`,

    init(g) { g.s.kiss = 0; g.s.grill = []; },
    startTurn(g) {
      if (g.turn === 1) { gainKiss(g, START_KISS); g.log(`Chef's Hat: ${START_KISS} Chef's Kiss.`); }
    },
    endTurn(g) {
      if (g.s.kiss > 0) { g.s.kiss--; g.log(`Chef's Kiss goes down to ${g.s.kiss}.`); }
    },
    enemyTurnStart(g, e) {
      const b = burn(g, e);
      if (!b) return;
      g.log(`<b>${esc(e.name)}</b> burns for ${b}.`);
      g.damage(e, b, { pierce: true, word: "BURN" });
      if (!e.dead) g.power(e, "Burn", -1);
      payKisses(g);
    },
    afterPlay(g) { payKisses(g); },
    status(g) {
      const k = g.s.kiss;
      const meats = g.s.grill.map(m => {
        const left = Math.max(1, m.need - m.turns), perfect = k > 0;
        return `<span class="d-pip${perfect ? " on" : ""}" title="${esc(m.name)}: done after ${left} more ${left === 1 ? "cook" : "cooks"}${perfect ? ", Perfect while you have Chef's Kiss" : ""}">${esc(m.name)} · ${left}</span>`;
      }).join("") || '<span class="d-pip">Grill empty</span>';
      return `<div class="d-meter"><span class="d-lbl">Chef's Kiss <b>${k}</b> · meat comes off <b>${k > 0 ? "Perfect" : "plain"}</b></span><div class="d-pips">${meats}</div></div>`;
    },
    enemyStatus(g, e) {
      const f = fuel(g, e), b = burn(g, e), out = [];
      if (f) out.push(`Lit: ${f} damage, then Burn ${f}`);
      if (b) out.push(`Burns for ${b} on its turn`);
      return out.length ? `<span class="dim">${out.join(" · ")}</span>` : "";
    },

    cards: {
      strike_matchmeat: { target: "enemy", play: (g, c, t) => g.attack(t, c.vars.Damage) },
      defend_matchmeat: { target: "none", play: (g, c) => g.block(c.vars.Block) },
      douse: { target: "enemy", play: (g, c, t) => addFuel(g, t, c.vars.Fuel) },
      light_it_up: { target: "none", play: g => lightItUp(g) },
      turn_up_the_heat: { target: "none", play(g, c) { cookMore(g, c.vars.Cook); g.draw(c.vars.Cards); } },
      kindling: { target: "all", play(g, c) {
        for (const e of g.alive()) addFuel(g, e, c.vars.Fuel);
        gainKiss(g, c.vars.Kiss);
      } },
      grease_fire: { target: "all", play(g, c) {
        for (const e of g.alive()) g.attack(e, c.vars.Damage);
        payKisses(g);
        for (const e of g.alive()) if (burn(g, e)) flare(g, e, c.vars.Flare);
      } },
      flambe: { target: "enemy", play(g, c, t) {
        g.attack(t, c.vars.Damage);
        payKisses(g);
        ignite(g, t, false);
        cookMore(g, 1);
      } },

      // raw meats: onto the grill, then their small effect (on a random enemy: they aren't aimed)
      raw_sausage: { target: "none", play(g, c) { putOnGrill(g, c); addFuel(g, g.randomEnemy(), c.vars.Fuel); } },
      raw_kebab: { target: "none", play(g, c) { putOnGrill(g, c); const t = g.randomEnemy(); if (t) g.attack(t, c.vars.Damage); } },

      // cooked meats (Perfect: upgraded numbers, already in c.vars, plus the bonus)
      sausage: { target: "enemy", play(g, c, t) {
        g.attack(t, c.vars.Damage);
        payKisses(g);
        if (c.perfect && !t.dead) flare(g, t, 1);
      } },
      kebab: { target: "enemy", play(g, c, t) {
        const n = c.vars.Repeat + (c.perfect ? 1 : 0);
        for (let i = 0; i < n && !t.dead; i++) g.attack(t, c.vars.Damage);
      } },
    },
  });
})();
