"""Builds a character's card page for the site from the mod itself: card classes (cost, type, rarity, numbers,
upgrades), the English card text, and the card art.

    python tools/build.py matchmeat        # writes matchmeat/index.html, cards.json and art/*.webp

To add a character, add an entry to CHARACTERS (and a row on the front page, index.html).
"""
import json, re, os, sys, glob, shutil
from collections import Counter
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CHARACTERS = {
    "matchmeat": dict(
        name="Matchmeat",
        root="C:/_dev/Matchmeat", mod="Matchmeat", prefix="MATCHMEAT-",
        code=["MatchmeatCode/Cards/*.cs", "MatchmeatCode/Fire/Meat.cs"],
        # base classes: how to read (cost, type, rarity, starting vars) from the constructor arguments
        bases={
            "MatchmeatCard": "card", "RawMeat": "card",
            "CookedMeat": "cooked",                       # (cost, type, target): made on the grill
            "FirePowerCard": "power",                     # (cost, rarity, amount=1)
        },
        exhaust_bases=["RawMeat"], raw_bases=["RawMeat"], made_bases=["CookedMeat"], made_classes=["Charcoal"],
        perfect_when_upgraded=True,                       # cooked meat's + version is its Perfect version
        lede='A walking matchstick who runs a grill. Soak enemies in <b>Fuel</b>, put meat on the <b>Grill</b>, '
             'and pick your moment to <b>Light It Up</b>: every enemy burns, and the meat comes off cooked. '
             "Time it right and it's <b>Perfect</b>.",
        hero="light_it_up",
        made_section=("Off the grill", "Cooked meat comes to your hand after Light It Up. Meat left too long turns into Charcoal."),
        footer="Card text and numbers are taken straight from the mod. Turn on <b>Upgraded</b> to see each card's + version; for cooked meat, that's the Perfect version.",
        version="Friends preview, v0.9",
        chip="Meat",                                      # the extra filter: raw meat + what's made in fights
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
    heads = list(re.finditer(r'public sealed class (\w+)\(\)\s*:\s*(\w+)(?:<(\w+)>)?\(([^)]*)\)', src))
    cards, missing = [], []
    for i, m in enumerate(heads):
        name, base, _generic, args = m.groups()
        kind = cfg['bases'].get(base)
        if not kind: continue
        body = src[m.end(): heads[i + 1].start() if i + 1 < len(heads) else len(src)]
        body = re.split(r'\npublic (?:abstract |static )?(?:sealed )?class ', body)[0]
        a = [x.strip() for x in args.split(',')]
        if kind == 'power':
            cost, ctype, rarity, vars_ = int(a[0]), 'Power', a[1].split('.')[-1], {'Amount': int(a[2]) if len(a) > 2 else 1}
        elif kind == 'cooked':
            cost, ctype, rarity, vars_ = int(a[0]), a[1].split('.')[-1], 'Token', {}
        else:
            cost, ctype, rarity, vars_ = int(a[0]), a[1].split('.')[-1], a[2].split('.')[-1], {}
        for v in re.finditer(r'new (?:[\w.]+\.)?(\w+)Var(?:<(\w+)>)?\(\s*(?:"(\w+)"\s*,\s*)?(\d+)', body):
            k, gen, nm, n = v.groups()
            vars_[nm or gen or VARNAME.get(k + 'Var', k)] = int(n)
        kws = ['Exhaust'] if base in cfg.get('exhaust_bases', []) else []
        km = re.search(r'CanonicalKeywords\s*=>\s*\[([^\]]*)\]', body)
        if km: kws += re.findall(r'CardKeyword\.(\w+)', km.group(1))
        up = dict(vars={}, cost=0, add=[], rem=[])
        um = re.search(r'OnUpgrade\(\)\s*(?:=>([^;]*;)|\{(.*?)\n?\s*\})', body, re.S)
        if um:
            ub = um.group(1) or um.group(2)
            for v in re.finditer(r'DynamicVars(?:\.(\w+)|\[(?:"(\w+)"|nameof\((\w+)\))\])\.UpgradeValueBy\((-?\d+)\)', ub):
                k = v.group(1) or v.group(2) or v.group(3)
                up['vars']['StrengthPower' if k == 'Strength' else k] = int(v.group(4))
            c = re.search(r'EnergyCost\.UpgradeBy\((-?\d+)\)', ub)
            if c: up['cost'] = int(c.group(1))
            up['add'] = re.findall(r'AddKeyword\(CardKeyword\.(\w+)\)', ub)
            up['rem'] = re.findall(r'RemoveKeyword\(CardKeyword\.(\w+)\)', ub)
        cid = cfg['prefix'] + snake(name)
        if cid + '.title' not in loc:
            missing.append(cid); continue
        cards.append(dict(cls=name, title=loc[cid + '.title'], desc=loc[cid + '.description'], cost=cost, type=ctype,
                          rarity=rarity, raw=base in cfg.get('raw_bases', []),
                          made=base in cfg.get('made_bases', []) or name in cfg.get('made_classes', []),
                          vars=vars_, kws=kws, up=up, art=snake(name).lower()))
    if missing: print('no text for', missing)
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

    def var(k):
        if k not in vals: unresolved.add((c['cls'], k)); return 0
        return vals[k]
    s = c['desc']
    s = re.sub(r'\{(\w+):cond:>0\?([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if var(m.group(1)) > 0 else m.group(3), s)
    s = re.sub(r'\{(\w+):plural:([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if var(m.group(1)) == 1 else m.group(3), s)
    s = re.sub(r'\{(\w+):energyIcons\(\)\}', lambda m: '\x01' * var(m.group(1)), s)
    s = re.sub(r'\{(\w+):diff\(\)\}', lambda m: (f'\x02{var(m.group(1))}\x03' if up and m.group(1) in c['up']['vars']
                                                 else f'\x04{var(m.group(1))}\x05'), s)
    s = re.sub(r'\{(\w+)\}', lambda m: str(var(m.group(1))), s)
    kws = [k for k in c['kws'] if not (up and k in c['up']['rem'])] + (c['up']['add'] if up else [])
    html = bb(s).replace('\x01', '<i class="en"></i>').replace('\x02', '<b class="upv">').replace('\x03', '</b>') \
                .replace('\x04', '<b class="v">').replace('\x05', '</b>')
    lines = [f'<b class="kw">{k}.</b>' for k in kws if k in ('Innate', 'Retain', 'Ethereal')] + [html] + \
            [f'<b class="kw">{k}.</b>' for k in kws if k == 'Exhaust']
    return dict(text='<br>'.join(lines), cost=max(c['cost'] + (c['up']['cost'] if up else 0), 0))


def build(key):
    cfg = CHARACTERS[key]
    out_dir = os.path.join(SITE, key)
    shutil.rmtree(os.path.join(out_dir, 'art'), ignore_errors=True)
    os.makedirs(os.path.join(out_dir, 'art'))
    cards, unresolved, out = read_cards(cfg), set(), []
    for c in cards:
        upgradable = any(c['up'][k] for k in ('vars', 'cost', 'add', 'rem'))
        out.append(dict(name=c['title'], type=c['type'], rarity=c['rarity'], raw=c['raw'], made=c['made'],
                        art=f"art/{c['art']}.webp", base=resolve(cfg, c, False, unresolved),
                        up=resolve(cfg, c, True, unresolved) if upgradable else None, costUp=c['up']['cost'] != 0))
        p = f"{cfg['root']}/{cfg['mod']}/images/card_portraits/big/{c['art']}.png"
        if os.path.exists(p):
            Image.open(p).convert('RGB').resize((500, 380), Image.LANCZOS).save(f"{out_dir}/art/{c['art']}.webp", quality=82)
        else:
            print('no art for', c['cls'])
    unresolved = {u for u in unresolved if u[1] != 'Perfect'}
    if unresolved: print('numbers not found:', sorted(unresolved))
    json.dump(out, open(f'{out_dir}/cards.json', 'w', encoding='utf-8'), ensure_ascii=False)

    page = open(os.path.join(SITE, 'tools', 'character.html'), encoding='utf-8').read()
    for k in ('name', 'lede', 'hero', 'footer', 'version', 'chip'):
        page = page.replace('{{' + k + '}}', cfg[k])
    page = page.replace('{{made_title}}', cfg['made_section'][0]).replace('{{made_sub}}', cfg['made_section'][1])
    open(f'{out_dir}/index.html', 'w', encoding='utf-8').write(page)
    print(key, len(out), 'cards', Counter(c['rarity'] for c in out))


if __name__ == '__main__':
    for k in sys.argv[1:] or CHARACTERS:
        build(k)
