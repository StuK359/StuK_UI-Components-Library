import asyncio, json, sys, hashlib, os, re
from playwright.async_api import async_playwright
# Fixtures resolve from the repo, not from a scratch directory:
#   tests/bench.html                                  the <hud-globe> API bench
#   examples/ghostline-global-overwatch/index.html    the five-bay deck (net / world / sky / market / wire), three globes
# HUD_BENCH / HUD_DECK override either with a full URL; HUD_CHROME points at a Chromium binary if Playwright's own is not installed.
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
BENCH=os.environ.get('HUD_BENCH') or 'file://'+os.path.join(HERE,'bench.html')
DECK=os.environ.get('HUD_DECK') or 'file://'+os.path.join(ROOT,'examples','ghostline-global-overwatch','index.html')
CHROME=os.environ.get('HUD_CHROME')
os.makedirs('shots',exist_ok=True)
# The deck is one 4000x640 logical stage. It fits whole when the viewport is at least 4:1, otherwise it fits height and pans.
FIT={'width':2400,'height':600}    # 4:1  -> whole deck at stage scale 0.6, nothing scrolls
PAN={'width':1280,'height':640}    # 2:1  -> stage scale 1.0, 4000 px wide in a 1280 px viewport
res=[]
def ok(name,cond,info=''):
    res.append((name,bool(cond),info)); print(('PASS' if cond else 'FAIL'),name,info)
