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
