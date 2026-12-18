#!/usr/bin/env python3
"""Build hud-kit-catalog.html: index.html with the kit and the glyph pack inlined.

    python3 tools/build_catalog.py

index.html is the working copy (it links hud-kit.css, hud-kit.js and the
UI component pack); the catalog is the same page as one self-contained
file, so it opens anywhere with nothing beside it. Exit 1 if index.html no
longer has the three tags this replaces.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
page = (ROOT / 'index.html').read_text(encoding='utf-8')
swap = [
    ('<link rel="stylesheet" href="hud-kit.css">', 'style', 'hud-kit.css'),
    ('<script src="hud-kit.js"></script>', 'script', 'hud-kit.js'),
    ('<link rel="stylesheet" href="components/hud-components.css">', 'style', 'components/hud-components.css'),
    ('<script src="components/hud-components.js"></script>', 'script', 'components/hud-components.js'),
]
for tag, kind, name in swap:
    if page.count(tag) != 1:
        sys.exit('index.html: expected one %s' % tag)
    body = (ROOT / name).read_text(encoding='utf-8')
    if '</' + kind in body:
        sys.exit('%s contains </%s and cannot be inlined' % (name, kind))
    page = page.replace(tag, '<%s>\n%s\n</%s>' % (kind, body, kind))
(ROOT / 'hud-kit-catalog.html').write_text(page, encoding='utf-8')
print('hud-kit-catalog.html: %d bytes' % len(page.encode('utf-8')))
