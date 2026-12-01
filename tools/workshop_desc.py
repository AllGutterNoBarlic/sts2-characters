"""Workshop descriptions with the promo images and a link to the card site, from each mod's own workshop.json.

    python tools/workshop_desc.py            # writes promo/<key>/description.txt (BBCode) and preview.html for each
    python tools/workshop_desc.py --apply    # also writes the new description into each mod's workshop/workshop.json

The images are hosted on the site (promo/<key>/*.jpg), so push the site before uploading to the Workshop.
"""
import json, os, re, sys, html

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://allgutternobarlic.github.io/sts2-characters/"
MODS = {"matchmeat": "C:/_dev/Matchmeat", "wormman": "C:/_dev/SlayTheWorm", "gardener": "C:/_dev/MrAshgrove", "dwonk": "C:/_dev/Dwonk"}
MARK = "[img]" + URL + "promo/"     # (already done: leave it)


def describe(key, desc):
    if MARK in desc: return desc
    img = lambda n: f"[img]{URL}promo/{key}/{n}.jpg[/img]"
    link = f"[url={URL}#{key}/cards][b]See all his cards, relics and potions ▸[/b][/url]"
    # the link under the opening paragraph
    head, sep, rest = desc.partition("\n\n")
    desc = f"{head}\n{link}{sep}{rest}"
    # the three panels at the top of How he plays
    desc = desc.replace("[h2]How he plays[/h2]\n", "[h2]How he plays[/h2]\n" + "\n".join(img(n) for n in (1, 2, 3)) + "\n", 1)
    # a few of his cards before What's in it
    desc = desc.replace("[h2]What's in it[/h2]", f"{img('cards')}\n{link}\n\n[h2]What's in it[/h2]", 1)
    return desc


def preview(key, title, desc):
    """Roughly how Steam shows it, with the images from this folder (they aren't online until the site is pushed)."""
    h = html.escape(desc)
    h = re.sub(r"\[img\]" + re.escape(URL) + r"promo/" + key + r"/([^\[]+)\[/img\]", r'<img src="\1">', h)
    h = re.sub(r"\[url=([^\]]+)\](.*?)\[/url\]", r'<a href="\1">\2</a>', h)
    for a, b in [("h1", "h1"), ("h2", "h2"), ("b", "b"), ("list", "ul")]:
        h = h.replace(f"[{a}]", f"<{b}>").replace(f"[/{a}]", f"</{b}>")
    h = h.replace("[*]", "<li>").replace("\n", "<br>")
    return f"""<!doctype html><meta charset="utf-8"><title>{html.escape(title)}</title><style>
body {{ background: #1b2838; color: #acb2b8; font: 14px Arial, sans-serif; margin: 0; padding: 24px; }}
main {{ width: 636px; margin: auto; background: #16202d; padding: 18px; }} img {{ width: 100%; display: block; margin: 4px 0; }}
h1 {{ color: #fff; font-size: 22px; margin: 0; }} h2 {{ color: #fff; font-size: 17px; margin: 6px 0 0; }} a {{ color: #67c1f5; }}
ul {{ margin: 0; }} </style><main>{h}</main>"""


if __name__ == "__main__":
    apply = "--apply" in sys.argv
    for key, root in MODS.items():
        path = os.path.join(root, "workshop", "workshop.json")
        meta = json.load(open(path, encoding="utf-8-sig"))
        new = describe(key, meta["description"])
        out = os.path.join(SITE, "promo", key)
        os.makedirs(out, exist_ok=True)
        open(os.path.join(out, "description.txt"), "w", encoding="utf-8").write(new)
        open(os.path.join(out, "preview.html"), "w", encoding="utf-8").write(preview(key, meta["title"], new))
        if apply:
            meta["description"] = new
            json.dump(meta, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(key, "ok" + (" (applied)" if apply else ""), len(new), "chars")