HASH="(id)=>{const c=document.getElementById(id).cv;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0,n=0;for(let i=3;i<d.length;i+=4){if(d[i]){n++;h=(h*31+i)>>>0}}return [h,n]}"
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(**({'executable_path':CHROME,'args':['--no-sandbox']} if CHROME else {}))
    # ---------- bench: API ----------
    pg=await b.new_page(viewport={'width':900,'height':800}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    await pg.goto(BENCH); await pg.wait_for_timeout(400)
    ver=await pg.evaluate("HUD.version")   # the project's root kit is 2.5.0; the published Ghostline artifact still bundles 2.3.0
    ok('version 2.3.0 – 2.5.0', ver in ('2.3.0','2.3.1','2.4.0','2.5.0'), ver)
    ok('defined + canvas', await pg.evaluate("!!customElements.get('hud-globe') && g.cv instanceof HTMLCanvasElement"))
    ok('signal none before data', await pg.evaluate("g.getAttribute('data-signal')")=='none')
    ok('aria awaiting signal', 'awaiting signal' in await pg.evaluate("g.getAttribute('aria-valuetext')"))
    ok('role slider + tabindex', await pg.evaluate("g.getAttribute('role')+g.getAttribute('tabindex')")=='slider0')
    ok('demo is live with 14 pts', await pg.evaluate("d.getAttribute('data-signal')+d.points.length")=='live14')
    h=await pg.evaluate(HASH,'g'); ok('wireframe drawn with no data', h[1]>2000, str(h[1]))
    l0=await pg.evaluate("g.lon"); await pg.wait_for_timeout(1000); l1=await pg.evaluate("g.lon")
    ok('spins at ~spin deg/s', 15<((l1-l0)%360)<25, f'{(l1-l0)%360:.1f} deg in 1s at spin=20')
    await pg.evaluate("g.setPoints([{lon:0,lat:0,value:1,label:'A'},{lon:'x',lat:1},null,{lon:5},{lon:20,lat:999,value:9,size:-3,label:'<img src=x onerror=window.pwn=1>'},{lon:NaN,lat:NaN}])")
    ok('bad rows dropped, values clamped', await pg.evaluate("JSON.stringify(g.points.map(p=>[p.lat,p.value,p.size]))")=='[[0,1,0],[90,1,0]]', await pg.evaluate("JSON.stringify(g.points)"))
    await pg.wait_for_timeout(100)
    ok('markup label inert', await pg.evaluate("!window.pwn && g.querySelectorAll('*').length===1"))
    ok('signal live after setPoints', await pg.evaluate("g.getAttribute('data-signal')")=='live')
    for bad in ["null","undefined","'str'","42","{}","[]"]:
        await pg.evaluate(f"g.setPoints({bad})")
    ok('garbage setPoints -> empty, no throw', await pg.evaluate("g.points.length")==0 and not errs, str(errs))
    await pg.evaluate("g.points=[{lon:0,lat:0,value:.5,label:'A'}]")
    # stop / start
    await pg.evaluate("g.stop()"); await pg.wait_for_timeout(2800); a=await pg.evaluate("g.lon"); await pg.wait_for_timeout(500); c=await pg.evaluate("g.lon")
    ok('stop() eases to rest', abs(a-c)<0.05 and await pg.evaluate("g.hasAttribute('stopped')"), f'{a-c:.3f}')
    n=await pg.evaluate("(()=>{let n=0;const o=g.ctx.clearRect;g.ctx.clearRect=function(){n++;return o.apply(this,arguments)};return new Promise(r=>setTimeout(()=>{g.ctx.clearRect=o;r(n)},600))})()")
    ok('held globe paints nothing', n==0, f'{n} paints in 600ms')
    cv=await pg.evaluate("(()=>{window.cv0=g.cv;g.tilt=40;g.label='X';return new Promise(r=>setTimeout(()=>r(g.cv===cv0&&g.tilt===40&&g.getAttribute('aria-label')==='X'),100))})()")
    ok('config change keeps canvas, applies', cv)
    await pg.evaluate("g.setAttribute('lon','-122')"); await pg.wait_for_timeout(80)
    ok('lon attribute re-centres', abs(await pg.evaluate("g.lon")+122)<0.01)
    await pg.evaluate("g.tilt=18;g.rotateTo(540)"); ok('rotateTo wraps', abs(abs(await pg.evaluate("g.lon"))-180)<1e-6)
    await pg.evaluate("g.rotateTo('junk');g.rotateBy('junk')"); ok('junk rotate ignored', abs(abs(await pg.evaluate("g.lon"))-180)<1e-6)
    # ---------- mouse drag ----------
    await pg.evaluate("g.rotateTo(0)"); box=await pg.evaluate("(()=>{const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,g._R]})()")
    x,y,R=box; ev=[]
    await pg.evaluate("window.ev=[];g.addEventListener('rotate',e=>ev.push(e.detail.source+':'+e.detail.stopped))")
    await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+50,y,steps=5); await pg.wait_for_timeout(200)
    lon=await pg.evaluate("g.lon"); exp=-50/R*57.2958
    ok('mouse drag right turns surface right 1:1', abs(lon-exp)<0.5, f'lon {lon:.2f} expected {exp:.2f}')
    ok('grabbing cursor while held', await pg.evaluate("g.hasAttribute('data-drag')"))
    await pg.mouse.move(x-50,y,steps=5); await pg.wait_for_timeout(200); lon=await pg.evaluate("g.lon")
    ok('drag back the other way', abs(lon+exp)<0.5, f'{lon:.2f}')
    await pg.mouse.up(); await pg.wait_for_timeout(600)
    ok('slow release: no drift, stays stopped', abs(await pg.evaluate("g.lon")-lon)<0.2 and await pg.evaluate("g.stopped"))
    # tap toggles
    await pg.mouse.click(x,y); await pg.wait_for_timeout(1200)
    a=await pg.evaluate("g.lon"); await pg.wait_for_timeout(500); c=await pg.evaluate("g.lon")
    ok('tap resumes spin', not await pg.evaluate("g.stopped") and abs(c-a)>3, f'{c-a:.2f}')
    # press holds while spinning
    await pg.mouse.down(); await pg.wait_for_timeout(700); a=await pg.evaluate("g.lon"); await pg.wait_for_timeout(300); c=await pg.evaluate("g.lon")
    ok('press-and-hold freezes a spinning globe', a==c)
    await pg.mouse.move(x+3,y); await pg.wait_for_timeout(600); await pg.mouse.up()   # long press, not a tap
    await pg.wait_for_timeout(1300); a=await pg.evaluate("g.lon"); await pg.wait_for_timeout(300); c=await pg.evaluate("g.lon")
    ok('long press release resumes spin (not a toggle)', not await pg.evaluate("g.stopped") and abs(c-a)>2)
    # flick
    await pg.evaluate("g.stop()"); await pg.wait_for_timeout(2800); a=await pg.evaluate("g.lon")
    await pg.mouse.move(x,y); await pg.mouse.down()
    for i in range(1,9): await pg.mouse.move(x+i*12,y)
    await pg.mouse.up(); c=await pg.evaluate("g.lon"); await pg.wait_for_timeout(400); e=await pg.evaluate("g.lon"); await pg.wait_for_timeout(2500); f1=await pg.evaluate("g.lon"); await pg.wait_for_timeout(300); f2=await pg.evaluate("g.lon")
    d1=((e-c+540)%360)-180
    ok('flick carries inertia in drag direction', d1<-2, f'coasted {d1:.1f} deg')
    ok('inertia decays to rest when stopped', abs(f2-f1)<0.05)
    ok('rotate events', await pg.evaluate("ev.join()")=='drag:true,tap:false,drag:false,drag:true', await pg.evaluate("ev.join()"))
    # right button ignored
    await pg.wait_for_timeout(1200)
    a=await pg.evaluate("g.lon"); await pg.mouse.move(x,y); await pg.mouse.down(button='right'); await pg.mouse.move(x+40,y); await pg.mouse.up(button='right')
    ok('right button does not drag', await pg.evaluate("g.lon")==a)
    # keyboard
    await pg.evaluate("g.rotateTo(0);g.focus()"); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Shift+ArrowLeft')
    ok('arrow keys step', abs(await pg.evaluate("g.lon")+20)<1e-6)
    await pg.keyboard.press('Home'); ok('home -> lon attr', abs(await pg.evaluate("g.lon")+122)<1e-6); await pg.keyboard.press('Space'); ok('space toggles', not await pg.evaluate("g.stopped"))
    ok('aria follows', await pg.evaluate("g.getAttribute('aria-valuenow')")=='-122' and 'rotating' in await pg.evaluate("g.getAttribute('aria-valuetext')"), await pg.evaluate("g.getAttribute('aria-valuetext')"))
    # drag off
    await pg.evaluate("g.stop();g.drag=false"); await pg.wait_for_timeout(2800); a=await pg.evaluate("g.lon"); await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+40,y); await pg.mouse.up()
    ok('drag=off inert + untabbable', await pg.evaluate("g.lon")==a and await pg.evaluate("!g.hasAttribute('tabindex')")); await pg.evaluate("g.drag=true")
    # paused clock: interaction still paints
    await pg.evaluate("HUD.pause()"); await pg.wait_for_timeout(100); h0=await pg.evaluate(HASH,'g')
    await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+60,y,steps=4); await pg.wait_for_timeout(150); h1=await pg.evaluate(HASH,'g'); await pg.mouse.up()
    ok('HUD.pause: drag still repaints', h0!=h1)
    await pg.evaluate("g.setPoints([{lon:g.lon,lat:0,value:1,size:1}])"); await pg.wait_for_timeout(100); ok('HUD.pause: setPoints repaints', await pg.evaluate(HASH,'g')!=h1)
    await pg.evaluate("HUD.play()")
    # paused attribute
    await pg.evaluate("g.paused=true"); await pg.wait_for_timeout(100); h0=await pg.evaluate(HASH,'g'); await pg.evaluate("g.rotateBy(30)"); await pg.wait_for_timeout(100)
    ok('paused attr: rotateBy still repaints', await pg.evaluate(HASH,'g')!=h0); await pg.evaluate("g.paused=false")
    # lifecycle
    ok('pre-upgrade points survive', await pg.evaluate("(()=>{slot.appendChild(early);return early.points.length===1&&early.points[0].label==='EARLY'})()"))
    ok('disconnect unsubscribes, reconnect resumes', await pg.evaluate("(()=>{const n=HUD.stats().elements;early.remove();const m=HUD.stats().elements;slot.appendChild(early);return n-m===1&&HUD.stats().elements===n&&early.querySelectorAll('canvas').length===1})()"))
    # resize
    await pg.evaluate("g.parentNode.style.width='250px'"); await pg.wait_for_timeout(200)
    ok('resize re-fits backing store', await pg.evaluate("g.cv.width===Math.round(g.clientWidth*g.density)&&g.clientWidth===250"))
    # theme
    await pg.evaluate("g.style.setProperty('--hud-crit','#00ff00');g.setPoints([{lon:g.lon,lat:0,value:1,size:1,state:'crit'}]);g.refresh()")
    px=await pg.evaluate("(()=>{const c=g.cv,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<40&&d[i+1]>200&&d[i+2]<40&&d[i+3]>200)n++;return n})()")
    ok('scoped token override recolours spikes', px>20, f'{px} px');
    mt=await pg.evaluate("(()=>{const m=document.createElement('hud-meter');m.setAttribute('max','500');m.setAttribute('smooth','0');slot.appendChild(m);const out=[];for(const v of [98,1,499,250,0]){m.push(v/500);m.advance(0);m.render(0,0);out.push(parseInt(m.rd2.textContent))}m.setAttribute('max','7');return new Promise(r=>setTimeout(()=>{for(const v of [0,1,2,3,4,5,6,7]){m.push(v/7);m.advance(0);m.render(0,0);out.push(parseInt(m.rd2.textContent))}m.remove();r(out.join())},80))})()")
    ok('hud-meter prints the fed integer at any max', mt=='98,1,499,250,0,0,1,2,3,4,5,6,7', mt)
    lr=await pg.evaluate("(()=>{const m=document.createElement('hud-load-ring');m.setAttribute('smooth','0');slot.appendChild(m);const out=[];for(const v of [.45,.01,.99,.5]){m.push(v);m.advance(0);m.render(0,0);out.push(m.val.textContent)}m.remove();return out.join()})()")
    ok('hud-load-ring prints the fed percent', lr=='45%,1%,99%,50%', lr)
    ok('threshold colour from value', await pg.evaluate("g.state(.95)+g.state(.8)+g.state(.1)")=='critwarnok')
    # perf
    await pg.evaluate("g.parentNode.style.width='400px';g.start();g.setPoints(Array.from({length:120},(_,i)=>({lon:i*3-180,lat:Math.sin(i)*60,value:Math.random(),size:Math.random(),label:'P'+i})))"); await pg.wait_for_timeout(200)
    ms=await pg.evaluate("(()=>{const t=performance.now();for(let i=0;i<200;i++){g.glon=i*1.7-170;g.render(0,0)}return (performance.now()-t)/200})()")
    ok('draw cost per frame', ms<4, f'{ms:.2f} ms with 120 points at {await pg.evaluate("g.cv.width+chr(120)+g.cv.height".replace("chr(120)","\"x\""))}')
    await pg.screenshot(path='shots/bench.png',clip={'x':0,'y':0,'width':460,'height':720})
    ok('bench: no console/page errors', not errs, str(errs[:3]))
    await pg.close()
    # ---------- touch ----------
    ctx=await b.new_context(viewport={'width':500,'height':800},has_touch=True,is_mobile=True); pg=await ctx.new_page(); await pg.goto(BENCH); await pg.wait_for_timeout(300)
    await pg.evaluate("g.setAttribute('spin','0');g.rotateTo(0)"); x,y,R=await pg.evaluate("(()=>{const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,g._R]})()")
    cdp=await ctx.new_cdp_session(pg)
    async def touch(t,pts): await cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[{'x':px_,'y':py_} for px_,py_ in pts]})
    await touch('touchStart',[(x,y)])
    for i in range(1,7): await touch('touchMove',[(x-i*10,y)]); await pg.wait_for_timeout(40)
    await pg.wait_for_timeout(250); lon=await pg.evaluate("g.lon"); await touch('touchEnd',[]); exp=60/R*57.2958
    ok('touch drag left turns surface left 1:1', abs(lon-exp)<1.0, f'lon {lon:.2f} expected {exp:.2f}')
    await pg.wait_for_timeout(500); await pg.touchscreen.tap(x,y); await pg.wait_for_timeout(100)
    ok('touch tap toggles hold', await pg.evaluate("g.stopped"))
    sy=await pg.evaluate("scrollY"); await touch('touchStart',[(x,y)])
    for i in range(1,8): await touch('touchMove',[(x,y-i*25)]); await pg.wait_for_timeout(30)
    await touch('touchEnd',[]); await pg.wait_for_timeout(300)
    ok('vertical swipe still scrolls the page', await pg.evaluate("scrollY")>sy+50 and not await pg.evaluate("g._held"), f'scrollY {await pg.evaluate("scrollY")}')
    await ctx.close()
    # ---------- reduced motion ----------
    ctx=await b.new_context(viewport={'width':900,'height':800},reduced_motion='reduce'); pg=await ctx.new_page(); await pg.goto(BENCH); await pg.wait_for_timeout(300)
    a=await pg.evaluate("g.lon"); await pg.wait_for_timeout(500)
    ok('reduced motion: no auto-spin', await pg.evaluate("g.lon")==a and 'still' in await pg.evaluate("g.getAttribute('aria-valuetext')"))
    x,y,R=await pg.evaluate("(()=>{const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,g._R]})()"); h0=await pg.evaluate(HASH,'g')
    await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+70,y,steps=4); await pg.wait_for_timeout(150); await pg.mouse.up(); await pg.wait_for_timeout(100)
    ok('reduced motion: drag works and repaints', await pg.evaluate(HASH,'g')!=h0 and abs(await pg.evaluate("g.lon")-a)>10)
    await ctx.close()
    # ---------- deck: five bays, fitted whole ----------
    async def deck(name,viewport,opts):
      ctx=await b.new_context(viewport=viewport,**opts); pg=await ctx.new_page(); errs=[]; warns=[]
      pg.on('pageerror',lambda e:errs.append(str(e)))
      pg.on('console',lambda m:(errs if m.type=='error' else warns).append(m.text) if m.type in('error','warning') else None)
      await pg.route('**/*',lambda r: r.continue_() if r.request.url.startswith('file:') else r.abort())
      await pg.goto(DECK); await pg.wait_for_timeout(1500)
      return ctx,pg,errs,warns
    sheet="[!dr.hidden,drt.textContent]"
    for name,opts in [('deck',{}),('deck-reduced',{'reduced_motion':'reduce'})]:
      ctx,pg,errs,warns=await deck(name,FIT,opts)
      real=[e for e in errs if 'net::ERR' not in e and 'Failed to load resource' not in e]
      ok(name+': no script errors (network blocked)', not real, str(real[:3])); ok(name+': no renderer warnings', not warns, str(warns[:3]))
      ok(name+': title', await pg.title()=='Ghostline: Global Overwatch Demo')
      lay=await pg.evaluate("(()=>{const n=s=>document.querySelectorAll(s).length;return [n('#stage>section.bay'),stage.offsetWidth,stage.offsetHeight,n('hud-panel'),n('hud-globe'),n(':not(:defined)'),!!document.getElementById('bay4'),!!document.getElementById('bay5')]})()")
      ok(name+': five bays and three globes on a 4000x640 stage', lay==[5,4000,640,32,3,0,True,True], str(lay))
      fitv=await pg.evaluate("[vp.scrollWidth-vp.clientWidth,globe.getBoundingClientRect().width/globe.offsetWidth]")
      ok(name+': a 4:1 viewport shows the whole deck, nothing scrolls', fitv[0]<=1 and abs(fitv[1]-0.6)<0.01, str(fitv))
      info=await pg.evaluate("(()=>{const g=document.getElementById('globe');return [g.points.length,g.getAttribute('data-signal'),g.cv.width,g.cv.height,g.clientWidth,g.clientHeight,document.querySelectorAll(':not(:defined)').length]})()")
      ok(name+': globe fed from DShield snapshot', info[0]>0 and info[1]=='live' and info[2:6]==[925,760,370,304] and info[6]==0, str(info))
      r=await pg.evaluate("(()=>{const g=document.getElementById('globe'),r=g.getBoundingClientRect();return [r.x+r.width*.6,r.y+r.height/2,g._R,r.width/g.offsetWidth]})()"); x,y,R,sc=r
      if name=='deck':
        a=await pg.evaluate("globe.lon"); await pg.wait_for_timeout(500); ok('deck: globe spins', abs(await pg.evaluate("globe.lon")-a)>1)
      else:
        ok('deck-reduced: faces busiest source', abs(await pg.evaluate("globe.lon - globe.points[0].lon"))<0.01)
      await pg.mouse.move(x,y); await pg.mouse.down(); l0=await pg.evaluate("globe.lon"); await pg.mouse.move(x+40,y,steps=4); await pg.wait_for_timeout(150); l1=await pg.evaluate("globe.lon")
      exp=-40/(R*sc)*57.2958; d=((l1-l0+540)%360)-180
      ok(name+': drag 1:1 inside the scaled stage', abs(d-exp)<0.6, f'{d:.2f} vs {exp:.2f} (stage scale {sc:.2f})')
      await pg.mouse.up(); await pg.mouse.click(x,y); await pg.wait_for_timeout(100)
      ok(name+': tap holds + hint follows', await pg.evaluate("globe.stopped && getComputedStyle(document.querySelector('.h-hold')).display+getComputedStyle(document.querySelector('.h-run')).display")=='inlinenone')
      ok(name+': a tap on the globe opens no sheet', await pg.evaluate("dr.hidden"))
      tv=await pg.evaluate("(()=>{const rd=id=>[...document.getElementById(id).querySelectorAll('text')].map(t=>t.textContent).join('|');return [rd('m_nws'),D('nws').land,rd('m_fee'),D('fees').fast,rd('ring'),Math.round(ring.value*100)]})()")
      ok(name+': meters print the value they were fed', (str(tv[1])+' ') in tv[0] and ('|'+str(tv[3])+' ') in tv[2] and (str(tv[5])+'%') in tv[4], str(tv))
      # globe overlays: captions pass the pointer through to the globe; the rows inside them are drill targets
      cap=await pg.evaluate("(()=>{const r=document.querySelector('#globewrap .ov.k').getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+4);return e.tagName+'#'+((e.closest('hud-globe')||{}).id||'')})()")
      ok(name+': overlay captions do not block the globe', cap=='CANVAS#globe', cap)
      ox,oy=await pg.evaluate("(()=>{const r=g_cc.getBoundingClientRect();return [r.x+10,r.y+12]})()")
      row=await pg.evaluate(f"((document.elementFromPoint({ox},{oy}).closest('[data-d]')||{{dataset:{{}}}}).dataset.d)||''")
      await pg.evaluate("globe.start()"); await pg.mouse.click(ox,oy); await pg.wait_for_timeout(150); sh=await pg.evaluate("[!dr.hidden,drtag.textContent,globe.stopped]")
      ok(name+': overlay rows are drill targets, not globe taps', row.startswith('cc:') and sh[0] and sh[1].endswith(row[3:]) and not sh[2], f'{row} {sh}')
      await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
      # every bay
      st=await pg.evaluate("(()=>{const a=[...document.querySelectorAll('[data-signal]')];return [a.length,a.filter(e=>e.getAttribute('data-signal')!=='live').map(e=>e.id||e.tagName)]})()")
      ok(name+': every instrument in all five bays has real data', st[0]>=50 and not st[1], f'{st[0]} instruments, not live: {st[1]}')
      bad=await pg.evaluate("[...document.querySelectorAll('#stage *')].filter(e=>!e.children.length&&/NaN|undefined|Infinity|\\[object/.test(e.textContent)).map(e=>e.textContent.slice(0,40))")
      ok(name+': no NaN/undefined in any readout', not bad, str(bad[:4]))
      ov=await pg.evaluate("[...document.querySelectorAll('hud-panel')].filter(p=>p.scrollHeight>p.clientHeight+1||p.scrollWidth>p.clientWidth+1).map(p=>p.getAttribute('label')+' '+p.scrollHeight+'>'+p.clientHeight+' '+p.scrollWidth+'>'+p.clientWidth)")
      ok(name+': no panel overflows', not ov, str(ov))
      # bay 3: the conflict globe (GDELT)
      cf=await pg.evaluate("(()=>{const c=D('conflict'),g=cglobe;return [c.spots.length,g.points.length,g.getAttribute('data-signal'),g.cv.width===Math.round(g.clientWidth*g.density),document.querySelectorAll('#c_top .cr').length,c_sum.textContent,c.articles,c.countries,p_conf.getAttribute('tag')]})()")
      ok(name+': conflict globe fed from the GDELT snapshot', cf[0]>0 and cf[1]==cf[0] and cf[2]=='live' and cf[3], str(cf[:4]))
      ok(name+': conflict panel lists the top hotspots and the totals', cf[4]==min(5,cf[0]) and str(cf[6]) in cf[5].replace(',','') and (str(cf[7])+' COUNTRIES') in cf[5] and (str(cf[0])+' HOTSPOTS') in cf[8], str(cf[4:]))
      if name=='deck':
        a=await pg.evaluate("cglobe.lon"); await pg.wait_for_timeout(500); ok('deck: conflict globe spins', abs(await pg.evaluate("cglobe.lon")-a)>0.5)
      else:
        ok('deck-reduced: conflict globe faces the top hotspot', abs(await pg.evaluate("cglobe.lon - D('conflict').spots[0].lon"))<0.01)
      cx_,cy_=await pg.evaluate("(()=>{const r=c_top.firstElementChild.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
      await pg.mouse.click(cx_,cy_); await pg.wait_for_timeout(150); cs=await pg.evaluate("[!dr.hidden,drt.textContent,drtag.textContent,D('conflict').spots[0].name]"); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
      ok(name+': a hotspot row opens that place', cs[0] and cs[1]==cs[3] and '#1 OF '+str(cf[0]) in cs[2], str(cs))
      # a tap on a spike selects it: the sheet opens and the hold state is left as it was
      await pg.evaluate("cglobe.stop()"); await pg.wait_for_timeout(1500); await pg.evaluate("cglobe.rotateTo(D('conflict').spots[0].lon)"); await pg.wait_for_timeout(150)
      sx,sy=await pg.evaluate("(()=>{const g=cglobe,s=D('conflict').spots[0],b=g.getBoundingClientRect(),sc=b.width/g.offsetWidth,R=Math.PI/180,w=g.clientWidth,h=g.clientHeight;const Rc=+g.getAttribute('r')*Math.min(w,h),cT=Math.cos(g.tilt*R),sT=Math.sin(g.tilt*R),p=s.lat*R;return [b.left+(+g.getAttribute('cx')*w)*sc,b.top+(+g.getAttribute('cy')*h-(cT*Math.sin(p)-sT*Math.cos(p))*Rc)*sc]})()")
      await pg.mouse.click(sx,sy); await pg.wait_for_timeout(200); sp=await pg.evaluate("[!dr.hidden,drt.textContent,cglobe.stopped]"); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
      ok(name+': a tap on a spike opens its sheet without toggling the hold', sp[0] and sp[1]==cs[3] and sp[2], str(sp))
      await pg.evaluate("cglobe.start()")
      # bay 4: the market
      mk=await pg.evaluate("(()=>{const ids=Object.keys(CRASH.series),t=[...document.querySelectorAll('#cw_tiles>hud-panel.tile')];const sc=t.map(p=>+(p.querySelector('hud-status').getAttribute('meta').match(/SCORE (\\d+)/)||[])[1]);return [ids.length,t.length,ids.filter(i=>!document.getElementById('cwr_'+i)||!document.getElementById('cws_'+i)),sc,+cw_dial.getAttribute('aria-valuenow'),(cw_counts.textContent.match(/\\d+(?= \\/ )/g)||[]).map(Number)]})()")
      avg=sum(mk[3])/max(1,len(mk[3]))
      ok(name+': market bay has one tile per Crash Watch series', mk[0]==10 and mk[1]==10 and not mk[2], str(mk[:3]))
      ok(name+': composite is the average of the tile scores', all(isinstance(v,(int,float)) and 0<=v<=100 for v in mk[3]) and abs(mk[4]-avg)<=1, f'dial {mk[4]} vs avg {avg:.1f} of {mk[3]}')
      ok(name+': by-state counts add up to the tiles', sum(mk[5])==mk[1], str(mk[5]))
      # bay 5: the wire
      ww=await pg.evaluate("(()=>{const w=D('wire'),n=s=>document.querySelectorAll(s).length;return [w.items.length,w.src.length,p_wire.getAttribute('tag'),n('#ww_log article.item'),n('#ww_chips .chip'),n('#ww_src hud-status'),ww_globe.points.length,ww_globe.getAttribute('data-signal'),ww_globe.cv.width===Math.round(ww_globe.clientWidth*ww_globe.density)]})()")
      ok(name+': wire log is fed from the snapshot', ww[0]>0 and ww[2].startswith(str(ww[0])+' HEADLINES') and ww[3]>0, str(ww[:4]))
      ok(name+': one chip and one status per wire source', ww[4]==ww[1] and ww[5]==ww[1], str(ww[1:6]))
      ok(name+': origin globe fed from publisher desks', ww[6]>0 and ww[7]=='live' and ww[8], str(ww[6:]))
      if name=='deck':
        a=await pg.evaluate("ww_globe.lon"); await pg.wait_for_timeout(500); ok('deck: origin globe spins', abs(await pg.evaluate("ww_globe.lon")-a)>0.5)
      await pg.fill('#ww_q','zzzqqq'); await pg.wait_for_timeout(150); f0=await pg.evaluate("[p_wire.getAttribute('tag'),document.querySelectorAll('#ww_log article.item').length,!!document.querySelector('#ww_log .ww_empty')]")
      await pg.fill('#ww_q',''); await pg.wait_for_timeout(150); f1=await pg.evaluate("[p_wire.getAttribute('tag'),document.querySelectorAll('#ww_log article.item').length]")
      ok(name+': wire filter narrows the log and clears', f0[0].startswith('0 OF '+str(ww[0])) and f0[1]==0 and f0[2] and f1==[ww[2],ww[3]], f'{f0} -> {f1}')
      await pg.click('#ww_chips .chip'); await pg.wait_for_timeout(150); c0=await pg.evaluate("[p_wire.getAttribute('tag'),document.querySelector('#ww_chips .chip').getAttribute('aria-pressed'),dr.hidden]")
      await pg.click('#ww_chips .chip'); await pg.wait_for_timeout(150); c1=await pg.evaluate("[p_wire.getAttribute('tag'),document.querySelector('#ww_chips .chip').getAttribute('aria-pressed')]")
      m=re.match(r'(\d+) OF (\d+) ',c0[0])
      ok(name+': source chip toggles a source off and on', bool(m) and int(m.group(1))<int(m.group(2))==ww[0] and c0[1]=='false' and c0[2] and c1==[ww[2],'true'], f'{c0} -> {c1}')
      # drill-down sheets
      await pg.click('#p_kev .hud-panel-bar'); await pg.wait_for_timeout(150); s1=await pg.evaluate(sheet); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100); s2=await pg.evaluate("dr.hidden")
      ok(name+': a panel opens its detail sheet, Escape closes it', s1[0] and len(s1[1])>0 and s2, str(s1))
      await pg.click('#cw_tiles hud-panel.tile .hud-panel-bar'); await pg.wait_for_timeout(150); s3=await pg.evaluate(sheet); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
      await pg.click('#ww_log article.item h3'); await pg.wait_for_timeout(150); s4=await pg.evaluate(sheet); await pg.click('#drx'); await pg.wait_for_timeout(100)
      ok(name+': market tiles and wire items open sheets too', s3[0] and len(s3[1])>0 and s4[0] and len(s4[1])>0 and await pg.evaluate("dr.hidden"), f'{s3} {s4}')
      real=[e for e in errs if 'net::ERR' not in e and 'Failed to load resource' not in e]
      ok(name+': no script errors after interaction', not real, str(real[:3]))
      await pg.evaluate("globe.start()"); await pg.wait_for_timeout(300)
      await pg.screenshot(path=f'shots/{name}.png')
      for bay,sel in [('globe','p_globe'),('conflict','p_conf'),('market','bay4'),('wire','bay5')]:
        gb=await pg.evaluate("(id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})",sel)
        await pg.screenshot(path=f'shots/{name}-{bay}.png',clip=gb)
      await ctx.close()
    # ---------- deck: narrower than 4:1, fit height and pan ----------
    for name,opts in [('pan',{}),('pan-reduced',{'reduced_motion':'reduce'})]:
      ctx,pg,errs,warns=await deck(name,PAN,opts)
      pv=await pg.evaluate("[vp.scrollWidth,vp.clientWidth,globe.getBoundingClientRect().width/globe.offsetWidth]")
      ok(name+': a 2:1 viewport fits height and scrolls sideways', pv[0]>pv[1]+1000 and abs(pv[2]-1)<0.01, str(pv))
      a=await pg.evaluate("vp.scrollLeft"); await pg.wait_for_timeout(1500); c=await pg.evaluate("vp.scrollLeft")
      if name=='pan':
        ok('pan: the deck drifts on its own', c-a>20, f'{a:.0f} -> {c:.0f} px in 1.5 s')
        await pg.keyboard.press('Shift'); await pg.wait_for_timeout(100); d0=await pg.evaluate("vp.scrollLeft"); await pg.wait_for_timeout(800); d1=await pg.evaluate("vp.scrollLeft")
        ok('pan: any key or press stops the drift', d0==d1, f'{d0:.0f} -> {d1:.0f}')
        await pg.evaluate("vp.scrollLeft=vp.scrollWidth"); await pg.wait_for_timeout(200)
        vis=await pg.evaluate("(()=>{const r=bay5.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})()")
        ok('pan: the last bay can be scrolled fully into view', vis)
        await pg.screenshot(path='shots/pan-end.png')
      else:
        ok('pan-reduced: no auto-pan under reduced motion', a==c, f'{a:.0f} -> {c:.0f}')
      real=[e for e in errs if 'net::ERR' not in e and 'Failed to load resource' not in e]
      ok(name+': no script errors', not real, str(real[:3]))
      await ctx.close()
    await b.close()
  f=[r for r in res if not r[1]]; print(f'\n{len(res)-len(f)}/{len(res)} passed'); json.dump(res,open('results.json','w'))
  return len(f)
sys.exit(min(asyncio.run(main()), 1))
