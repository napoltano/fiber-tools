# Service worker vero: apertura dalla copia sul telefono, pagine che non si mescolano, avviso di aggiornamento.
from playwright.sync_api import sync_playwright
import os, time, subprocess
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.join(HERE,'..'); FLAG='/tmp/ft_slow_'+str(os.getpid())
srv=subprocess.Popen(['python3',os.path.join(HERE,'_slowserver.py'),'8779',ROOT],env={**os.environ,'SLOW_FLAG':FLAG}); time.sleep(1)
BASE='http://localhost:8779/'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(viewport={'width':390,'height':844})
    c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_onboarded','1')")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(1500)
    pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.wait_for_timeout(2500)
    pg.reload(); pg.wait_for_timeout(1500)
    check('il service worker controlla la pagina', pg.evaluate("!!navigator.serviceWorker.controller"))
    # il simulatore non deve finire nella copia della pagina principale
    pg.goto(BASE+'sim.html'); pg.wait_for_timeout(1500)
    cached=pg.evaluate("caches.open(APP_BUILD_SW||'x').then(()=>1).catch(()=>0)") if False else None
    c.set_offline(True)
    pg.goto(BASE); pg.wait_for_timeout(1500)
    check('offline: si apre Fiber Tools (non il simulatore)', pg.locator('#homeScreen').count()==1, pg.title())
    c.set_offline(False)
    # server lentissimo (8 s per la pagina): si apre lo stesso subito dalla copia sul telefono
    open(FLAG,'w').close()
    t0=time.time(); pg.goto(BASE, wait_until='domcontentloaded', timeout=60000); dt=time.time()-t0
    os.remove(FLAG)
    check(f'con rete lentissima si apre subito dalla copia ({dt:.1f} s invece di 8)', dt<3 and pg.locator('#homeScreen').count()==1, dt)
    pg.wait_for_timeout(9000)
    # versione nuova: il telefono la scarica da solo e compare «Aggiorna»
    swp=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','sw.js'); orig=open(swp).read()
    try:
        open(swp,'w').write(orig.replace("const VERSION = '","const VERSION = 'prova-"))
        pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())"); pg.wait_for_timeout(6000)
        check('versione nuova: compare «Aggiorna»', pg.evaluate("!$('updateBar').hidden"))
        if pg.evaluate("!$('updateBar').hidden"):
            pg.click('#updateBtn'); pg.wait_for_timeout(2500)
        check('tocco Aggiorna: riparte con la versione nuova', pg.evaluate("caches.keys().then(k=>k.some(x=>x.startsWith('prova-')))") and pg.locator('#homeScreen').count()==1)
    finally:
        open(swp,'w').write(orig)
    check('nessun errore', not errs, errs)
    b.close()
srv.kill()
print('FALLITI:', fails or 'nessuno')
