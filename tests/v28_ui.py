from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:400]}'),flush=True); fails+=(not c)
sent=[]; GUIDES=[]; SEC={}
BOARD=[{"nome":"MARIO ROSSI","email":"m@x.it","societa":"DITTA","ruolo":"tecnico","xp":1250,"grado":"Giuntista","ultimo":"19/12/2026 10:00","partite":30,"tracks":{"fibercop":{"best":95,"ok":True},"openfiber":{"best":70,"ok":False}}},
       {"nome":"GINO BIANCHI","email":"g@x.it","societa":"ALTRA","ruolo":"tecnico","xp":400,"grado":"Aiuto giuntista","ultimo":"18/12/2026","partite":8,"tracks":{"tecnica":{"best":92,"ok":True}}}]
GEO=[{"nome":"MARIO ROSSI","email":"m@x.it","societa":"DITTA","stato":"attivo","citta":"Napoli","regione":"Campania","cc":"IT","lat":40.85,"lng":14.27,"data":"20/12/2026"},
     {"nome":"GINO BIANCHI","email":"g@x.it","societa":"ALTRA","stato":"attivo","citta":"Caserta","regione":"Campania","cc":"IT","lat":41.07,"lng":14.33,"data":"20/12/2026"},
     {"nome":"LUCA VERDI","email":"l@x.it","societa":"DITTA","stato":"attivo","citta":"Milano","regione":"Lombardia","cc":"IT","lat":45.46,"lng":9.19,"data":"20/12/2026"}]
