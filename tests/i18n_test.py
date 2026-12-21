from playwright.sync_api import sync_playwright
import json, re, sys
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:600]}'),flush=True); fails+=(not c)
TILE=open(''+__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'tile.png')+'','rb').read()
ACC={"token":"t","stato":"attivo","ruolo":"proprietario","nome":"Massimiliano Marigliano","email":"m@x.it"}
POS={"NA_01_05":{"pfs":"NA_01_05","lat":40.85005,"lng":14.27,"anello":"NA_01"}}
IT=re.compile(r"\b(il|di|per|della|delle|dei|nel|nella|sono|non|con|che|una|questo|questa|tocca|salva|cerca|aggiungi|elenco|posizione|posizioni|ribattitura|fibra|fibre|tubetto|cavo|giunzione|scheda|chiudi|annulla|serve|telefono|mappa|accedi|nessun|nessuna)\b", re.I)
GET_TEXT="""() => { const out=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); let n;
  while((n=w.nextNode())){ const p=n.parentElement; if(!p||['SCRIPT','STYLE','TEXTAREA'].includes(p.tagName)) continue;
    if(p.closest('[hidden],.screen:not(.active),#modal[hidden],#geocam[hidden],#sjVoice[hidden],[data-noi18n]')) continue;
    const r=p.getBoundingClientRect(); if(!r.width&&!r.height) continue; const t=n.data.trim(); if(t.length>2) out.push(t);}
  document.querySelectorAll('[placeholder]').forEach(e=>{ if(!e.closest('[hidden],.screen:not(.active)')) out.push(e.placeholder)}); return out; }"""
lang=sys.argv[1] if len(sys.argv)>1 else 'en'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, color_scheme='light', geolocation={'latitude':40.85,'longitude':14.27,'accuracy':6}, permissions=['geolocation'])
    c.add_init_script(f"if(!sessionStorage.getItem('x')){{sessionStorage.setItem('x',1);localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');"
        f"localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});localStorage.setItem('fiber_tools_pfs_pos',{json.dumps(json.dumps(POS))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
    pg.route("**/script.google.com/**", lambda r: r.fulfill(status=200, content_type='application/json', body='{"status":"error","message":"x"}'))
    pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type='image/png', body=TILE, headers={'Access-Control-Allow-Origin':'*'}))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1200)
    # cambio lingua dalle impostazioni
    pg.click('#settingsBtn') if pg.query_selector('#settingsBtn') else pg.evaluate("void openSettings()")
    pg.wait_for_timeout(500)
    check('selettore lingua', pg.is_visible('#setLang'))
    with pg.expect_navigation():
        pg.select_option('#setLang', lang)
    pg.wait_for_timeout(1500)
    check('lingua salvata', pg.evaluate("LANG")==lang and pg.evaluate("I18.on"))
    check('avviso traduzione IA', pg.is_visible('#modal') and len(pg.inner_text('#modalBody'))>40, pg.inner_text('#modalBody') if pg.is_visible('#modal') else '')
    notice=pg.inner_text('#modalBody'); print('AVVISO:', notice.replace('\n',' | ')[:300])
    pg.click('#modalOk'); pg.wait_for_timeout(400)
    leftovers={}
    def scan(name):
        t=pg.evaluate(GET_TEXT)
        bad=[x for x in t if IT.search(x) and not re.search(r'[a-z]',x)==None]
        leftovers[name]=sorted(set(bad))
    pg.screenshot(path=f'/tmp/i18n_home_{lang}.png', full_page=True)
    scan('home')
    screens=['pfsScreen','pteScreen','calculatorScreen','fibercopScreen','ribattituraScreen','barcodeScreen','metroScreen','opsScreen','spliceScreen']
    for s in screens:
        pg.evaluate("goHome()"); pg.wait_for_timeout(200)
        pg.click(f'[data-open="{s}"]'); pg.wait_for_timeout(900)
        scan(s); pg.screenshot(path=f'/tmp/i18n_{s}_{lang}.png', full_page=True)
    # voce guida
    pg.click('#sjVoiceBtn'); pg.wait_for_timeout(500); scan('sjVoice'); pg.screenshot(path=f'/tmp/i18n_sjv_{lang}.png')
    pg.click('#sjvClose'); pg.wait_for_timeout(300)
    pg.evaluate("goHome()"); pg.wait_for_timeout(200)
    pg.click('#pqTile'); pg.wait_for_timeout(1200); scan('positions'); pg.screenshot(path=f'/tmp/i18n_pos_{lang}.png', full_page=True)
    pg.evaluate("void openPosSheet('NA_01_05')"); pg.wait_for_timeout(1200); scan('sheet'); pg.screenshot(path=f'/tmp/i18n_sheet_{lang}.png')
    pg.click('#modalCancel'); pg.wait_for_timeout(300)
    pg.evaluate("void openSettings()"); pg.wait_for_timeout(700); scan('settings'); pg.screenshot(path=f'/tmp/i18n_settings_{lang}.png', full_page=True)
    pg.click('#modalCancel'); pg.wait_for_timeout(300)
    pg.evaluate("void openNews()"); pg.wait_for_timeout(500); scan('news'); pg.screenshot(path=f'/tmp/i18n_news_{lang}.png')
    pg.click('#modalOk'); pg.wait_for_timeout(300)
    pg.evaluate("toast(T('Coordinate copiate.'))"); 
    pg.evaluate("toast('Foto salvata nel telefono (Download).')"); pg.wait_for_timeout(300); scan('toast')
    tot=0
    for k,v in leftovers.items():
        if v: print(f'--- {k}:'); [print('   ',x[:140]) for x in v]; tot+=len(v)
    check('testi italiani rimasti pochi', tot<40, tot)
    import time
    t=time.time(); pg.evaluate("1"); lat=time.time()-t
    check('app reattiva', lat<1, lat)
    check('nessun ciclo di traduzione', pg.evaluate("document.querySelectorAll('[aria-label*=\"(s)(s)\"],[title*=\"(s)(s)\"]').length")==0)
    check('nessun errore', not [e for e in errs if 'sincronizzazione' not in e.lower()], errs)
    b.close()
print('FALLITI:', fails or 'nessuno')
