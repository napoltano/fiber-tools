import re
from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
ACC={"token":"TOK","stato":"attivo","ruolo":"proprietario","nome":"MARIO ROSSI","email":"o@x.it","societa":"DITTA"}
sent=[]
def handler(route):
    b=json.loads(route.request.post_data or '{}'); sent.append(b); a=b.get('action')
    body={"status":"success","user":{k:ACC[k] for k in ['email','nome','societa','stato','ruolo']}} if a=='me' else {"status":"success","version":25}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
def ctx(b, lang='it', url='/'):
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.route(re.compile(r'https://[^/]*whatsapp\.com/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='ok'))   # niente redirect esterni durante le prove
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", handler); pg.route("**/wa.me/**", lambda r: r.fulfill(status=200, body='wa'))
    pg.goto('http://127.0.0.1:8765'+url); pg.wait_for_timeout(3000); return c,pg,errs
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    import os
    if os.environ.get('ONLY')=='share': pass
    else:
     pass
    # --- 7 scorciatoie
    m=json.load(open(''+__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','manifest.webmanifest')+''))
    check('manifest: 4 scorciatoie con icone', len(m['shortcuts'])==4 and all(s['icons'] for s in m['shortcuts']))
    for name,scr in [('metro_gps','metroScreen'),('ribattitura','ribattituraScreen'),('posizioni_pfs','pfsPosScreen')]:
        c,pg,errs=ctx(b,url='/?apri='+name)
        pg.wait_for_timeout(1500)
        check(f'scorciatoia {name} apre la schermata', pg.evaluate(f"document.getElementById('{scr}').classList.contains('active')"))
        check(f'scorciatoia {name}: URL ripulito', 'apri=' not in pg.url, pg.url)
        check(f'scorciatoia {name}: nessun errore', not errs, errs); c.close()
    c,pg,errs=ctx(b,url='/?apri=foto_gps'); pg.wait_for_timeout(1500)
    check('scorciatoia foto_gps apre la fotocamera', pg.evaluate("!document.getElementById('geocam').hidden")); c.close()
    # --- 8 annulla
    c,pg,errs=ctx(b)
    pg.evaluate("""(()=>{const a=getPositions(); a['NA_01_TEST']={pfs:'NA_01_TEST',lat:40.85,lng:14.26,note:'NAPOLI · vicino al bar',anello:'NA_01'}; savePositions(a);
      const d=getRibattitureData(); d['NA_01_TEST']={'SP_01':{ottici:[{pte:'1',fibra:'2'}],updatedAt:'x'}}; saveRibattitureData(d); isAdminLoggedIn=true; scriptVersion=25; window.__q0=getQueue? getQueue().length:0;})()""")
    qlen=lambda: pg.evaluate("(JSON.parse(localStorage.getItem('fiber_tools_queue')||'[]')).length")
    q0=qlen()
    pg.evaluate("void deleteSplitter('NA_01_TEST','SP_01')"); pg.wait_for_timeout(300)
    check('ribattitura tolta subito, senza conferma', not pg.evaluate("!!(getRibattitureData()['NA_01_TEST']||{})['SP_01']") and pg.is_hidden('#modal'))
    check('avviso con Annulla', pg.locator('.toast.undo .t-undo').count()==1)
    pg.screenshot(path='/tmp/u_toast.png')
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(400)
    check('Annulla ripristina la ribattitura', pg.evaluate("!!getRibattitureData()['NA_01_TEST']['SP_01']"))
    pg.wait_for_timeout(6500)
    check('dopo Annulla nulla in coda di invio', qlen()==q0, (q0,qlen()))
    pg.evaluate("void deleteSplitter('NA_01_TEST','SP_01')"); pg.wait_for_timeout(6600)
    check('senza Annulla: eliminazione inviata allo scadere', qlen()==q0+1 or any(x.get('action')=='delete' for x in sent), (q0,qlen()))
    q1=qlen()
    pg.evaluate("void deletePosition('NA_01_TEST')"); pg.wait_for_timeout(300)
    check('posizione tolta subito', not pg.evaluate("!!getPositions()['NA_01_TEST']"))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla ripristina la posizione', pg.evaluate("!!getPositions()['NA_01_TEST']"))
    pg.evaluate("void deletePosition('NA_01_TEST')"); pg.wait_for_timeout(200)
    pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    pg.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(300)
    check('app in background: eliminazione confermata subito', qlen()>q1 or sum(1 for x in sent if x.get('action')=='deletePos')>=1, (q1,qlen()))
    pg.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})")
    # modulo ribattitura
    pg.evaluate("document.querySelector('[data-open=\"ribattituraScreen\"]').click()"); pg.wait_for_timeout(800)
    pg.fill('#ribPfsInput','NA_01_999'); pg.fill('#ribPte1','5'); pg.fill('#ribNoteInput','nota prova')
    pg.evaluate("void clearRibForm()"); pg.wait_for_timeout(300)
    check('modulo svuotato senza conferma', pg.input_value('#ribPfsInput')=='' and pg.is_hidden('#modal'))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla ripristina il modulo', pg.input_value('#ribPfsInput')=='NA_01_999' and pg.input_value('#ribPte1')=='5' and pg.input_value('#ribNoteInput')=='nota prova')
    # schema giunzione
    pg.evaluate("goHome()"); pg.wait_for_timeout(300); pg.evaluate("document.querySelector('[data-open=\"spliceScreen\"]').click()"); pg.wait_for_timeout(800)
    n0=pg.evaluate("sj.outs.length"); pg.click('#sjAddOut'); pg.wait_for_timeout(200); n1=pg.evaluate("sj.outs.length")
    pg.locator('#sjOuts [data-del]').last.click(); pg.wait_for_timeout(300)
    check('cavo rimosso senza conferma', pg.evaluate("sj.outs.length")==n1-1 and pg.is_hidden('#modal'), (n0,n1))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla rimette il cavo', pg.evaluate("sj.outs.length")==n1)
    pg.click('#sjResetBtn'); pg.wait_for_timeout(300); pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla dopo «Nuovo schema»', pg.evaluate("sj.outs.length")==n1)
    # metro punti
    pg.evaluate("mt.mode='map'; mt.pts=[{lat:40.85,lng:14.26,label:'POZZETTO 1'},{lat:40.851,lng:14.261,label:'PALO'}]; mtDelStop(0)"); pg.wait_for_timeout(300)
    check('punto metro tolto', pg.evaluate("mt.pts.length")==1)
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla rimette il punto al suo posto', pg.evaluate("mt.pts.length===2 && mt.pts[0].label==='POZZETTO 1'"))
    check('nessun errore (annulla)', not errs, errs); c.close()
    # --- 10 invio PFS
    for lang in ['it','en']:
        c,pg,errs=ctx(b,lang)
        pg.evaluate("""(()=>{const a=getPositions(); a['NA_01_TEST']={pfs:'NA_01_TEST',lat:40.85,lng:14.26,note:'NAPOLI · chiave dal portiere',anello:'NA_01'}; savePositions(a);})()""")
        pg.evaluate("void openPosSheet('NA_01_TEST')"); pg.wait_for_timeout(600)
        check(lang+': un solo tasto Invia nella scheda', pg.locator('#modalBody [data-ps="share"]').count()==1 and pg.locator('#modalBody [data-ps="link"]').count()==0)
        pg.click('#modalBody [data-ps="share"]'); pg.wait_for_timeout(500)
        prev=pg.inner_text('.share-prev')
        check(lang+': messaggio completo', 'NA_01_TEST' in prev and 'maps/dir' in prev and '#pfs=NA_01_TEST' in prev and 'portiere' in prev, prev)
        pg.screenshot(path=f'/tmp/u_share_{lang}.png')
        with c.expect_page(timeout=5000) as pi: pg.click('.btn-wa')
        pop=pi.value
        try: pop.wait_for_url('https://**whatsapp.com/**', timeout=5000)
        except Exception: pass
        wa=pop.url
        check(lang+': WhatsApp con il testo', wa.startswith('https://api.whatsapp.com/send') and 'NA_01_TEST' in wa and '%EF%BF%BD' not in wa and ('%F0%9F%93%8D' in wa or '📍' in wa), wa[:120])
        check(lang+': nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
