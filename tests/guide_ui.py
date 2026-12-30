from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
SEC={}
sent=[]
def mk(role):
    def handler(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
        if a=='me': body={"status":"success","user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":role}}
        elif a=='guideSecrets': body={"status":"success","secrets":SEC,"canEdit":role!='tecnico'}
        elif a=='guideSecretSet': SEC[b['key']]={"user":b['user'],"pass":b['pass'],"data":"x"}; body={"status":"success"}
        else: body={"status":"success","version":27}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return handler
def ctx(b, role, login=True, lang='it'):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"OWNER","email":"o@x.it","societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    acc=f"localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});" if login else ""
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_script_version','27');{acc}}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    # home: schema caselle
    c,pg,errs=ctx(b,'tecnico',login=False)
    tiles=pg.eval_on_selector_all('#homeScreen .btn-main','els=>els.map(e=>(e.classList.contains("full-width")?"L":"Q"))')
    check('schema home: 4Q L 4Q L 4Q L', ''.join(tiles)=='QQQQLQQQQLQQQQL', ''.join(tiles))
    pg.screenshot(path='/tmp/g_home.png', full_page=True)
    pg.click('[data-open="guideScreen"]'); pg.wait_for_timeout(400); pg.click('[data-guide="ont_of_nokia"]'); pg.wait_for_timeout(300)
    t=pg.inner_text('#guideBody')
    check('guida: IP, mask, indirizzo', '192.168.1.100' in t and '255.255.255.0' in t and '192.168.1.254' in t)
    check('senza account: credenziali nascoste', 'account approvato' in t)
    check('nessun segreto nel codice della pagina', 'ALC#FGU' not in pg.content() and 'adminadmin' not in pg.content())
    pg.click('[data-gstep="0"]'); pg.click('[data-gstep="1"]'); pg.wait_for_timeout(100)
    check('spunta i passi (PC: 7)', '2 passi su 7' in pg.inner_text('#guideBody'), pg.inner_text('#guideBody')[-300:])
    pg.click('[data-gmode="android"]'); pg.wait_for_timeout(100)
    check('scheda Android: 12 passi e avviso IP statico', '0 passi su 12' in pg.inner_text('#guideBody') and 'IP statico' in pg.inner_text('#guideBody'))
    pg.click('[data-gmode="pc"]'); pg.wait_for_timeout(100)
    check('torna su PC con i passi spuntati', '2 passi su 7' in pg.inner_text('#guideBody'))
    check('nessun errore', not errs, errs); c.close()
    # admin inserisce, tecnico vede
    c,pg,errs=ctx(b,'proprietario')
    pg.click('[data-open="guideScreen"]'); pg.wait_for_timeout(1500); pg.click('[data-guide="ont_of_nokia"]'); pg.wait_for_timeout(300)
    check('admin: invito a inserirle', 'Modifica' in pg.inner_text('#guideBody'))
    pg.click('[data-gsecedit]'); pg.wait_for_timeout(300); pg.fill('#gsUser','utente-test'); pg.fill('#gsPass','pass-test'); pg.click('#modalOk'); pg.wait_for_timeout(1800)
    check('salvate sul server', SEC.get('ont_of_nokia',{}).get('pass')=='pass-test')
    check('credenziali visibili subito agli iscritti', 'pass-test' in pg.inner_text('#guideBody') and 'utente-test' in pg.inner_text('#guideBody') and pg.locator('[data-gshow]').count()==0)
    pg.screenshot(path='/tmp/g_ont.png', full_page=True)
    check('nessun errore admin', not errs, errs); c.close()
    c,pg,errs=ctx(b,'tecnico')
    pg.click('[data-open="guideScreen"]'); pg.wait_for_timeout(1500); pg.click('[data-guide="ont_of_nokia"]'); pg.wait_for_timeout(300)
    check('tecnico approvato le vede (senza Modifica)', pg.locator('[data-gsecedit]').count()==0 and pg.locator('[data-gval="utente-test"]').count()==1)
    c.set_offline(True); pg.evaluate("guideSec=null; guideCur='ont_of_nokia'; guideOpen()"); pg.wait_for_timeout(600)
    check('senza campo restano disponibili', pg.locator('[data-gval="utente-test"]').count()==1)
    c.set_offline(False)
    pg.evaluate("purgeData()"); check('uscendo dall’account vengono tolte', pg.evaluate("localStorage.getItem('fiber_tools_guide_sec')") is None)
    # seriali ONT
    pg.evaluate("goHome()"); pg.wait_for_timeout(200); pg.click('[data-open="ontScreen"]'); pg.wait_for_timeout(300)
    pg.fill('#ontSn','alcl1a2b3c4d'); pg.wait_for_timeout(100)
    check('S/N riconosciuto', 'corretto' in pg.inner_text('#ontSnHint'), pg.inner_text('#ontSnHint'))
    pg.fill('#ontMac','aabbccddeeff'); pg.wait_for_timeout(100)
    check('MAC normalizzato', 'AA:BB:CC:DD:EE:FF' in pg.inner_text('#ontMacHint'))
    pg.fill('#ontCli','Rossi via Roma 12'); pg.fill('#ontPfs','na_05/08w22'); pg.click('#ontSave'); pg.wait_for_timeout(300)
    l=pg.evaluate("ontLoad()")
    check('ONT salvato', len(l)==1 and l[0]['sn']=='ALCL1A2B3C4D' and l[0]['mac']=='AA:BB:CC:DD:EE:FF' and l[0]['pfs']=='NA_05/08W22', l)
    pg.fill('#ontSn','ALCL1A2B3C4D'); pg.click('#ontSave'); pg.wait_for_timeout(200)
    check('doppione non salvato', len(pg.evaluate("ontLoad()"))==1)
    pg.fill('#ontSn',''); pg.fill('#ontSearch','rossi'); pg.wait_for_timeout(100)
    check('ricerca', pg.locator('.ont-i').count()==1)
    pg.click('#ontScanSn'); pg.wait_for_timeout(500)
    check('apre lo scanner sul S/N', pg.is_visible('#scanner') and 'S/N ONT' in pg.inner_text('#scanTitle'))
    pg.evaluate("handleScanResult('alcl99990000')"); pg.wait_for_timeout(600)
    check('scansione scrive il S/N', pg.input_value('#ontSn')=='ALCL99990000')
    pg.screenshot(path='/tmp/g_onts.png', full_page=True)
    with pg.expect_download() as d: pg.click('#ontExport')
    check('esporta CSV', d.value.suggested_filename.startswith('Seriali_ONT_'))
    pg.click('[data-ontdel]'); pg.wait_for_timeout(200)
    check('eliminato', len(pg.evaluate("ontLoad()"))==0)
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(200)
    check('Annulla lo rimette', len(pg.evaluate("ontLoad()"))==1)
    check('nessun errore tecnico', not errs, errs); c.close()
    # iPhone: scheda iPhone gia scelta
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
    c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1')")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    for _ in range(3):
        if pg.is_visible('#modal'): pg.click('#modalCancel'); pg.wait_for_timeout(300)
    pg.evaluate("openScreen('guideScreen','Guide installazione','x')"); pg.wait_for_timeout(300); pg.click('[data-guide="ont_of_nokia"]'); pg.wait_for_timeout(300)
    check('iPhone: si apre la scheda iPhone', pg.locator('[data-gmode="iphone"].on').count()==1 and 'Configura IP' in pg.inner_text('#guideBody'))
    pg.screenshot(path='/tmp/g_iphone.png', full_page=True)
    check('nessun errore iPhone', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
