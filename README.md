# Slay the Spire 2 Characters

One page with the card list of every Slay the Spire 2 character mod I've made: https://allgutternobarlic.github.io/sts2-characters/

The card lists are built from the mods themselves (card code, English text, card art):

```
python tools/build.py              # every character
python tools/build.py matchmeat    # just one
```

To add a character, add an entry to `CHARACTERS` in `tools/build.py` and run it. It gets its own tab on the page.