def mk(role, email):
    def handler(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
        if a=='me': body={"status":"success","user":{"email":email,"nome":"MARIO ROSSI","societa":"DITTA","stato":"attivo","ruolo":role}}
        elif a=='quizBoard': body={"status":"success","board":BOARD,"iscritti":12}
        elif a=='geoStats': body={"status":"success","users":GEO,"totale":12}
        elif a=='stats': body={"status":"success","rows":[],"societa":{}}
        elif a=='myData': body={"status":"success","dati":{"account":{"email":email,"nome":"MARIO ROSSI"},"ribattiture":[{"pfs":"NA_01"}]}}
        elif a=='deleteMe': body={"status":"success"}
        elif a=='guidesList': body={"status":"success","guides":GUIDES,"canEdit":role!='tecnico'}
        elif a=='guideSave':
            g=b['guide']; g=dict(g, id=g.get('id') or 'g_abc1234567', data='x', c='#0d9488'); g['fields']=[[f[0],f[1],1 if str(f[1]).startswith('http') else 0] for f in g['fields']]
            GUIDES[:]=[x for x in GUIDES if x['id']!=g['id']]+[g]; body={"status":"success","guide":g}
        elif a=='guideDelete': GUIDES[:]=[x for x in GUIDES if x['id']!=b['id']]; body={"status":"success"}
        elif a=='guideSecrets': body={"status":"success","secrets":SEC,"canEdit":role!='tecnico'}
        else: body={"status":"success","version":28}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return handler
def ctx(b, role, email='o@x.it', lang='it'):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"MARIO ROSSI","email":email,"societa":"DITTA"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2, accept_downloads=True)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_script_version','28');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    c.route("**/ipapi.co/**", lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body=json.dumps({"ip":"9.9.9.9","city":"Napoli","region":"Campania","country_name":"Italy","country_code":"IT","latitude":40.8518,"longitude":14.2681})))
    c.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=b''))
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role,email))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
def play(pg, right=True):
    for _ in range(40):
        if pg.locator('.qz-end').count(): return
        ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)"); opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
        j=opts.index(ok) if right else (opts.index(ok)+1)%len(opts)
        pg.click(f'[data-qzo="{j}"]')
        if right: pg.wait_for_timeout(1050)
        else: pg.click('[data-acnext]'); pg.wait_for_timeout(100)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    # ---- tecnico
    c,pg,errs=ctx(b,'tecnico','m@x.it')
    pg.wait_for_timeout(4500)
    geo=[x for x in sent if x.get('action')=='geo']
    check('località inviata (città e regione, niente IP)', geo and geo[0]['city']=='Napoli' and 'ip' not in geo[0] and '9.9.9.9' not in json.dumps(geo), geo)
    bad=pg.evaluate("""(()=>{const out=[];for(const c of ['con','mis','sic',''])for(let i=0;i<300;i++){const q=acTechQ(c);const vs=q.opts.map(o=>String(o.v));if(vs.length!==4||new Set(vs).size!==4||vs.filter(v=>v===String(q.ok)).length!==1)out.push(q.q)}return out.slice(0,3)})()""")
    check('domande tecniche: 4 opzioni, una giusta', not bad, bad)
    check('32 domande in banca', pg.evaluate("TECH_Q.length")==32)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    check('percorso tecnico in elenco', pg.locator('[data-actrack="tecnica"]').count()==1)
    check('nessun attestato senza esami', pg.locator('[data-accert]').count()==0 and '0 su 5' in pg.inner_text('.ac-certbox'))
    check('tecnico non vede la classifica', pg.locator('[data-acboard]').count()==0)
    pg.click('[data-actrack="tecnica"]'); pg.wait_for_timeout(300)
    pg.click('[data-acmis="0"]'); pg.wait_for_timeout(300); play(pg,True)
    for i in range(2):
        pg.click('[data-acstart]'); pg.wait_for_timeout(300); play(pg,True)
    check('esame sbloccato dopo i 3 esercizi', pg.locator('[data-acstart="tecnica|3"]').count()==1)
    pg.click('[data-acstart]'); pg.wait_for_timeout(300)
    check('esame tecnico: 15 domande, 20 s', pg.evaluate("ac.run.qs.length")==15 and pg.evaluate("ac.run.m.secs")==20)
    pg.screenshot(path='/tmp/v_tq.png')
    play(pg,True)
    check('esame tecnico superato', 'connettori' in pg.inner_text('.qz-end h3').lower())
    qs=[x for x in sent if x.get('action')=='quizSave']
    check('ogni prova manda punti totali e grado', len(qs)==4 and all('xp' in x and 'grado' in x for x in qs) and qs[-1]['exam'] and not qs[0]['exam'], qs[-1])
    pg.click('[data-acback]'); pg.wait_for_timeout(200)
    if pg.locator('[data-acback]').count(): pg.click('[data-acback]'); pg.wait_for_timeout(200)
    check('attestato finale non ancora disponibile (1 su 5)', pg.locator('[data-accert]').count()==0 and '1 su 5' in pg.inner_text('.ac-certbox'))
    # i miei dati
    pg.evaluate("void openMyData()"); pg.wait_for_timeout(400)
    pg.screenshot(path='/tmp/v_md.png')
    with pg.expect_download() as d: pg.click('[data-choice="dl"]')
    j=json.loads(open(d.value.path()).read())
    check('i miei dati: server + telefono', j['server']['account']['email']=='m@x.it' and 'formazione' in j['telefono'] and 'serialiOnt' in j['telefono'])
    pg.evaluate("void openMyData()"); pg.wait_for_timeout(300); pg.click('#mdGeo'); pg.wait_for_timeout(500)
    check('opposizione località', pg.evaluate("geoOff()") and any(x.get('action')=='geo' and x.get('off') for x in sent))
    pg.click('#modalCancel'); pg.wait_for_timeout(200)
    n0=len([x for x in sent if x.get('action')=='geo' and x.get('city')])
    pg.evaluate("localStorage.removeItem('fiber_tools_geo'); geoPing(true)"); pg.wait_for_timeout(800)
    check('con opposizione non manda più la località', len([x for x in sent if x.get('action')=='geo' and x.get('city')])==n0)
    # cancella account
    pg.evaluate("void deleteMyAccount()"); pg.wait_for_timeout(300); pg.fill('#pbIn','elimina'); pg.click('#modalOk'); pg.wait_for_timeout(800)
    check('account cancellato e uscito', any(x.get('action')=='deleteMe' for x in sent) and pg.evaluate("!account"))
    check('nessun errore tecnico', not errs, errs); c.close()
    # ---- admin
    sent.clear()
    c,pg,errs=ctx(b,'proprietario')
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    pg.click('[data-acboard]'); pg.wait_for_timeout(800)
    t=pg.inner_text('#ac_quiz')
    check('classifica: ordine e dettagli', t.index('MARIO ROSSI')<t.index('GINO BIANCHI') and '1250' in t and 'FiberCop' in t, t[:300])
    pg.select_option('#boardSoc','ALTRA'); pg.wait_for_timeout(200)
    check('filtro società', 'MARIO ROSSI' not in pg.inner_text('#ac_quiz'))
    pg.select_option('#boardSoc',''); pg.screenshot(path='/tmp/v_board.png', full_page=True)
    # statistiche territorio
    pg.evaluate("openScreen('statsScreen','Statistiche','x')"); pg.wait_for_timeout(2500)
    t=pg.inner_text('#geoCard')
    check('territorio: regioni', 'Campania' in t and 'Lombardia' in t and pg.locator('.geo-reg').count()==2, t[:300])
    check('territorio: mappa con cerchi', pg.locator('#geoMap .leaflet-interactive').count()==3)
    pg.locator('#geoCard').screenshot(path='/tmp/v_geo.png')
    # guide create dall'app
    pg.evaluate("openScreen('guideScreen','Guide installazione','x')"); pg.wait_for_timeout(1500)
    pg.click('[data-gnew]'); pg.wait_for_timeout(300)
    pg.fill('#geT','Modem FiberCop ZTE'); pg.fill('#geO','FiberCop'); pg.fill('#geI','Accesso al modem')
    pg.fill('#geF','IP: 192.168.1.1\nPagina: http://192.168.1.1/'); pg.fill('#geS','Collega il PC\nApri la pagina\nEntra'); pg.check('#geX'); pg.click('#modalOk'); pg.wait_for_timeout(1500)
    t=pg.inner_text('#guideBody')
    check('guida creata e aperta', 'Modem FiberCop ZTE' in t and '192.168.1.1' in t and '0 passi su 3' in t and 'Credenziali di accesso' in t, t[:300])
    check('una sola scheda: niente PC/iPhone/Android', pg.locator('.gd-modes[hidden]').count()==1)
    pg.click('[data-gedit]'); pg.wait_for_timeout(300); pg.fill('#geS','Collega il PC\nApri la pagina\nEntra\nControlla'); pg.click('#modalOk'); pg.wait_for_timeout(1200)
    check('guida modificata', '0 passi su 4' in pg.inner_text('#guideBody'))
    pg.screenshot(path='/tmp/v_guide.png', full_page=True)
    pg.click('[data-gdel]'); pg.wait_for_timeout(200)
    check('guida tolta dall’elenco', 'Modem FiberCop' not in pg.inner_text('#guideBody'))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(200)
    check('Annulla la rimette', 'Modem FiberCop' in pg.inner_text('#guideBody') and not any(x.get('action')=='guideDelete' for x in sent))
    check('nessun errore admin', not errs, errs); c.close()
    # ---- tecnico vede la guida
    c,pg,errs=ctx(b,'tecnico','m@x.it')
    pg.click('[data-open="guideScreen"]'); pg.wait_for_timeout(1500)
    check('il tecnico vede la guida creata, senza modifica', 'Modem FiberCop ZTE' in pg.inner_text('#guideBody') and pg.locator('[data-gnew]').count()==0)
    pg.evaluate("purgeData()"); check('uscendo, le guide create spariscono dal telefono', pg.evaluate("localStorage.getItem('fiber_tools_guides')") is None)
    check('nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
