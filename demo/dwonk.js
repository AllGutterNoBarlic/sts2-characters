/* Dwonk in the demo: Wind Up (stages 0-5, kept between turns) multiplies his Dwonks; extra damage rolls on to the
   next enemy; getting hit (unblocked) knocks him back a stage once a turn; at the end of his turn he gains 1 Block per
   stage. His starter relic, Hammer Shell, winds him up 1 at the start of every turn. (Rules: the mod's WindUp.cs.) */
(function () {
  const MULT = [1, 2, 3, 5, 8, 12];
  const MAX = 5;
  const stage = g => g.s.wind;
  const mult = g => MULT[g.s.wind];

  function windUp(g, n) {
    const before = g.s.wind;
    g.s.wind = Math.min(MAX, g.s.wind + n);
    if (g.s.wind > before) g.pop(g.player, `Wind Up ${g.s.wind}`, "buff");
  }

  // One Dwonk: the hit times his stage, then the extra damage rolls on to the next enemy, and the next.
  function dwonk(g, target, base, opts = {}) {
    const r = g.attack(target, base, { mult: mult(g) * (opts.factor || 1), word: "DWONK" });
    let over = r.killed ? r.overkill : 0;
    while (over > 0) {
      const next = g.alive()[0];
      if (!next) break;
      const room = next.hp + next.block;
      const r2 = g.damage(next, over, { word: "dwonk" });
      g.log(`${over} extra damage carries on into <b>${next.name}</b>.`);
      over = r2.killed ? over - room : 0;
    }
    return r;
  }

  function afterDwonk(g, keep = 0) { g.s.wind = Math.min(g.s.wind, keep); }

  DEMO.register("dwonk", {
    hp: 75,
    deck: ["strike_dwonk", "strike_dwonk", "strike_dwonk", "strike_dwonk", "defend_dwonk", "defend_dwonk",
           "defend_dwonk", "defend_dwonk", "bonk", "heave"],
    extra: ["spin_to_win", "fore", "deep_breath", "beachcombing"],
    relic: { name: "Hammer Shell", icon: "data/dwonk/icons/hammer_shell.webp", text: "At the start of your turn, Wind Up 1." },
    howTo: `<b>How he plays:</b> cards pull the hammer back (<b>Wind Up</b>, up to 5, kept between turns). A <b>Dwonk</b> lets go:
            its damage is multiplied by 1x, 2x, 3x, 5x, 8x or 12x, and anything past what kills carries on into the next enemy.
            Unblocked hits knock him back a stage (once a turn), and each stage gives him 1 Block at the end of the turn.
            <span class="dim">Starter deck plus Spin to Win, Fore!, Deep Breath and Beachcombing.</span>`,

    init(g) { g.s.wind = 0; g.s.knocked = false; },
    startTurn(g) {
      g.s.knocked = false;
      windUp(g, 1);
      g.log("Hammer Shell: Wind Up 1.");
    },
    endTurn(g) {
      if (g.s.wind > 0) { g.block(g.s.wind); g.log(`His shell: +${g.s.wind} Block (1 per stage).`); }
    },
    afterHit(g, hit) {
      if (hit.unblocked > 0 && !g.s.knocked && g.s.wind > 0) {
        g.s.knocked = true;
        g.s.wind--;
        g.pop(g.player, "Knocked back!", "dmg");
        g.log(`The hit knocks his hammer forward: Wind Up ${g.s.wind}.`);
      }
    },
    status(g) {
      const pips = MULT.slice(1).map((m, i) => `<span class="d-pip${i < g.s.wind ? " on" : ""}" title="Stage ${i + 1}: ${m}x">${m}x</span>`).join("");
      return `<div class="d-meter"><span class="d-lbl">Wind Up <b>${g.s.wind}</b> · Dwonks deal <b>${mult(g)}x</b></span><div class="d-pips">${pips}</div></div>`;
    },
    canPlay(g, c) { return c.id === "spin_to_win" && g.s.wind === 0 ? "Needs at least 1 Wind Up" : true; },
    where(g, c) { return c.id === "spin_to_win" && c._back ? "hand" : null; },

    cards: {
      strike_dwonk: { target: "enemy", play: (g, c, t) => g.attack(t, c.vars.Damage) },
      defend_dwonk: { target: "none", play: (g, c) => g.block(c.vars.Block) },
      heave: { target: "none", play: (g, c) => { g.block(c.vars.Block); windUp(g, c.vars.WindUp); } },
      deep_breath: { target: "none", play: (g, c) => windUp(g, c.vars.WindUp) },
      bonk: { target: "enemy", play: (g, c, t) => { g.log(`Dwonk at ${mult(g)}x.`); dwonk(g, t, c.vars.Damage); afterDwonk(g); } },
      spin_to_win: { target: "all", play(g, c) {
        g.log(`Spin to Win at ${mult(g)}x.`);
        const m = mult(g);
        for (const e of g.alive()) g.attack(e, c.vars.Damage, { mult: m, word: "DWONK" });
        g.s.wind = Math.max(0, g.s.wind - 1);
        c._back = g.s.wind > 0;
        if (c._back) g.log("Wind Up left over: Spin to Win comes back to your hand.");
      } },
      fore: { target: "enemy", play(g, c, t) {
        const pin = g.alive().filter(e => e !== t).sort((a, b) => b.hp - a.hp)[0];
        const launch = t.maxHp;
        g.log(`Fore! at ${mult(g)}x.`);
        dwonk(g, t, c.vars.Damage);
        afterDwonk(g);
        if (pin && !pin.dead) { g.damage(pin, launch, { word: "FORE" }); g.log(`<b>${t.name}</b> flies into <b>${pin.name}</b> for ${launch}.`); }
      } },
      beachcombing: { target: "none", play(g, c) {
        const kinds = ["clam_shell", "conch_shell", "spiral_shell"];
        for (let i = 0; i < c.vars.Shells; i++) g.addToHand(kinds[Math.floor(Math.random() * 3)]);
        g.log(`Beachcombing: ${c.vars.Shells} Shells.`);
      } },
      clam_shell: { target: "none", play: (g, c) => g.block(c.vars.Block) },
      conch_shell: { target: "none", play: (g, c) => g.draw(c.vars.Cards) },
      spiral_shell: { target: "none", play: (g, c) => windUp(g, c.vars.WindUp) },
    },
  });
})();
