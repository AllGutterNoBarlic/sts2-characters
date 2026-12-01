"""Promo images for the Workshop pages: each character's mechanics explained with his real cards (as the game draws them,
from data/<key>/cards/, made by build.py), plus a strip of standout cards. Laid out as HTML and photographed by headless
Edge, saved to promo/<key>/ (JPGs, so Steam's [img] tag can show them; the site hosts them).

    python tools/promo.py              # every character
    python tools/promo.py matchmeat    # just one
"""
import os, sys, subprocess, html, json
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
W, H = 1200, 630

# Each panel: a title, a line or two in plain words, and the cards in the order you'd play them (an arrow between each;
# "+" after an id shows the upgraded / Perfect version). Words in *stars* are highlighted.
PROMOS = {
    "matchmeat": dict(name="Matchmeat", accent="#ffb347", panels=[
        ("Soak them. Light them.", "*Fuel* does nothing on its own. *Light It Up* turns every enemy's Fuel into damage and sets them *Burning*.",
         ["douse", "light_it_up", "backdraft"]),
        ("Cook on the Grill", "Raw meat goes on the *Grill* in front of him. Cards cook it, and once it's done it comes back to your hand as a meal.",
         ["raw_steak", "turn_up_the_heat", "steak"]),
        ("Chef's Kiss", "While you have *Chef's Kiss*, meat comes off the grill *Perfect*: upgraded, with a bonus. Feed it to a friend in co-op.",
         ["rest_the_meat", "raw_ribs", "ribs+"]),
    ], strip=["grease_fire", "flambe", "inferno", "head_strike", "phoenix"]),
    "wormman": dict(name="Wormman", accent="#f08aa6", panels=[
        ("Stretch, then snap back", "*Stretch* makes every hit land harder. At the end of your turn he snaps back, and the Stretch turns into *Block*.",
         ["squirm", "lunge", "snap_back"]),
        ("One homemade Shiv", "Throw it and it sticks. The enemy *bleeds* more every turn. *Pull it out* for one big hit, and *Sharpen* it for the rest of the run.",
         ["homemade_shiv", "pull_it_out", "sharpen"]),
        ("Grow long, cut loose", "He *grows* longer as the fight goes on. *Shed* pieces of himself to pay for big plays, or *dig* underground and burst out.",
         ["eat_dirt", "cut_in_half", "burrow"]),
    ], strip=["full_extension", "cut_loose", "prison_riot", "twist_the_knife", "infinite_noodle"]),
    "gardener": dict(name="The Gardener", accent="#a7d46f", panels=[
        ("Plant a seed", "Seed cards aren't played, they're *planted* in the pots above his head. Every turn they *grow*.",
         ["blackthorn", "a_spot_of_tea", "there_there"]),
        ("Harvest when it's ripe", "Every turn you get a free *Harvest*. Pick early for a small effect now, or wait for a big one. Grown 3 times, a plant *blooms*.",
         ["harvest", "hemlock", "cultivate"]),
        ("Mind the neighbours", "Where you plant matters. Plants feed on, poison, strangle and protect the plants next to them.",
         ["mistletoe", "bindweed", "pitcher_plant"]),
    ], strip=["corpse_flower", "strangler_fig", "cordyceps", "feast", "quiet_menace"]),
    "dwonk": dict(name="Dwonk the Bonker", accent="#7fa7d4", panels=[
        ("Wind it up", "Haul the hammer back a stage at a time with *Wind Up*. It stays wound between turns, but big hits can knock it back.",
         ["heave", "backswing", "dig_in"]),
        ("DWONK!", "Let go for one enormous hit, *multiplied* by how far back it was. Extra damage carries on into the next enemy.",
         ["bonk", "the_dwonk", "fore"]),
        ("Shells and silliness", "Little free *Shells* wash up in your hand. And there's Spin to Win, a teacup to live in, and a housewarming cake.",
         ["beachcombing", "tiny_shell", "housewarming"]),
    ], strip=["spin_to_win", "seismic_bonk", "eviction_notice", "crab_rave", "overwind"]),
}

