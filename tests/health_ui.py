from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
sent=[]
def mk(role):
    def h(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
        if a=='me': body={"status":"success","user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":role},"version":35}
        elif a=='health': body={"status":"success","version":35,"props":{"kb":412.3,"limitKb":500,"userKeys":1200,"top":[]},"kvRows":0,"errors":{"week":5,"list":[{"data":"21/12/2026 20:00","ver":"fiber-tools-v95","schermata":"academyScreen","dispositivo":"Android","utente":"t@x.it","msg":"TypeError: x is undefined","dove":"index.html:100:5","volte":4}]}}
        elif a=='kvMigrate': body={"status":"success","spostati":1200}
        elif a=='backupInfo': body={"status":"success","weekly":"domenica","last":None,"error":""}
        else: body={"status":"success"}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return h
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    for role in ['proprietario','admin','tecnico']:
        ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"OWNER","email":"o@x.it","societa":"D"}
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
        c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_script_version','35');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
        pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role))
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2000)
        if role=='tecnico':
            pg.evaluate("void loadHealth()"); pg.wait_for_timeout(500)
            check('tecnico: niente stato del server', pg.locator('#hcCard').is_hidden())
            # errore volontario: deve partire la segnalazione
            n=len([x for x in sent if x.get('action')=='clientErr'])
            pg.evaluate("setTimeout(()=>{ undefinedFn123(); }, 0)"); pg.wait_for_timeout(600)
            er=[x for x in sent if x.get('action')=='clientErr']
            check('errore dell’app segnalato al server', len(er)==n+1 and 'undefinedFn123' in er[-1]['msg'] and er[-1]['ver']==__import__('re').search(r"APP_BUILD = '([^']+)'", open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','index.html'),encoding='utf-8').read()).group(1), er[-1:] )
            pg.evaluate("setTimeout(()=>{ undefinedFn123(); }, 0)"); pg.wait_for_timeout(500)
            check('stesso errore non ripetuto', len([x for x in sent if x.get('action')=='clientErr'])==n+1)
            pg.evaluate("void Promise.reject(new NetError('rete'))"); pg.wait_for_timeout(400)
            check('errori di rete ignorati', len([x for x in sent if x.get('action')=='clientErr'])==n+1)
            check('nessun errore inatteso', all('undefinedFn123' in e or e=='rete' for e in errs), errs); c.close(); continue
        pg.evaluate("openScreen('statsScreen','Statistiche','x')"); pg.wait_for_timeout(1200)
        info=pg.inner_text('#hcInfo')
        check(f'{role}: stato del server visibile con memoria e errori', '412.3 / 500 KB' in info and '5' in info, info)
        check(f'{role}: pulsante «Sposta» solo per il titolare', pg.locator('#hcMigrate').is_visible()==(role=='proprietario'))
        if role=='proprietario':
            pg.screenshot(path='/tmp/hc.png', full_page=False)
            pg.click('#hcMigrate'); pg.wait_for_timeout(300); pg.click('#modalOk'); pg.wait_for_timeout(800)
            check('spostamento avviato', any(x.get('action')=='kvMigrate' for x in sent))
        check(f'{role}: nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
