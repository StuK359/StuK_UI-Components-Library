"""v2.3.1 regression suite: script-set segment colour (DEF-8), paused hud-log (DEF-9),
log.write(msg, level, when) (DEF-10).

Run from the repo root:  python3 tests/test_segments_log.py
HUD_KIT overrides the folder holding hud-kit.js / hud-kit.css (default: the repo root);
HUD_CHROME overrides the browser binary. Exit code is the number of failures.
"""
import asyncio, os, pathlib, sys, tempfile
from playwright.async_api import async_playwright

ROOT = pathlib.Path(os.environ.get('HUD_KIT') or pathlib.Path(__file__).resolve().parent.parent).resolve()
PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="%(k)s/hud-kit.css">
<style>body{margin:0;background:#000;width:420px} .sp{height:1600px}</style></head><body>
<i id="probe"></i>
<hud-meter id="m" max="100" value="0.25"></hud-meter>
<hud-meter id="mw" max="100" value="0.85"></hud-meter>
<hud-meter id="mc" max="100" value="0.97"></hud-meter>
<hud-meter id="m0" max="100"></hud-meter>
<hud-load-ring id="r" value="0.25"></hud-load-ring>
<hud-load-ring id="rw" value="0.85"></hud-load-ring>
<hud-load-ring id="r0"></hud-load-ring>
<hud-heatgrid id="h" value="1"></hud-heatgrid>
<hud-heatgrid id="h0"></hud-heatgrid>
<hud-hexes id="x"></hud-hexes>
<hud-dial id="dw" value="0.85"></hud-dial>
<hud-log id="lp" rows="6" paused></hud-log>
<hud-log id="la" rows="6"></hud-log>
<div class="sp"></div>
<hud-log id="lfar" rows="4" paused></hud-log>
<script src="%(k)s/hud-kit.js"></script>
</body></html>"""

res = []
def ok(name, cond, info=''):
    res.append((name, bool(cond)))
    print('PASS' if cond else 'FAIL', name, info)

JS_HELPERS = """
window.tok = n => { const p = document.getElementById('probe'); p.style.color = 'var(' + n + ')'; return getComputedStyle(p).color; };
window.fills = id => [...document.querySelectorAll('#' + id + ' rect')].map(r => getComputedStyle(r).fill);
window.strokes = (id, sel) => [...document.querySelectorAll('#' + id + ' ' + sel)].map(r => getComputedStyle(r).stroke);
window.count = (a, c) => a.filter(x => x === c).length;
window.lines = id => document.getElementById(id).querySelectorAll('.ln').length;
"""

async def main():
    tmp = pathlib.Path(tempfile.mkdtemp()) / 'segments.html'
    tmp.write_text(PAGE % {'k': ROOT.as_uri()}, encoding='utf-8')
    async with async_playwright() as p:
        kw = {'executable_path': os.environ['HUD_CHROME']} if os.environ.get('HUD_CHROME') else {}
        b = await p.chromium.launch(args=['--no-sandbox'], **kw)
        pg = await b.new_page(viewport={'width': 600, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(tmp.as_uri()); await pg.add_script_tag(content=JS_HELPERS); await pg.wait_for_timeout(700)
        ev = pg.evaluate
        ok('version 2.3.1 or later', await ev("HUD.version") in ('2.3.1', '2.4.0', '2.5.0'), await ev("HUD.version"))

        # ---------- DEF-8 · hud-meter ----------
        ok('meter 25/100: 10 segments lit in the accent', await ev("count(fills('m'), tok('--hud-halo'))") == 10, str(await ev("count(fills('m'), tok('--hud-halo'))")))
        ok('meter 25/100: 30 segments unlit in the line tone', await ev("count(fills('m'), tok('--hud-line'))") == 30)
        ok('meter warn: 34 lit in warn, 6 unlit', await ev("[count(fills('mw'), tok('--hud-warn')), count(fills('mw'), tok('--hud-line'))].join()") == '34,6', await ev("[count(fills('mw'), tok('--hud-warn')), count(fills('mw'), tok('--hud-line'))].join()"))
        ok('meter crit: 39 lit in crit, 1 unlit', await ev("[count(fills('mc'), tok('--hud-crit')), count(fills('mc'), tok('--hud-line'))].join()") == '39,1', await ev("[count(fills('mc'), tok('--hud-crit')), count(fills('mc'), tok('--hud-line'))].join()"))
        ok('meter warn: no segment is stroked', await ev("strokes('mw', 'rect').every(s => s === 'none')"))
        ok('meter without signal: lit segments dim, never accent or threshold',
           await ev("(() => { const f = fills('m0'), d = count(f, tok('--hud-halo-dim')), l = count(f, tok('--hud-line')); return d > 0 && d + l === 40 && m0.dataset.signal === 'none'; })()"))
        await ev("m0.push(0.5)"); await pg.wait_for_timeout(900)
        ok('first push lights the accent: 20 of 40', await ev("count(fills('m0'), tok('--hud-halo'))") == 20, str(await ev("count(fills('m0'), tok('--hud-halo'))")))
        await ev("m.push(0.9)"); await pg.wait_for_timeout(900)
        ok('lit segments follow a crossing into warn', await ev("count(fills('m'), tok('--hud-warn'))") == 36, str(await ev("count(fills('m'), tok('--hud-warn'))")))
        await ev("m.setAttribute('warn', '0.95')"); await pg.wait_for_timeout(300)
        ok('colour survives a config rebuild', await ev("[count(fills('m'), tok('--hud-halo')), count(fills('m'), tok('--hud-line'))].join()") == '36,4')
        ok('scoped token override recolours lit segments', await ev("(() => { mc.style.setProperty('--hud-crit', 'rgb(1, 2, 3)'); return count(fills('mc'), 'rgb(1, 2, 3)'); })()") == 39)

        # ---------- DEF-8 · hud-load-ring, hud-heatgrid, hud-hexes ----------
        ok('ring 25%: 12 lit in the accent, 36 in the line tone', await ev("[count(strokes('r', 'path'), tok('--hud-halo')), count(strokes('r', 'path'), tok('--hud-line'))].join()") == '12,36', await ev("[count(strokes('r', 'path'), tok('--hud-halo')), count(strokes('r', 'path'), tok('--hud-line'))].join()"))
        ok('ring warn: 41 lit in warn', await ev("count(strokes('rw', 'path'), tok('--hud-warn'))") == 41, str(await ev("count(strokes('rw', 'path'), tok('--hud-warn'))")))
        ok('ring without signal: lit segments dim', await ev("(() => { const s = strokes('r0', 'path'), d = count(s, tok('--hud-halo-dim')); return d > 0 && d + count(s, tok('--hud-line')) === 48; })()"))
        ok('heatgrid: hot cells take the warn colour', await ev("(() => { let n = 0; for (let t = 0; t < 8; t += 0.5) { h.render(t, 0); n = Math.max(n, count(fills('h'), tok('--hud-warn'))); } return n; })()") > 0)
        ok('heatgrid without signal: no warn colour', await ev("(() => { let n = 0; for (let t = 0; t < 8; t += 0.5) { h0.render(t, 0); n += count(fills('h0'), tok('--hud-warn')); } return n; })()") == 0)
        ok('hexes: an active cell outline takes the accent, the rest stay line', await ev("(() => { let hi = 0, lo = 0; for (let t = 0; t < 9; t += 0.25) { x.render(t, 0); const s = [...x.querySelectorAll('path.hud-hair')].map(p => getComputedStyle(p).stroke); hi = Math.max(hi, count(s, tok('--hud-halo'))); lo = Math.max(lo, count(s, tok('--hud-line'))); } return hi > 0 && lo > 0; })()"))
        ok('warn state no longer strokes filled shapes (dial hub)', await ev("getComputedStyle(dw.querySelector('circle.hud-fill')).stroke") == 'none' and await ev("dw.dataset.state") == 'warn')
        ok('warn state still recolours signal strokes (dial needle)', await ev("getComputedStyle(dw.querySelector('path.hud-signal')).stroke === tok('--hud-warn')"))

        # ---------- DEF-9 · paused hud-log ----------
        ok('paused log starts empty', await ev("lines('lp')") == 0, str(await ev("lines('lp')")))
        ok('unpaused log still pre-fills its rows', await ev("lines('la')") == 6)
        ok('empty paused log keeps the height of a full one', abs(await ev("lp.getBoundingClientRect().height - la.getBoundingClientRect().height")) < 1.5, str(await ev("[lp.getBoundingClientRect().height, la.getBoundingClientRect().height].join()")))
        await ev("lp.render(HUD.clock.t + 100, 0)")
        ok('render() on a paused log writes nothing', await ev("lines('lp')") == 0)
        await ev("document.getElementById('lfar').scrollIntoView()"); await pg.wait_for_timeout(2600)
        await ev("window.scrollTo(0, 0)"); await pg.wait_for_timeout(700)
        await ev("document.getElementById('lfar').scrollIntoView()"); await pg.wait_for_timeout(700)
        ok('scrolling a paused log into view (twice, 3 s apart) writes nothing', await ev("lines('lfar') + lines('lp')") == 0, str(await ev("lines('lfar') + lines('lp')")))
        await ev("window.scrollTo(0, 0)")
        await ev("lp.write('A').write('B', 'warn').write('C', 'crit')")
        ok('write() lands on a paused log, with levels', await ev("[...lp.querySelectorAll('.ln')].map(l => (l.dataset.lv || '-') + l.lastChild.textContent).join()") == '-A,warnB,critC')
        await ev("lp.setAttribute('rows', '4')"); await pg.wait_for_timeout(300)
        ok('rows change on a paused log trims, never pads', await ev("lines('lp')") == 3)
        await ev("for (let i = 0; i < 9; i++) lp.write('L' + i)")
        ok('rows still caps the scrollback', await ev("lines('lp') + lp.lastChild.lastChild.textContent") == '4L8')
        await ev("la.scrollIntoView()"); await pg.wait_for_timeout(300)      # offscreen marks do not render
        n0 = await ev("la.lastChild.textContent"); await pg.wait_for_timeout(2600)
        ok('unpaused log still generates traffic', await ev("la.lastChild.textContent") != n0)
        await ev("lfar.removeAttribute('paused'); document.getElementById('lfar').scrollIntoView()"); await pg.wait_for_timeout(2800)
        ok('removing paused resumes the generator', await ev("lines('lfar')") > 0)
        await ev("window.scrollTo(0, 0)")

        # ---------- DEF-10 · write(msg, level, when) ----------
        st = "lp.lastChild.firstChild.textContent"
        await ev("lp.write('S', null, '2026-11-13')")
        ok('string stamp is used verbatim', await ev(st) == '2026-11-13')
        await ev("lp.write('D', null, new Date(2026, 0, 2, 3, 4, 5))")
        ok('Date stamp prints its own HH:MM:SS', await ev(st) == '03:04:05', await ev(st))
        await ev("lp.write('N', 'warn', new Date(2026, 0, 2, 13, 14, 15).getTime())")
        ok('epoch-ms stamp prints its own HH:MM:SS, level kept', await ev(st + " + lp.lastChild.dataset.lv") == '13:14:15warn')
        import re
        for bad in ["new Date('nope')", "{}", "NaN"]:
            await ev(f"lp.write('X', null, {bad})")
            ok(f'unusable stamp {bad} falls back to now', bool(re.fullmatch(r'\d\d:\d\d:\d\d', await ev(st))), await ev(st))
        await ev("lp.write('Y')")
        ok('omitted stamp is now, as before', bool(re.fullmatch(r'\d\d:\d\d:\d\d', await ev(st))))
        await ev("lp.write('<img src=x onerror=window.pwn=1>', null, '<img src=x onerror=window.pwn=2>')"); await pg.wait_for_timeout(100)
        ok('markup in message and stamp is inert', await ev("!window.pwn && lp.querySelectorAll('img').length === 0"))
        ok('write() still chains', await ev("lp.write('Z') === lp"))
        ok('no page or console errors', not errs, str(errs))
        await b.close()
    bad = [n for n, c in res if not c]
    print(f'\n{len(res) - len(bad)} / {len(res)} pass'); sys.exit(len(bad))

asyncio.run(main())