CSS = """
@font-face { font-family: 'Alfa Slab One'; font-weight: 400; src: url('%(fonts)s/AlfaSlabOne-400.woff2'); }
@font-face { font-family: Kreon; font-weight: 400; src: url('%(fonts)s/Kreon-400.woff2'); }
@font-face { font-family: Kreon; font-weight: 700; src: url('%(fonts)s/Kreon-700.woff2'); }
* { box-sizing: border-box; }
html, body { margin: 0; width: %(w)dpx; height: %(h)dpx; overflow: hidden; }
body { font-family: Kreon, Georgia, serif; color: #f6efe6;
       background: radial-gradient(ellipse 70%% 90%% at 78%% 55%%, color-mix(in srgb, var(--a) 34%%, #1a1310) 0%%, #120d0b 70%%),
                   #120d0b; position: relative; }
body::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 0 6px color-mix(in srgb, var(--a) 70%%, #000), inset 0 0 120px #000c; pointer-events: none; }
.text { position: absolute; left: 52px; top: 0; bottom: 0; width: 378px; display: flex; flex-direction: column; justify-content: center; }
.kick { font: 700 22px Kreon; letter-spacing: .14em; text-transform: uppercase; color: var(--a); margin-bottom: 14px; }
h1 { font: 400 52px/1.04 'Alfa Slab One', Georgia; margin: 0 0 22px; text-shadow: 0 3px 0 #000a; }
p { font-size: 26px; line-height: 1.3; margin: 0; color: #eadfd2; }
p b { color: #ffd36a; }
.cards { position: absolute; right: 22px; top: 0; bottom: 0; width: 726px; display: flex; align-items: center; justify-content: center; gap: 4px; }
.cards img { height: 302px; filter: drop-shadow(0 14px 18px #000c); }
.arrow { font: 400 54px 'Alfa Slab One'; color: var(--a); text-shadow: 0 3px 0 #000; margin: 0 -6px; z-index: 2; }
.strip { position: absolute; left: 0; right: 0; top: 150px; display: flex; justify-content: center; }
.strip img { height: 360px; margin: 0 -18px; filter: drop-shadow(0 14px 18px #000c); }
.strip img:nth-child(1) { transform: rotate(-9deg) translateY(30px); } .strip img:nth-child(2) { transform: rotate(-4deg) translateY(8px); }
.strip img:nth-child(4) { transform: rotate(4deg) translateY(8px); } .strip img:nth-child(5) { transform: rotate(9deg) translateY(30px); }
.strip img:nth-child(3) { z-index: 2; }
.head { position: absolute; top: 34px; left: 0; right: 0; text-align: center; }
.head h1 { font-size: 46px; margin: 0; } .head .kick { margin: 0 0 6px; }
""" % dict(w=W, h=H, fonts='file:///' + os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts').replace('\\', '/'))


def card_src(key, cid):
    up = cid.endswith('+')
    path = os.path.join(SITE, 'data', key, 'cards', f"{cid.rstrip('+')}{'_plus' if up else ''}.webp")
    if not os.path.exists(path): raise SystemExit(f"no card image {path}")
    return 'file:///' + path.replace('\\', '/')


def words(s):
    out = html.escape(s)
    parts = out.split('*')
    return ''.join(f'<b>{p}</b>' if i % 2 else p for i, p in enumerate(parts))


def page(cfg, body):
    return f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><body style="--a:{cfg["accent"]}">{body}</body>'


def shoot(html_text, out_jpg):
    tmp = out_jpg[:-4] + '.html'
    open(tmp, 'w', encoding='utf-8').write(html_text)
    png = out_jpg[:-4] + '.png'
    subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
                    '--virtual-time-budget=6000', f'--window-size={W},{H}', '--force-device-scale-factor=1',
                    f'--screenshot={png}', 'file:///' + tmp.replace('\\', '/')], check=True, capture_output=True, timeout=120)
    Image.open(png).convert('RGB').crop((0, 0, W, H)).save(out_jpg, quality=90, optimize=True)
    os.remove(png); os.remove(tmp)


def build(key):
    cfg = PROMOS[key]
    out = os.path.join(SITE, 'promo', key)
    os.makedirs(out, exist_ok=True)
    n = len(cfg['panels'])
    for i, (title, text, cards) in enumerate(cfg['panels'], 1):
        imgs = '<span class="arrow">›</span>'.join(f'<img src="{card_src(key, c)}">' for c in cards)
        body = (f'<div class="text"><div class="kick">How he plays · {i}/{n}</div><h1>{html.escape(title)}</h1>'
                f'<p>{words(text)}</p></div><div class="cards">{imgs}</div>')
        shoot(page(cfg, body), os.path.join(out, f'{i}.jpg'))
    imgs = ''.join(f'<img src="{card_src(key, c)}">' for c in cfg['strip'])
    body = f'<div class="head"><div class="kick">{html.escape(cfg["name"])}</div><h1>A few of his cards</h1></div><div class="strip">{imgs}</div>'
    shoot(page(cfg, body), os.path.join(out, 'cards.jpg'))
    # (for the site's How he plays view: each picture with its words, as alt text)
    panels = [dict(img=f'promo/{key}/{i}.jpg', title=t, text=x.replace('*', '')) for i, (t, x, _) in enumerate(cfg['panels'], 1)]
    panels.append(dict(img=f'promo/{key}/cards.jpg', title='A few of his cards',
                       text='Five of his cards: ' + ', '.join(cfg['strip']).replace('_', ' ') + '.'))
    json.dump(panels, open(os.path.join(out, 'promo.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(key, 'done:', sorted(os.listdir(out)))


if __name__ == '__main__':
    for k in sys.argv[1:] or list(PROMOS):
        build(k)
