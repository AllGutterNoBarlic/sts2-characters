"""Builds the card lists for the site from the mods themselves: card classes (cost, type, rarity, numbers,
upgrades), the English card text, and the card art.

    python tools/build.py                  # every character
    python tools/build.py matchmeat        # just one: data/matchmeat/ (cards.json, art, cover) + characters.json

The site is one page (index.html) with a tab per character. To add a character, add an entry to CHARACTERS.
"""
import json, re, os, sys, glob, shutil
from collections import Counter
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CHARACTERS = {
    "matchmeat": dict(
        name="Matchmeat", accent="#ffb347",
        root="C:/_dev/Matchmeat", mod="Matchmeat", prefix="MATCHMEAT-",
        code=["MatchmeatCode/Cards/*.cs", "MatchmeatCode/Fire/Meat.cs"],
        # base classes: how to read (cost, type, rarity, starting numbers) from the constructor arguments
        bases={"MatchmeatCard": "card", "RawMeat": "card",
               "CookedMeat": "cooked",                    # (cost, type, target): made on the grill
               "FirePowerCard": "power"},                 # (cost, rarity, amount=1)
        exhaust_bases=["RawMeat"], special_bases=["RawMeat", "CookedMeat"], special_classes=[],
        raw_bases=["RawMeat"],
        perfect_when_upgraded=True,                       # cooked meat's + version is its Perfect version
        lede='A walking matchstick who runs a grill. Soak enemies in <b>Fuel</b> and <b>Light It Up</b> to set them '
             'burning. Raw meat goes on the <b>Grill</b>, cooks for a set number of turns and comes to your hand by '
             "itself. While you have <b>Chef's Kiss</b>, it comes off <b>Perfect</b>.",
        made=["Off the grill", "Raw meat cooks on the Grill and comes to your hand when it's done. Light It Up and FlambÃ© speed it up."],
        chip="Meat", upgraded_note="For cooked meat, the upgraded version is the Perfect one.",
        version="Friends preview, v0.10.3", cover="C:/_dev/Matchmeat/workshop/image.png",
    ),
    "gardener": dict(
        name="The Gardener", accent="#a7d46f",
        root="C:/_dev/MrAshgrove", mod="Ashgrove", prefix="ASHGROVE-",
        code=["AshgroveCode/Cards/*.cs", "AshgroveCode/Garden/Garden.cs"],
        bases={"AshgroveCard": "card", "SeedCard": "seed"},   # seed: (plant cost, harvest cost, type, rarity, target)
        special_bases=["SeedCard"],
        lede='A kind old gentleman who tends a lovely <b>garden</b>. His plants are not kind. '
             'Play a seed to plant it in one of his pots. It grows every turn, and once it\'s ripe you '
             '<b>harvest</b> it for the effect shown in grey.',
        made=["Grown in the garden", ""],
        chip="Seeds", upgraded_note="",
        version="v1.0.1", cover="C:/_dev/MrAshgrove/workshop/image.png",
    ),
    "wormman": dict(
        name="Wormman", accent="#f08aa6",
        root="C:/_dev/SlayTheWorm", mod="Wormman", prefix="WORMMAN-",
        code=["WormmanCode/Cards/*.cs"],
        bases={"WormmanCard": "card"},
        lede="A worm who broke out of the Spire's prison with a homemade <b>shiv</b>. He stretches, snaps back and digs.",
        made=["Made during fights", ""],
        chip="", upgraded_note="",
        version="v1.1.2", cover="C:/_dev/SlayTheWorm/workshop/image.png",
    ),
    "dwonk": dict(
        name="Dwonk the Bonker", accent="#7fa7d4",
        root="C:/_dev/Dwonk", mod="Dwonk", prefix="DWONK-",
        code=["DwonkCode/Cards/*.cs"],
        bases={"DwonkCard": "card", "WindPowerCard": "power", "ShellCard": "shell"},   # shell: () a free token
        special_classes=["Bonk", "Clonk", "TheDwonk", "HomeWrecker", "BellRinger", "SeismicBonk", "SpinToWin",
                         "Fore", "WhackAMole", "EvictionNotice"],
        lede='A tiny hermit crab who lives in a hammer far too big for him. Cards pull the hammer back (<b>Wind Up</b>, '
             'kept between turns); a <b>Dwonk</b> lets go for one enormous hit, multiplied by how far back it was. '
             'Getting hit knocks it forward again.',
        made=["Picked up on the beach", "Shells come from Beachcombing and Tide Comes In: free, single use."],
        chip="Dwonks", upgraded_note="",
        version="Friends preview, v0.1.1", cover="C:/_dev/Dwonk/art_src/site_cover.png",
        placeholder_cover=("#7fa7d4", "DWONK"),
    ),
}

