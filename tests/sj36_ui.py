from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
ACC={"token":"TOK","stato":"attivo","ruolo":"tecnico","nome":"M","email":"m@x.it","societa":"D"}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route("**/script.google.com/**", lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({"status":"success","user":{"email":"m@x.it","nome":"M","societa":"D","stato":"attivo","ruolo":"tecnico"}})))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    seq=pg.evaluate("SJ_NETS.fibercop.seq")
    f=pg.evaluate("sjFiber('fibercop',144,30,36)"); check('144 fo con tubetti da 36: fibra 30 = tubetto 1, doppio tacchettato', f['tube']==1 and f['pos']==30 and f['ring']==2 and f['color']==seq[5], f)
    f=pg.evaluate("sjFiber('fibercop',144,40,36)"); check('fibra 40 = tubetto 2, posizione 4, liscia', f['tube']==2 and f['pos']==4 and f['ring']==0, f)
    f=pg.evaluate("sjFiber('fibercop',144,35,36)"); check('nero doppio tacchettato = trasparente', (seq[10]!='NERO') or (f['color']=='TRASPARENTE' and f['ring']==2), f)
    f=pg.evaluate("sjFiber('fibercop',144,30)"); check('in automatico il 144 resta a tubetti da 24', f['tube']==2 and f['pos']==6, f)
    pg.evaluate("openScreen('spliceScreen','Schema giunzione','x')"); pg.wait_for_timeout(800)
    check('tendina Fibre per tubetto su ogni cavo', pg.locator('#sjIns select[data-f="ts"]').count()>=1 and pg.locator('#sjOuts select[data-f="ts"]').count()>=1)
    pg.select_option('#sjInC0','144'); pg.wait_for_timeout(100)
    check('automatico aggiornato col cavo', 'Automatico (24)' in pg.inner_text('#sjInT0'))
    pg.select_option('#sjInT0','36'); pg.wait_for_timeout(300)
    check('scritta tubetti aggiornata', '4 tubetti da 36' in pg.inner_text('#sjIns .sj-cab-meta'))
    check('salvato nello schema', pg.evaluate("sj.ins[0].ts")==36 and pg.evaluate("JSON.parse(localStorage.getItem('fiber_tools_splice')).ins[0].ts")==36)
    pg.reload(); pg.wait_for_timeout(2000); pg.evaluate("openScreen('spliceScreen','Schema giunzione','x')"); pg.wait_for_timeout(600)
    check('resta dopo la riapertura', pg.input_value('#sjInT0')=='36')
    pg.locator('#sjIns .sj-cab').first.screenshot(path='/tmp/sj36.png')
    check('nessun errore', not errs, errs)
    b.close()
print('FALLITI:', fails or 'nessuno')
