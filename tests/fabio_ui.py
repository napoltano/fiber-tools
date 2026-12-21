from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
sent=[]; NET={'down':False}
def h(route):
    b=json.loads(route.request.post_data or '{}'); a=b.get('action')
    if NET['down'] and a=='quizSave': route.abort(); return
    sent.append(b)
    if a=='me': body={"status":"success","user":{"email":"f@x.it","nome":"FABIO","societa":"D","stato":"attivo","ruolo":"tecnico"},"version":34}
    elif a=='quizSave': body={"status":"success","quiz":{b['track']:{"ok":b['pct']>=90 and b.get('exam'),"best":b['pct']}}}
    elif a=='quizMine': body={"status":"success","ok":{}}
    else: body={"status":"success"}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
def play(pg):
    for _ in range(40):
        if pg.locator('.qz-end').count(): return
        ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)"); opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
        pg.click(f'[data-qzo="{opts.index(ok)}"]'); pg.wait_for_timeout(1050)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    ACC={"token":"TOK","stato":"attivo","ruolo":"tecnico","nome":"FABIO","email":"f@x.it","societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
    # telefono "nuovo": versione dello script sconosciuta (1), mai aperte Ribattiture/Posizioni
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", h)
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(3000)
    check('il controllo account fa conoscere la versione dello script', pg.evaluate("scriptVersion")==34, pg.evaluate("scriptVersion"))
    pg.evaluate("scriptVersion=1")   # caso peggiore: versione ancora sconosciuta
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    pg.evaluate("acStart('enel',4)"); pg.wait_for_timeout(300); play(pg); pg.wait_for_timeout(800)
    check('esame inviato al server anche con versione sconosciuta', any(x.get('action')=='quizSave' and x['track']=='enel' for x in sent))
    # senza rete: il risultato resta da parte e parte alla prossima apertura
    NET['down']=True; pg.evaluate("ac.run=null"); pg.evaluate("acStart('fibercop',4)"); pg.wait_for_timeout(300); play(pg); pg.wait_for_timeout(1500)
    check('senza rete: risultato tenuto da parte', len(pg.evaluate("JSON.parse(localStorage.getItem('fiber_tools_quiz_pending')||'[]')"))==1)
    NET['down']=False; pg.evaluate("lastAccountRefresh=0; void refreshAccount()"); pg.wait_for_timeout(1500)
    check('alla riapertura il risultato parte', any(x.get('action')=='quizSave' and x['track']=='fibercop' for x in sent) and pg.evaluate("localStorage.getItem('fiber_tools_quiz_pending')")=='[]')
    check('nessun errore', not errs, errs); c.close(); b.close()
print('FALLITI:', fails or 'nessuno')