VARNAME = {'DamageVar': 'Damage', 'BlockVar': 'Block', 'CardsVar': 'Cards', 'EnergyVar': 'Energy', 'HealVar': 'Heal'}


def snake(n):
    return re.sub(r'(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])', '_', n).upper()


def read_cards(cfg):
    loc = json.load(open(f"{cfg['root']}/{cfg['mod']}/localization/eng/cards.json", encoding='utf-8-sig'))
    src = ''
    for pat in cfg['code']:
        for f in sorted(glob.glob(f"{cfg['root']}/{pat}")):
            src += '\n' + open(f, encoding='utf-8').read()
    heads = list(re.finditer(r'public sealed class (\w+)\(\)\s*:\s*(\w+)(?:<([\w.]+)>)?(?:\(([^)]*)\))?', src))
    cards, missing = [], []
    for i, m in enumerate(heads):
        name, base, _generic, args = m.groups()
        kind = cfg['bases'].get(base)
        if not kind: continue
        body = src[m.end(): heads[i + 1].start() if i + 1 < len(heads) else len(src)]
        body = re.split(r'\npublic (?:abstract |static )?(?:sealed )?class ', body)[0]
        a = [x.strip() for x in (args or '').split(',')]
        if kind == 'power':
            cost, ctype, rarity, vars_ = int(a[0]), 'Power', a[1].split('.')[-1], {'Amount': int(a[2]) if len(a) > 2 else 1}
        elif kind == 'seed':
            cost, ctype, rarity, vars_ = int(a[0]), a[2].split('.')[-1], a[3].split('.')[-1], {}
        elif kind == 'shell':
            cost, ctype, rarity, vars_ = 0, 'Skill', 'Token', {}
        elif kind == 'cooked':
            cost, ctype, rarity, vars_ = int(a[0]), a[1].split('.')[-1], 'Token', {}
        else:
            cost, ctype, rarity, vars_ = int(a[0]), a[1].split('.')[-1], a[2].split('.')[-1], {}
        consts = {k: int(n) for k, n in re.findall(r'const int (\w+) = (-?\d+);', body)}
        num = lambda t: int(t) if re.fullmatch(r'-?\d+', t) else consts.get(t)
        for v in re.finditer(r'new (?:[\w.]+\.)?(\w+)Var(?:<(\w+)>)?\(\s*(?:"(\w+)"\s*,\s*)?(-?\w+)', body):
            k, gen, nm, n = v.groups()
            if num(n) is not None: vars_[nm or gen or VARNAME.get(k + 'Var', k)] = num(n)
        kws = ['Exhaust'] if base in cfg.get('exhaust_bases', []) or kind == 'shell' else []
        km = re.search(r'CanonicalKeywords\s*=>\s*\[([^\]]*)\]', body)
        if km: kws += re.findall(r'CardKeyword\.(\w+)', km.group(1))
        up = dict(vars={}, cost=0, add=[], rem=[])
        um = re.search(r'OnUpgrade\(\)\s*(?:=>([^;]*;)|\{(.*?)\n?\s*\})', body, re.S)
        if um:
            ub = um.group(1) or um.group(2)
            for v in re.finditer(r'DynamicVars(?:\.(\w+)|\[(?:"(\w+)"|nameof\((\w+)\))\])\.UpgradeValueBy\((-?\w+)\)', ub):
                k = v.group(1) or v.group(2) or v.group(3)
                up['vars'][{'Strength': 'StrengthPower', 'Weak': 'WeakPower', 'Vulnerable': 'VulnerablePower'}.get(k, k)] = num(v.group(4)) or 0
            c = re.search(r'EnergyCost\.UpgradeBy\((-?\d+)\)', ub)
            if c: up['cost'] = int(c.group(1))
            up['add'] = re.findall(r'AddKeyword\(CardKeyword\.(\w+)\)', ub)
            up['rem'] = re.findall(r'RemoveKeyword\(CardKeyword\.(\w+)\)', ub)
        cid = cfg['prefix'] + snake(name)
        if cid + '.title' not in loc:
            missing.append(cid); continue
        cards.append(dict(cls=name, title=loc[cid + '.title'], desc=loc[cid + '.description'], cost=cost, type=ctype,
                          rarity=rarity, raw=base in cfg.get('raw_bases', []), made=rarity == 'Token',
                          special=base in cfg.get('special_bases', []) or name in cfg.get('special_classes', []),
                          vars=vars_, kws=kws, up=up, art=snake(name).lower(),
                          x=bool(re.search(r'HasEnergyCostX\s*=>\s*true', body))))
    if missing: print('  no text for', missing)
    return cards


