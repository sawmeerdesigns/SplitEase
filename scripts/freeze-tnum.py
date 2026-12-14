"""Makes Manrope faces whose default digits are the tabular (tnum) ones, for amount inputs.
iOS text inputs clip glyphs when fontVariant is set, so the figures are baked into the font instead.
Run: python3 -I scripts/freeze-tnum.py  (needs fonttools)"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

SRC = Path('node_modules/@expo-google-fonts/manrope')
for face in ('400Regular', '600SemiBold'):
    f = TTFont(SRC / face / f'Manrope_{face}.ttf')
    gsub = f['GSUB'].table
    swap = {}
    for fr in gsub.FeatureList.FeatureRecord:
        if fr.FeatureTag != 'tnum':
            continue
        for i in fr.Feature.LookupListIndex:
            for st in gsub.LookupList.Lookup[i].SubTable:
                st = getattr(st, 'ExtSubTable', st)
                swap.update(getattr(st, 'mapping', {}))
    digits = [f.getBestCmap()[ord(c)] for c in '0123456789']
    assert all(d in swap for d in digits), 'no tnum alternate for every digit'
    for t in f['cmap'].tables:
        for cp, g in list(t.cmap.items()):
            if g in swap:
                t.cmap[cp] = swap[g]
    family = f'ManropeTnum_{face}'
    for rec in f['name'].names:
        if rec.nameID in (1, 3, 4, 6, 16):
            rec.string = family
    widths = {f['hmtx'][swap[d]][0] for d in digits}
    assert len(widths) == 1, widths  # the check: every digit now has one width
    f.save(f'assets/fonts/{family}.ttf')
    print(family, 'digit width', widths.pop())
