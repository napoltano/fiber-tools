from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
W={"tipo":"dev","n":3,"max":4,"libero":"17/01/2027"}
st={'acked':False,'notes':[],'ops':[]}
USERS=[
 {"email":"o@x.it","nome":"TITOLARE","societa":"DITTA","stato":"attivo","ruolo":"proprietario","disp30":2,"dispTot":5,"illimitati":True,"esente":False,"avvisato":"","notaDisp":None,"ultimoAccesso":"17/12/2026 00:10","registrato":"01/10/2026"},
 {"email":"a@x.it","nome":"LUCA ADMIN","societa":"DITTA","stato":"attivo","ruolo":"admin","disp30":6,"dispTot":9,"illimitati":True,"esente":False,"avvisato":"","notaDisp":None,"ultimoAccesso":"16/12/2026 18:00","registrato":"01/10/2026"},
 {"email":"m@x.it","nome":"MARIO ROSSI","societa":"DITTA","stato":"attivo","ruolo":"tecnico","disp30":3,"dispTot":3,"illimitati":False,"esente":False,"avvisato":"16/12/2026 20:00","notaDisp":{"data":"16/12/2026 20:05","testo":"Uso il telefono di lavoro e quello personale, più il tablet."},"ultimoAccesso":"16/12/2026 20:00","registrato":"01/11/2026"},
 {"email":"g@x.it","nome":"GINO BIANCHI","societa":"ALTRA","stato":"attivo","ruolo":"tecnico","disp30":1,"dispTot":1,"illimitati":False,"esente":False,"avvisato":"","notaDisp":None,"ultimoAccesso":"15/12/2026 08:00","registrato":"01/11/2026"}]
def mk(role):
    def handler(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action')
        if a=='me':
            body={"status":"success","user":{"email":"o@x.it" if role=="proprietario" else "m@x.it","nome":"MARIO ROSSI","societa":"DITTA","stato":"attivo","ruolo":role}}
            if role=='tecnico' and not st['acked']: body['avviso']=W
        elif a=='devAck': st['acked']=True; body={"status":"success"}
        elif a=='devNote': st['notes'].append(b); body={"status":"success"}
        elif a=='users': body={"status":"success","users":USERS}
        elif a=='manageUser': st['ops'].append(b); body={"status":"success"}
        else: body={"status":"success"}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return handler
def ctx(b, role, lang='it'):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"MARIO ROSSI","email":"o@x.it" if role=="proprietario" else "m@x.it","societa":"DITTA"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role)); return c,pg,errs
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    for lang in ['it','en']:
        st.update(acked=False,notes=[],ops=[]); T=lang+': '
        c,pg,errs=ctx(b,'tecnico',lang); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(3500)
        title=pg.inner_text('#modalTitle') if pg.is_visible('#modal') else ''
        check(T+'popup alla prima apertura', '⚠️' in title, title)
        check(T+'pulsante Spiega il motivo', pg.is_visible('#modalCancel'))
        pg.screenshot(path=f'/tmp/w1_{lang}.png')
        pg.click('#modalCancel'); pg.wait_for_timeout(900)
        check(T+'lettura registrata sul server', st['acked'])
        check(T+'si apre il modulo spiegazione', pg.is_visible('#dnText'))
        pg.fill('#dnText','Uso il telefono di lavoro e quello personale.'); pg.click('#modalOk'); pg.wait_for_timeout(800)
        check(T+'spiegazione inviata', len(st['notes'])==1 and 'lavoro' in st['notes'][0]['testo'], st['notes'])
        pg.screenshot(path=f'/tmp/w2_{lang}.png')
        pg.click('#modalOk'); pg.wait_for_timeout(300)
        pg.reload(); pg.wait_for_timeout(3500)
        check(T+'alla riapertura NON ricompare', pg.is_hidden('#modal'), pg.inner_text('#modalTitle'))
        check(T+'nessun errore', not errs, errs); c.close()
    # proprietario: gestione utenti
    c,pg,errs=ctx(b,'proprietario'); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(3000)
    pg.evaluate("openScreen('usersScreen','Gestione utenti','x'); loadUsers()"); pg.wait_for_timeout(1500)
    txt=pg.inner_text('#usersList')
    check('proprietario: conteggio per tutti', txt.count('dispositiv')>=4, txt[:300])
    check('admin con 6 dispositivi: illimitati', pg.locator('[data-email="a@x.it"] .dev-line.free').count()==1)
    check('tecnico a 3: arancione + avvisato', pg.locator('[data-email="m@x.it"] .dev-line.warn').count()==1 and 'avvisato' in pg.inner_text('[data-email="m@x.it"] .dev-line'))
    check('spiegazione visibile', 'telefono di lavoro' in pg.inner_text('[data-email="m@x.it"]'))
    check('riepilogo dispositivi', 'Dispositivi in 30 giorni: 12' in pg.inner_text('#usersSum') and '3 o più dispositivi: 2' in pg.inner_text('#usersSum'), pg.inner_text('#usersSum'))
    pg.select_option('#usersSort','dev'); pg.wait_for_timeout(300)
    order=pg.eval_on_selector_all('#usersList [data-email]','els=>els.map(e=>e.dataset.email)')
    check('ordina per dispositivi', order.index('m@x.it')<order.index('g@x.it'), order)
    pg.screenshot(path='/tmp/w3_users.png', full_page=False)
    pg.locator('[data-email="m@x.it"] [data-op="esenta"]').scroll_into_view_if_needed()
    pg.screenshot(path='/tmp/w4_card.png')
    pg.click('[data-email="m@x.it"] [data-op="esenta"]'); pg.wait_for_timeout(400); pg.click('#modalOk'); pg.wait_for_timeout(800)
    check('esenzione inviata', any(o.get('op')=='esenta' and o.get('email')=='m@x.it' for o in st['ops']), st['ops'])
    check('nessun errore (proprietario)', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
