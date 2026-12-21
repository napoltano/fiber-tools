from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
sent=[]
USERS=[{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":"proprietario","disp30":1},{"email":"m@x.it","nome":"MARIO ROSSI","societa":"D","stato":"attivo","ruolo":"tecnico","disp30":1},{"email":"b@x.it","nome":"BLOCCATO","societa":"D","stato":"bloccato","ruolo":"tecnico","disp30":1}]
def mk(role,email):
    def h(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
        if a=='me': body={"status":"success","user":{"email":email,"nome":"X","societa":"D","stato":"attivo","ruolo":role}}
        elif a=='users': body={"status":"success","users":USERS}
        elif a=='manageUser':
            if b['op']=='eliminaTutto': USERS[:]=[u for u in USERS if u['email']!=b['email']]
            body={"status":"success","deleted":True,"omonimo":False}
        else: body={"status":"success","version":31}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return h
def ctx(b,role,email):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"X","email":email,"societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_script_version','31');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role,email))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c,pg,errs=ctx(b,'admin','a@x.it')
    pg.evaluate("openScreen('usersScreen','Gestione utenti','x'); loadUsers()"); pg.wait_for_timeout(1200)
    check('amministratore: niente Elimina completamente', pg.locator('[data-op="eliminaTutto"]').count()==0)
    c.close()
    c,pg,errs=ctx(b,'proprietario','o@x.it')
    pg.evaluate("openScreen('usersScreen','Gestione utenti','x'); loadUsers()"); pg.wait_for_timeout(1200)
    check('titolare: tasto su attivi e bloccati (non su sé stesso)', pg.locator('[data-op="eliminaTutto"]').count()==2)
    pg.click('[data-email="m@x.it"] [data-op="eliminaTutto"]'); pg.wait_for_timeout(400)
    check('chiede «Sei sicuro?»', 'Sei sicuro?' in pg.inner_text('#modalTitle') and 'non si può annullare' in pg.inner_text('#modalBody'))
    pg.screenshot(path='/tmp/purge_confirm.png')
    pg.click('#modalCancel'); pg.wait_for_timeout(300)
    check('annullando non succede nulla', not any(x.get('op')=='eliminaTutto' for x in sent))
    pg.click('[data-email="m@x.it"] [data-op="eliminaTutto"]'); pg.wait_for_timeout(400); pg.click('#modalOk'); pg.wait_for_timeout(1500)
    check('eliminato e sparito dall’elenco', any(x.get('op')=='eliminaTutto' and x.get('email')=='m@x.it' for x in sent) and pg.locator('[data-email="m@x.it"]').count()==0)
    check('messaggio di conferma', 'eliminato completamente' in pg.inner_text('#toastWrap'))
    check('nessun errore', not errs, errs); c.close(); b.close()
print('FALLITI:', fails or 'nessuno')
