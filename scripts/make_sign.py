"""Takes the outlines of the two characters on the name board out of the font, so that neither Blender nor the page needs the font itself.
python scripts/make_sign.py build/font/LXGWWenKai-Medium.ttf   -> layout/sign.json      (fontTools; the font: assets/CREDITS.md)"""
import json, sys
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1]); scale = 1000 / font['head'].unitsPerEm; table, names = font['glyf'], font.getBestCmap()


def outlines(char):
    """Closed quadratic outlines: [x, y, on the line or a point that pulls it]."""
    at, ends, flags = table[names[ord(char)]].getCoordinates(table); out, start = [], 0
    for end in ends:
        out.append([[round(at[i][0] * scale), round(at[i][1] * scale), flags[i] & 1] for i in range(start, end + 1)]); start = end + 1
    return out


sign = {'font': font['name'].getDebugName(4), 'unitsPerEm': 1000, 'glyphs': {c: outlines(c) for c in '綠屋'}}
json.dump(sign, open('layout/sign.json', 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(sign['font'], {c: (len(o), sum(map(len, o))) for c, o in sign['glyphs'].items()})
