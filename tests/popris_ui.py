from playwright.sync_api import sync_playwright
import json,os
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
REAL=os.environ.get('POP_JSON')
POP=json.load(open(REAL)) if REAL else {"v":1,"s":["","NA","SA","LA2","CABS8","Realizzato","C&D","TIM"],"r":[["XQZTA",40.85,14.27,1,"NAPOLI PROVA","POP_NA_99_NAPOLI_PROVA",3,4,5,6,7,""],["XQZTB",40.68,14.76,2,"SALERNO PROVA","POP_SA_98_SALERNO_PROVA",3,4,5,6,0,""]]}
N=len(POP['r']); FIRST=POP['r'][0]
role={'v':'proprietario'}; grant={'v':False}; sent=[]
def handler(route):
    b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
    if a=='me': body={"status":"success","version":37,"user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":role['v'],"popRis":role['v']!='tecnico' or grant['v']}}
    elif a=='popRis': body={"status":"success","ver":"1","pop":POP} if role['v']!='tecnico' or grant['v'] else {"status":"error","code":"forbidden","message":"no"}
    elif a=='data': body={"status":"success","version":37,"revRib":"1","revPos":"1","data":{},"posC":{"s":["POP",""],"r":[["POP AL_01",44.91,8.62,0,1,1,1,""]]},"posRev":1,"posEpoch":"1","posDelta":False}
    elif a=='users': body={"status":"success","users":[{"email":"tec@x.it","nome":"TEC PROVA","societa":"D","stato":"attivo","ruolo":"tecnico","popRis":grant['v'],"registrato":"","ultimoAccesso":""},{"email":"adm@x.it","nome":"ADM PROVA","societa":"D","stato":"attivo","ruolo":"admin","popRis":True,"registrato":"","ultimoAccesso":""}]}
    elif a=='manageUser': grant['v']=b['op']=='popRisSi'; body={"status":"success"}
    else: body={"status":"success","version":37}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    ACC={"token":"TOK","stato":"attivo","ruolo":"proprietario","nome":"OWNER","email":"o@x.it","societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','it');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_script_version','37');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", handler)
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    pg.evaluate("openPosKind('pop')"); pg.wait_for_timeout(2000)
    check('admin: POP comuni + riservati', pg.inner_text('#posCount')==f'{N+1} POP', pg.inner_text('#posCount'))
    pg.fill('#posSearch', FIRST[0]); pg.wait_for_timeout(600)
    t=pg.inner_text('#posList'); check('ricerca per codice, etichetta «riservato»', FIRST[0] in t and 'riservato' in t.lower(), t)
    check('niente Modifica/Elimina/Condividi sui riservati', pg.locator('#posList .pos-item').first.locator('[data-pact]').count()==3)
    pg.screenshot(path='/tmp/ris_list.png')
    pg.click('#posExportBtn'); pg.wait_for_timeout(500); check('«Condividi posizioni» non li include', ': 0 PFS' in pg.inner_text('#modalBody'), pg.inner_text('#modalBody')); pg.screenshot(path='/tmp/ris_share.png'); pg.evaluate('closeModal(false)'); pg.wait_for_timeout(400)
    pg.click('#posList .pos-body'); pg.wait_for_timeout(400); t=pg.inner_text('#modalBody')
    check('scheda con i dati', 'Coordinate' in t and FIRST[5] in t, t); pg.screenshot(path='/tmp/ris_sheet.png')
    pg.click('[data-ris=map]'); pg.wait_for_timeout(1500); check('mappa sul POP', pg.evaluate('map.getZoom()')==17)
    pg.evaluate("mapLayer.eachLayer(l=>{ if(l._pfs===mapFocusPfs) l.openPopup(); })"); pg.wait_for_timeout(300)
    check('fumetto senza «Sono qui»', pg.locator('.map-pop').count()==1 and pg.locator('.map-pop [data-fixpos]').count()==0)
    pg.evaluate("setPosView('list')"); pg.wait_for_timeout(300)
    pg.evaluate("goHome()"); pg.wait_for_timeout(300); pg.fill('#homeSearch', FIRST[0]); pg.wait_for_timeout(500)
    check('ricerca in home', FIRST[0] in pg.inner_text('#homeResults'))
    check('mai dentro l’archivio comune (invii, backup, esportazioni)', pg.evaluate("Object.keys(getPositions()).some(k=>k.startsWith('RIS'))")==False and pg.evaluate("Object.keys(getPositions()).length")==1)
    pg.reload(); pg.wait_for_timeout(1500); c.set_offline(True)
    check('restano dopo il riavvio', pg.evaluate("risList().length")==N); c.set_offline(False)
    # tolto il ruolo: spariscono anche dal telefono
    role['v']='tecnico'; pg.evaluate("setAccount({...account, ruolo:'tecnico', popRis:false})"); pg.wait_for_timeout(600)
    check('tecnico: memoria svuotata', pg.evaluate("Object.keys(risPos).length")==0 and pg.evaluate("idbGet('popRis').then(x=>x===undefined)"))
    n0=len([x for x in sent if x.get('action')=='popRis']); pg.evaluate("openPosKind('pop')"); pg.wait_for_timeout(1500)
    check('tecnico: vede solo i POP comuni', pg.inner_text('#posCount')=='1 POP', pg.inner_text('#posCount'))
    check('tecnico: l’app non li chiede nemmeno', len([x for x in sent if x.get('action')=='popRis'])==n0)
    pg.fill('#posSearch', FIRST[0]); pg.wait_for_timeout(500); check('tecnico: la ricerca non li trova', FIRST[0] not in pg.inner_text('#posList'))
    # tecnico autorizzato dal proprietario, poi revocato
    grant['v']=True; pg.evaluate("refreshAccount()"); pg.wait_for_timeout(1500)
    check('tecnico autorizzato: li vede', pg.evaluate("risList().length")==N)
    grant['v']=False; pg.evaluate("refreshAccount()"); pg.wait_for_timeout(1200)
    check('permesso tolto: spariscono dal telefono', pg.evaluate("Object.keys(risPos).length")==0 and pg.evaluate("idbGet('popRis').then(x=>x===undefined)"))
    # interruttore in Gestione utenti
    role['v']='proprietario'; pg.evaluate("refreshAccount()"); pg.wait_for_timeout(1000)
    pg.evaluate("openScreen('usersScreen','Utenti',''); void loadUsers()"); pg.wait_for_timeout(1200)
    sw=pg.locator('[data-email=\"tec@x.it\"] .ris-sw'); check('proprietario: interruttore presente e spento', sw.count()==1 and sw.get_attribute('aria-checked')=='false')
    check('nessun interruttore sugli amministratori', pg.locator('.ris-sw').count()==1)
    sw.click(); pg.wait_for_timeout(400); pg.screenshot(path='/tmp/ris_conf.png'); pg.click('#modalOk'); pg.wait_for_timeout(1200)
    check('acceso', pg.locator('.ris-sw').get_attribute('aria-checked')=='true' and grant['v']); pg.locator('.ris-sw').scroll_into_view_if_needed(); pg.wait_for_timeout(2500); pg.screenshot(path='/tmp/ris_sw.png')
    pg.evaluate("setAccount({...account, ruolo:'admin'}); renderUsers()"); check('un amministratore non lo può cambiare', pg.locator('.ris-sw').count()==0)
    check('nessun errore', not errs, errs); b.close()
print('FALLITI:', fails or 'nessuno')
