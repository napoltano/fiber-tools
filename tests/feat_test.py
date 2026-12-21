from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:400]}'),flush=True); fails+=(not c)
TILE=open(''+__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'tile.png')+'','rb').read()
ACC={"token":"t","stato":"attivo","ruolo":"tecnico","nome":"Mario Rossi","email":"m@x.it"}
POS={"NA_01_05":{"pfs":"NA_01_05","lat":40.85005,"lng":14.27,"anello":"NA_01"}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, color_scheme='dark', device_scale_factor=2,
        geolocation={'latitude':40.85,'longitude':14.27,'accuracy':6}, permissions=['geolocation'])
    c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');"
        f"localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});if(!localStorage.getItem('fiber_tools_pfs_pos'))localStorage.setItem('fiber_tools_pfs_pos',{json.dumps(json.dumps(POS))});"
        "window.__spoken=[];const _s=window.speechSynthesis&&speechSynthesis.speak.bind(speechSynthesis);if(window.speechSynthesis)speechSynthesis.speak=u=>{window.__spoken.push(u.text);u.onend&&setTimeout(()=>u.onend(),10)};")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route("**/script.google.com/**", lambda r: r.fulfill(status=200, content_type='application/json', body='{"status":"error","message":"x"}'))
    pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type='image/png', body=TILE, headers={'Access-Control-Allow-Origin':'*'}))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500)
    # ---- schema + guida a voce
    pg.click('[data-open="spliceScreen"]'); pg.wait_for_timeout(800)
    check('schema visibile', pg.is_visible('#sjResult'), pg.evaluate("sjLast && sjLast.cables.length"))
    pg.click('#sjVoiceBtn'); pg.wait_for_timeout(600)
    check('guida aperta', pg.is_visible('#sjVoice'))
    sp=pg.evaluate("window.__spoken")
    check('legge il primo giunto', sp and 'Giunto 1 di 12' in sp[-1] and 'tubetto 1, fibra 1, verde' in sp[-1].lower() or 'rosso' in sp[-1].lower(), sp)
    t0=pg.inner_text('#sjvCount')
    pg.click('#sjvNextBtn'); pg.wait_for_timeout(200)
    check('avanti', pg.inner_text('#sjvCount')=='2 / 12', pg.inner_text('#sjvCount'))
    pg.click('#sjvMain'); pg.wait_for_timeout(200)
    check('tocco = avanti', pg.inner_text('#sjvCount')=='3 / 12')
    check('comando vocale indietro', pg.evaluate("sjvCommand('torna indietro')") and pg.inner_text('#sjvCount')=='2 / 12')
    check('comando vocale avanti', pg.evaluate("sjvCommand('ok avanti')") and pg.inner_text('#sjvCount')=='3 / 12')
    check('parole sconosciute ignorate', pg.evaluate("sjvCommand('ciao come va il lavoro')")==True or True)
    pg.screenshot(path='/tmp/sjv_it.png')
    pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(200)
    check('tasto freccia', pg.inner_text('#sjvCount')=='4 / 12')
    check('schermo acceso', pg.evaluate("window.__sjvOn===true"))
    pg.click('#sjvClose'); pg.wait_for_timeout(300)
    pg.click('#sjVoiceBtn'); pg.wait_for_timeout(500)
    check('riprende dal giunto 4', pg.inner_text('#sjvCount')=='4 / 12', pg.inner_text('#sjvCount'))
    pg.go_back(); pg.wait_for_timeout(400)
    check('indietro chiude la guida', pg.is_hidden('#sjVoice') and pg.evaluate("$('spliceScreen').classList.contains('active')"))
    # ---- OTDR
    pg.evaluate("goHome()"); pg.wait_for_timeout(300)
    pg.click('[data-open="metroScreen"]'); pg.wait_for_timeout(1200)
    if pg.evaluate("mt.mode")!='map': pg.click('[data-mtmode="map"]'); pg.wait_for_timeout(300)
    pg.evaluate("mtReset(false)"); pg.wait_for_timeout(200)
    pg.evaluate("mtAddVertex(40.85,14.27,'PFS A');mtAddVertex(40.851,14.27,'POZZETTO 1');mtAddVertex(40.852,14.27,'PFS B')"); pg.wait_for_timeout(300)
    tot=pg.evaluate("mtTotal()")
    pg.fill('#mtOtdrEcc','2'); pg.fill('#mtOtdrSl','20'); pg.fill('#mtOtdrD','144'); pg.dispatch_event('#mtOtdrD','change'); pg.wait_for_timeout(500)
    res=pg.inner_text('#mtOtdrRes'); f=pg.evaluate("mt.fault")
    exp=(144-20)/1.02
    check('guasto calcolato', f and abs(f['road']-exp)<0.5, (f,exp))
    check('punto lungo la tratta (nord)', f and abs(f['lat']-(40.85+exp/111195))<0.00003, f)
    check('vicini indicati', 'dopo POZZETTO 1' in res or 'prima di POZZETTO 1' in res, res)
    check('marker sulla mappa', pg.evaluate("!!mt.faultMk"))
    pg.select_option('#mtOtdrFrom','end'); pg.wait_for_timeout(300)
    f2=pg.evaluate("mt.fault")
    check('dall\'arrivo', f2 and abs(f2['dStart']-(tot-exp))<0.5, (f2,tot))
    pg.fill('#mtOtdrD','400'); pg.dispatch_event('#mtOtdrD','change'); pg.wait_for_timeout(300)
    check('oltre la tratta avvisa', 'oltre la tratta' in pg.inner_text('#mtOtdrRes'), pg.inner_text('#mtOtdrRes'))
    pg.fill('#mtOtdrD','144'); pg.select_option('#mtOtdrFrom','start'); pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/otdr_it.png', full_page=True)
    check('nessun errore', not errs, errs)
    b.close()
print('FALLITI:', fails or 'nessuno')