def bb(s):
    s = s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    s = re.sub(r'\[gold\](.*?)\[/gold\]', r'<b class="kw">\1</b>', s, flags=re.S)
    s = re.sub(r'\[blue\](.*?)\[/blue\]', r'<b class="num">\1</b>', s, flags=re.S)
    s = re.sub(r'\[color=#[0-9a-fA-F]+\](.*?)\[/color\]', r'<span class="dim">\1</span>', s, flags=re.S)
    s = re.sub(r'\[/?[a-z]+(=[^\]]*)?\]', '', s)
    return s.replace('\n', '<br>')


def resolve(cfg, c, up, unresolved):
    vals = dict(c['vars'])
    if up:
        for k, d in c['up']['vars'].items(): vals[k] = vals.get(k, 0) + d
    vals['Perfect'] = 1 if (up and c['made'] and cfg.get('perfect_when_upgraded')) else 0
    vals.setdefault('Ripe', 0)

    def var(k):
        if k not in vals: unresolved.add((c['cls'], k)); return 0
        return vals[k]
    s = c['desc']
    s = re.sub(r'\{(\w+):plural:([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if var(m.group(1)) == 1 else m.group(3), s)
    s = re.sub(r'\{(\w+):energyIcons\(\)\}', lambda m: '\x01' * var(m.group(1)), s)
    s = re.sub(r'\{(\w+):diff\(\)\}', lambda m: (f'\x02{var(m.group(1))}\x03' if up and m.group(1) in c['up']['vars']
                                                 else f'\x04{var(m.group(1))}\x05'), s)
    s = re.sub(r'\{(\w+)\}', lambda m: str(var(m.group(1))), s)
    # conditions last: their text holds numbers of its own
    s = re.sub(r'\{(\w+):cond:>0\?([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if var(m.group(1)) > 0 else m.group(3), s)
    s = re.sub(r'\{(\w+):cond:([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if var(m.group(1)) else m.group(3), s)
    kws = [k for k in c['kws'] if not (up and k in c['up']['rem'])] + (c['up']['add'] if up else [])
    html = bb(s).replace('\x01', '<i class="en"></i>').replace('\x02', '<b class="upv">').replace('\x03', '</b>') \
                .replace('\x04', '<b class="v">').replace('\x05', '</b>')
    lines = [f'<b class="kw">{k}.</b>' for k in kws if k in ('Innate', 'Retain', 'Ethereal')] + [html] + \
            [f'<b class="kw">{k}.</b>' for k in kws if k == 'Exhaust']
    return dict(text='<br>'.join(lines), cost='X' if c.get('x') else max(c['cost'] + (c['up']['cost'] if up else 0), 0))


RENDERS = os.path.join(SITE, '_renders')     # the game's own drawings of each card (not committed: see below)


def render_box(key):
    """One crop for all of a character's renders: everything any card draws (the cost orb and the banner's ends stick
    out past the frame), plus a few pixels."""
    box = None
    for f in glob.glob(os.path.join(RENDERS, key, '*.png')):
        b = Image.open(f).getchannel('A').getbbox()
        if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    return None if box is None else (box[0] - 4, box[1] - 4, box[2] + 4, box[3] + 4)


def card_images(cfg, key, c, out_dir, box):
    """The card as the game draws it (frame, banner, cost, fonts), base and upgraded, from _renders/<key>/: PNGs saved
    by Wormman's debug "rendercards" command (tools/bridge.py rendercards <PREFIX> <folder> 2). None if not rendered."""
    if box is None: return None, None
    found = []
    for suffix in ('', '_plus'):
        src = os.path.join(RENDERS, key, f"{cfg['prefix']}{snake(c['cls']).upper()}{suffix}.png")
        if not os.path.exists(src): found.append(None); continue
        im = Image.open(src).crop(box)
        im = im.resize((CARD_W, round(im.height * CARD_W / im.width)), Image.LANCZOS)
        name = f"{c['art']}{suffix}.webp"
        im.save(os.path.join(out_dir, 'cards', name), quality=86, method=4)
        found.append(f"data/{key}/cards/{name}")
    return found[0], found[1]


CARD_W = 420


def build(key):
    cfg = CHARACTERS[key]
    out_dir = os.path.join(SITE, 'data', key)
    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(os.path.join(out_dir, 'art'))
    os.makedirs(os.path.join(out_dir, 'cards'))
    box = render_box(key)
    cards, unresolved, out = read_cards(cfg), set(), []
    for c in cards:
        upgradable = any(c['up'][k] for k in ('vars', 'cost', 'add', 'rem'))
        art = f"{cfg['root']}/{cfg['mod']}/images/card_portraits/big/{c['art']}.png"
        has_art = os.path.exists(art)
        if has_art:
            Image.open(art).convert('RGB').resize((500, 380), Image.LANCZOS).save(f"{out_dir}/art/{c['art']}.webp", quality=82)
        else:
            print('  no art for', c['cls'])
        img, img_up = card_images(cfg, key, c, out_dir, box)
        if box is not None and img is None: print('  no render for', c['cls'])
        out.append(dict(img=img, imgUp=img_up, id=c['art'], vars=c['vars'], upVars=c['up']['vars'], kws=c['kws'], x=c.get('x', False),
                        name=c['title'], type=c['type'], rarity=c['rarity'], raw=c['raw'], made=c['made'],
                        special=c['special'], art=f"data/{key}/art/{c['art']}.webp" if has_art else None,
                        base=resolve(cfg, c, False, unresolved),
                        up=resolve(cfg, c, True, unresolved) if upgradable else None, costUp=c['up']['cost'] != 0))
    unresolved = {u for u in unresolved if u[1] not in ('Perfect', 'Ripe')}
    if unresolved: print('  numbers not found:', sorted(unresolved))
    json.dump(out, open(f'{out_dir}/cards.json', 'w', encoding='utf-8'), ensure_ascii=False)
    from extras import build_extras
    ex = build_extras(cfg, key, out_dir)
    json.dump(ex, open(f'{out_dir}/extras.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print('  extras:', {k: len(v) for k, v in ex.items()})
    if os.path.exists(cfg['cover']):
        Image.open(cfg['cover']).convert('RGB').resize((480, 480), Image.LANCZOS).save(f'{out_dir}/cover.webp', quality=82)
    else:      # (no art yet: a plain disc with the name on it)
        from PIL import ImageDraw, ImageFont
        colour, word = cfg['placeholder_cover']
        im = Image.new('RGB', (480, 480), '#1d1714')
        d = ImageDraw.Draw(im)
        d.ellipse((24, 24, 456, 456), fill=colour)
        try: font = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 92)
        except OSError: font = ImageFont.load_default()
        d.text((240, 240), word, fill='#1d1714', font=font, anchor='mm')
        im.save(f'{out_dir}/cover.webp', quality=88)
    combat = sorted(glob.glob(f"{cfg['root']}/{cfg['mod']}/images/char/*combat*.png"))
    if combat:      # (his picture in fights, for the demo)
        im = Image.open(combat[0]).convert('RGBA'); im.thumbnail((360, 360), Image.LANCZOS); im.save(f'{out_dir}/combat.webp', quality=88)
    print(key, len(out), 'cards', dict(Counter(c['rarity'] for c in out)))
    return dict(key=key, name=cfg['name'], accent=cfg['accent'], lede=cfg['lede'], made=cfg['made'], chip=cfg['chip'],
                upgradedNote=cfg['upgraded_note'], version=cfg['version'], cover=f'data/{key}/cover.webp', count=len(out),
                combat=f'data/{key}/combat.webp' if combat else None)


def build_site(keys):
    path = os.path.join(SITE, 'characters.json')
    old = {c['key']: c for c in json.load(open(path, encoding='utf-8'))} if os.path.exists(path) else {}
    chars = [build(k) if k in keys else old[k] for k in CHARACTERS if k in keys or k in old]
    json.dump(chars, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    build_site(sys.argv[1:] or list(CHARACTERS))
