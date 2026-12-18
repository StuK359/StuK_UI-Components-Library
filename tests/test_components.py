"""Contract suite for components/hud-components.js (UI component pack) on hud-kit.js 2.5.

    python3 tests/test_components.py          (HUD_CHROME=/path/to/chromium optional)

Builds its own fixture from the repo files, so it needs nothing else."""
import asyncio, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
CHROME = os.environ.get('HUD_CHROME')
res = []
def ok(name, cond, info=''):
    res.append((name, bool(cond), info)); print(('PASS' if cond else 'FAIL'), name, info)

FIX = """<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="file://%(r)s/hud-kit.css"><link rel="stylesheet" href="file://%(r)s/components/hud-components.css"></head>
<body style="width:1200px"><div id="host" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px"></div>
<script src="file://%(r)s/hud-kit.js"></script><script src="file://%(r)s/components/hud-components.js"></script></body></html>"""

MARKS = None  # filled from HUD.components.elements

async def main():
    fd, path = tempfile.mkstemp(suffix='.html'); os.write(fd, (FIX % {'r': ROOT}).encode()); os.close(fd)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': CHROME, 'args': ['--no-sandbox']} if CHROME else {}))
        pg = await b.new_page(viewport={'width': 1200, 'height': 8000}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('file://' + path); await pg.wait_for_timeout(200)

        # ---------- registration ----------
        ok('kit 2.5.0 with HUD.kit()', await pg.evaluate("HUD.version==='2.5.0' && typeof HUD.kit==='function'"))
        els = await pg.evaluate("HUD.components.elements")
        ok('28 elements listed', len(els) == 28, str(len(els)))
        ok('all defined', await pg.evaluate("HUD.components.elements.every(t=>!!customElements.get(t))"))
        ok('8 themes listed', len(await pg.evaluate("HUD.components.themes")) == 8)

        # ---------- mount every element, no data ----------
        await pg.evaluate("""(()=>{const h=document.getElementById('host');HUD.components.elements.forEach(t=>{
            const e=document.createElement(t);e.id='x-'+t;
            if(t==='hud-instrument'){e.innerHTML='<hud-tape></hud-tape>';e.setAttribute('max','600');e.setAttribute('unit','m')}
            h.appendChild(e)})})()""")
        await pg.wait_for_timeout(300)
        meters = await pg.evaluate("HUD.components.elements.filter(t=>document.getElementById('x-'+t).getAttribute('role')==='meter')")
        imgs = await pg.evaluate("HUD.components.elements.filter(t=>document.getElementById('x-'+t).getAttribute('role')==='img')")
        ok('every element has role meter|img', len(meters) + len(imgs) == 28, f'{len(meters)} meter, {len(imgs)} img')
        ok('meters start data-signal=none', await pg.evaluate(f"{meters}.every(t=>document.getElementById('x-'+t).getAttribute('data-signal')==='none')"))
        ok('aria says awaiting signal', await pg.evaluate(f"{meters}.every(t=>/awaiting/.test(document.getElementById('x-'+t).getAttribute('aria-valuetext')))"))
        ok('decorative marks carry no data-signal', await pg.evaluate(f"{imgs}.every(t=>!document.getElementById('x-'+t).hasAttribute('data-signal'))"))
        ok('everything drew geometry', await pg.evaluate("HUD.components.elements.every(t=>document.getElementById('x-'+t).querySelectorAll('path,rect,circle,ellipse,canvas,span').length>3)"))
        ok('header present by default', await pg.evaluate("document.getElementById('x-hud-scope').querySelectorAll('text').length>=2"))

        # ---------- push → live, value, state ----------
        await pg.evaluate(f"{meters}.forEach(t=>document.getElementById('x-'+t).push(0.5))"); await pg.wait_for_timeout(100)
        ok('push flips every meter live', await pg.evaluate(f"{meters}.every(t=>document.getElementById('x-'+t).getAttribute('data-signal')==='live')"))
        await pg.evaluate("HUD.pause()")
        await pg.evaluate(f"{meters}.forEach(t=>document.getElementById('x-'+t).push(0.97))")
        ok('crit threshold → data-state=crit', await pg.evaluate(f"{meters}.every(t=>document.getElementById('x-'+t).getAttribute('data-state')==='crit')"))
        for bad in ['NaN', 'undefined', "'junk'", 'Infinity', 'null', '{}']:
            await pg.evaluate(f"{meters}.forEach(t=>document.getElementById('x-'+t).push({bad}))")
        ok('bad packets hold last value', await pg.evaluate(f"{meters}.every(t=>Math.abs(document.getElementById('x-'+t).value-0.97)<1e-9)"))
        await pg.evaluate("HUD.play()")

        # ---------- commit consistency: readout is the committed value ----------
        await pg.evaluate("const t=document.getElementById('x-hud-tuner');t.setAttribute('from','88');t.setAttribute('to','108');")
        await pg.wait_for_timeout(80)
        await pg.evaluate("HUD.pause();document.getElementById('x-hud-tuner').push(0.4321)")
        hv = await pg.evaluate("document.getElementById('x-hud-tuner').querySelectorAll('text')[1].textContent")
        ok('tuner prints from + v·(to−from) at 0.1', hv.startswith('96.6'), hv)
        cx = await pg.evaluate("(()=>{const e=document.getElementById('x-hud-tuner');return +e.capN.getAttribute('x')+2.5})()")
        ok('tuner cursor lands on the printed value', abs(cx - (2 + (96.6 - 88) / 20 * 156)) < 0.05, f'{cx:.2f}')
        await pg.evaluate("HUD.play()")

        # ---------- bare ----------
        vb0 = await pg.evaluate("document.getElementById('x-hud-scope').querySelector('svg').getAttribute('viewBox')")
        await pg.evaluate("document.getElementById('x-hud-scope').setAttribute('bare','')"); await pg.wait_for_timeout(80)
        vb1 = await pg.evaluate("document.getElementById('x-hud-scope').querySelector('svg').getAttribute('viewBox')")
        ok('bare crops the header band', vb0 == '0 0 160 60' and vb1 == '0 9 160 51', f'{vb0} → {vb1}')
        ok('bare drops header text', await pg.evaluate("document.getElementById('x-hud-scope').querySelectorAll('text').length")==0)

        # ---------- channels ----------
        await pg.evaluate("document.getElementById('x-hud-vu').setLevels([0.1,0.2,'x',2,-1])")
        lv = await pg.evaluate("document.getElementById('x-hud-vu').levels")
        ok('setLevels clamps + sanitises', lv == [0.1, 0.2, 0, 1, 0], str(lv))
        ok('setLevels pushes the mean', abs(await pg.evaluate("document.getElementById('x-hud-vu').value") - 0.26) < 1e-9)
        await pg.evaluate("document.getElementById('x-hud-vu').levels='garbage'")
        ok('levels=garbage → back to value-driven', await pg.evaluate("document.getElementById('x-hud-vu').levels===null"))
        await pg.evaluate("document.getElementById('x-hud-relay').setBits(0b1011)")
        ok('setBits(int) → value = lit/count', abs(await pg.evaluate("document.getElementById('x-hud-relay').value") - 3 / 24) < 1e-9)

        # ---------- instrument ----------
        ok('frame marks its child bare', await pg.evaluate("document.querySelector('#x-hud-instrument > hud-tape').hasAttribute('bare')"))
        ok('frame hands down max / unit', await pg.evaluate("(()=>{const c=document.querySelector('#x-hud-instrument > hud-tape');return c.getAttribute('max')==='600'&&c.getAttribute('unit')==='m'})()"))
        await pg.evaluate("document.getElementById('x-hud-instrument').push(0.25)"); await pg.wait_for_timeout(600)
        ok('frame relays push to child', abs(await pg.evaluate("document.querySelector('#x-hud-instrument > hud-tape').value") - 0.25) < 1e-9)
        ok('frame headline = 150.0', await pg.evaluate("document.querySelector('#x-hud-instrument .gi-main .v').textContent") == '150.0')
        await pg.evaluate("document.getElementById('x-hud-instrument').setAttribute('relay','off');document.getElementById('x-hud-instrument').push(0.9)")
        ok('relay=off stops relaying', abs(await pg.evaluate("document.querySelector('#x-hud-instrument > hud-tape').value") - 0.25) < 1e-9)
        pg_ev = await pg.evaluate("""new Promise(r=>{const i=document.getElementById('x-hud-instrument');i.addEventListener('page',e=>r(e.detail.page+':'+i.getAttribute('page')),{once:true});i.querySelectorAll('.gi-tab')[2].click()})""")
        ok('tab click sets page + fires event', pg_ev == '3:3', pg_ev)
        ok('tab aria-pressed follows page', await pg.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r([...document.querySelectorAll('#x-hud-instrument .gi-tab')].map(b=>b.getAttribute('aria-pressed')).indexOf('true')))))") == 2)
        await pg.evaluate("document.getElementById('x-hud-instrument').setAttribute('label','<img src=x onerror=window.pwn=1>')")
        await pg.wait_for_timeout(120)
        ok('markup in label stays text', await pg.evaluate("!window.pwn && !document.querySelector('#x-hud-instrument img') && document.querySelector('#x-hud-instrument .gi-main .k').textContent.startsWith('<img')"))
        await pg.evaluate("document.getElementById('x-hud-scope').setAttribute('label','<img src=x onerror=window.pwn2=1>')"); await pg.wait_for_timeout(120)
        ok('markup in mark label stays text', await pg.evaluate("!window.pwn2 && !document.querySelector('#x-hud-scope img')"))

        # ---------- rebuild keeps the element, attribute reactivity ----------
        await pg.evaluate("document.getElementById('x-hud-knobs').setAttribute('cols','3');document.getElementById('x-hud-knobs').setAttribute('rows','2')")
        await pg.wait_for_timeout(80)
        ok('knobs re-lay to 3×2', await pg.evaluate("document.getElementById('x-hud-knobs').kn.length") == 6)
        ok('knobs viewBox follows', await pg.evaluate("document.getElementById('x-hud-knobs').querySelector('svg').getAttribute('viewBox')") == '0 0 60 51')
        await pg.evaluate("document.getElementById('x-hud-automaton').setAttribute('rule','30')"); await pg.wait_for_timeout(80)
        ok('automaton rule attribute applies', await pg.evaluate("document.getElementById('x-hud-automaton').rule") == 30)

        # ---------- animation runs; pause holds ----------
        d0 = await pg.evaluate("document.getElementById('x-hud-flow').lines[3].getAttribute('d')"); await pg.wait_for_timeout(300)
        d1 = await pg.evaluate("document.getElementById('x-hud-flow').lines[3].getAttribute('d')")
        ok('ambient marks animate', d0 != d1)
        await pg.evaluate("HUD.pause()"); a = await pg.evaluate("document.getElementById('x-hud-flow').lines[3].getAttribute('d')")
        await pg.wait_for_timeout(300); c = await pg.evaluate("document.getElementById('x-hud-flow').lines[3].getAttribute('d')")
        ok('pause holds the picture', a == c)
        await pg.evaluate("HUD.play()")

        # ---------- waterfall draws per sample ----------
        await pg.evaluate("document.getElementById('x-hud-waterfall').setAttribute('demo','sine')"); await pg.wait_for_timeout(400)
        px = await pg.evaluate("(()=>{const c=document.getElementById('x-hud-waterfall').ctx;const d=c.getImageData(0,0,320,100).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>200)n++;return n})()")
        ok('waterfall paints rows (not saturated)', 0 < px < 320 * 100 * 0.5, f'{px} hot px')

        # ---------- compare-first writes ----------
        n = await pg.evaluate("""(()=>{HUD.pause();let n=0;const o=Element.prototype.setAttribute;Element.prototype.setAttribute=function(){n++;return o.apply(this,arguments)};
            HUD.components.elements.forEach(t=>{const e=document.getElementById('x-'+t);e.render(HUD.clock.t,0)});
            n=0;HUD.components.elements.forEach(t=>{const e=document.getElementById('x-'+t);e.render(HUD.clock.t,0)});
            Element.prototype.setAttribute=o;HUD.play();return n})()""")
        ok('re-render at same t writes ~nothing', n < 40, f'{n} setAttribute calls across 28 elements')

        # ---------- theme + reduced motion ----------
        cue = await pg.evaluate("(()=>{document.documentElement.setAttribute('data-hud-theme','phosphor');return getComputedStyle(document.body).getPropertyValue('--hud-cue').trim()})()")
        ok('theme preset sets cue ink', cue.upper() == '#B8F7C6', cue)
        await pg.evaluate("document.documentElement.removeAttribute('data-hud-theme')")

        # ---------- performance: the full pack on one page ----------
        fps = await pg.evaluate("new Promise(r=>{let n=0,t0=performance.now();function f(){n++;if(performance.now()-t0<2000)requestAnimationFrame(f);else r(n/2)}requestAnimationFrame(f)})")
        ok('28 live elements hold ≥ 50 fps (headless)', fps >= 50, f'{fps:.0f} fps')

        # ---------- teardown ----------
        subs0 = await pg.evaluate("HUD.stats().elements")
        await pg.evaluate("document.getElementById('host').remove()"); await pg.wait_for_timeout(50)
        ok('removal unsubscribes from the clock', await pg.evaluate("HUD.stats().elements") < subs0 - 27)
        ok('no page errors', not errs, str(errs[:3]))
        await b.close()
    os.unlink(path)
    f = sum(1 for r in res if not r[1])
    print(f'\n{len(res) - f}/{len(res)} passed'); sys.exit(1 if f else 0)

asyncio.run(main())
