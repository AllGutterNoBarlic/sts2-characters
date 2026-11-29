"""The rest of a character besides cards, for the site: relics, potions, powers and glossary words.

Read from the mod itself: the English text (relics.json, potions.json, powers.json, static_hover_tips.json), the
classes (rarity and starting numbers, for {Var} in the text) and the icons. Used by build.py.
"""
import json, re, os, glob
from PIL import Image

NUM = re.compile(r'new (?:[\w.]+\.)?(\w+?)Var(?:<(\w+)>)?\(\s*(?:"(\w+)"\s*,\s*)?(-?\w+)')
VARNAME = {'Damage': 'Damage', 'Block': 'Block', 'Cards': 'Cards', 'Energy': 'Energy', 'Heal': 'Heal', 'Gold': 'Gold',
           'MaxHp': 'MaxHp', 'Power': None}


def snake(n):
    return re.sub(r'(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])', '_', n).upper()


def _source(root, folder):
    src = ''
    for f in sorted(glob.glob(f"{root}/**/{folder}/*.cs", recursive=True)):
        src += '\n' + open(f, encoding='utf-8').read()
    return src


def _classes(src):
    """class name -> (base, base ctor args, body, own ctor params)"""
    heads = list(re.finditer(r'public (?:sealed |abstract )?class (\w+)(?:\(([^)]*)\))?\s*:\s*(\w+)(?:<[\w.]+>)?(?:\(([^)]*)\))?', src))
    out = {}
    for i, m in enumerate(heads):
        name, params, base, args = m.groups()
        body = src[m.end(): heads[i + 1].start() if i + 1 < len(heads) else len(src)]
        out[name] = (base, [a.strip() for a in (args or '').split(',') if a.strip()], body,
                     [p.split()[-1].split('=')[0].strip() for p in (params or '').split(',') if p.strip()])
    return out


def _vars(classes, name, bound=None):
    """{Var: number} from CanonicalVars, following base classes whose constructor arguments feed the numbers."""
    if name not in classes: return {}
    base, args, body, params = classes[name]
    bound = bound or {}
    consts = {k: int(n) for k, n in re.findall(r'const int (\w+) = (-?\d+);', body)}
    def num(t):
        if re.fullmatch(r'-?\d+', t): return int(t)
        return bound.get(t, consts.get(t))
    out = {}
    if base in classes:
        bparams = classes[base][3]
        out.update(_vars(classes, base, {p: num(a) for p, a in zip(bparams, args)}))
    m = re.search(r'CanonicalVars\s*=>\s*\[(.*?)\];', body, re.S)
    if m:
        for v in NUM.finditer(m.group(1)):
            k, gen, nm, n = v.groups()
            if num(n) is None: continue
            key = nm or gen or VARNAME.get(k, k)
            if key: out[key] = num(n)
            if gen: out[gen] = num(n); out[gen.replace('Power', '')] = num(n)
    return out


def _rarity(classes, name, word):
    while name in classes:
        m = re.search(word + r'Rarity\.(\w+)', classes[name][2])
        if m: return m.group(1)
        name = classes[name][0]
    return ''


def _text(s, vals):
    from build import bb
    s = re.sub(r'\{(\w+):plural:([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if vals.get(m.group(1)) == 1 else m.group(3), s)
    s = re.sub(r'\{(\w+):energyIcons\(\)\}', lambda m: '\x01' * (vals.get(m.group(1)) or 1), s)
    s = re.sub(r'\{(\w+)(?::diff\(\))?\}', lambda m: f'\x04{vals[m.group(1)]}\x05' if m.group(1) in vals else 'X', s)
    s = re.sub(r'\{(\w+):cond:>0\?([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if (vals.get(m.group(1)) or 0) > 0 else m.group(3), s)
    s = re.sub(r'\{(\w+):cond:([^|{}]*)\|([^{}]*)\}', lambda m: m.group(2) if vals.get(m.group(1)) else m.group(3), s)
    return bb(s).replace('\x01', '<i class="en"></i>').replace('\x04', '<b class="v">').replace('\x05', '</b>')


def _icon(path, out_dir, name, size=128):
    if not os.path.exists(path): return None
    os.makedirs(os.path.join(out_dir, 'icons'), exist_ok=True)
    im = Image.open(path).convert('RGBA')
    im.thumbnail((size, size), Image.LANCZOS)
    im.save(os.path.join(out_dir, 'icons', name + '.webp'), quality=85)
    return name + '.webp'


def build_extras(cfg, key, out_dir):
    root, mod, prefix = cfg['root'], cfg['mod'], cfg['prefix']
    loc = lambda f: json.load(open(f"{root}/{mod}/localization/eng/{f}.json", encoding='utf-8-sig')) \
        if os.path.exists(f"{root}/{mod}/localization/eng/{f}.json") else {}
    img = f"{root}/{mod}/images"
    rank = {'Starter': 0, 'Upgraded starter': 0.5, 'Common': 1, 'Uncommon': 2, 'Rare': 3, 'Shop': 4, 'Event': 5, 'Ancient': 6}
    result = {}
    for kind, word, icon_path in [('relics', 'Relic', lambda n: f"{img}/relics/big/{n}.png"),
                                  ('potions', 'Potion', lambda n: f"{img}/potions/{n}.png")]:
        text, classes = loc(kind), _classes(_source(root, kind.capitalize()))
        by_snake = {snake(c): c for c in classes}
        upgraded = set(re.findall(r'GetUpgradeReplacement\(\)\s*=>\s*ModelDb\.Relic<(\w+)>', ''.join(c[2] for c in classes.values())))
        items = []
        for iid in sorted({k.rsplit('.', 1)[0] for k in text}):
            short = iid[len(prefix):]
            cls = by_snake.get(short)
            vals = _vars(classes, cls) if cls else {}
            rar = 'Upgraded starter' if cls in upgraded else (_rarity(classes, cls, word) if cls else '')
            items.append(dict(name=text.get(iid + '.title', short), rarity=rar,
                              text=_text(text.get(iid + '.description', ''), vals),
                              flavor=text.get(iid + '.flavor', ''),
                              icon=(f"data/{key}/icons/" + i) if (i := _icon(icon_path(short.lower()), out_dir, short.lower())) else None))
        items.sort(key=lambda r: (rank.get(r['rarity'], 9), r['name']))
        result[kind] = items
    text = loc('powers')
    powers = []
    for pid in sorted({k.rsplit('.', 1)[0] for k in text}):
        short = pid[len(prefix):].lower()
        desc = text.get(pid + '.description') or re.sub(r'\{[^{}]*\}', 'X', text.get(pid + '.smartDescription', ''))
        powers.append(dict(name=text.get(pid + '.title', short), text=_text(desc, {}),
                           icon=(f"data/{key}/icons/" + i) if (i := _icon(f"{img}/powers/big/{short}.png", out_dir, short, 96)) else None))
    powers.sort(key=lambda p: p['name'])
    result['powers'] = powers
    text = loc('static_hover_tips')
    result['words'] = [dict(name=text.get(w + '.title', ''), text=_text(text.get(w + '.description', ''), {}))
                       for w in sorted({k.rsplit('.', 1)[0] for k in text})]
    return result
