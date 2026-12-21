from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
SRV={'ok':{}}
TR=['fibercop','openfiber','enel','tecnica','mista']
def h(route):
    b=json.loads(route.request.post_data or '{}'); a=b.get('action')
    if a=='me': body={"status":"success","user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":"proprietario"}}
    elif a=='quizMine': body={"status":"success","ok":SRV['ok']}
    elif a=='certIssue':
        miss=[k for k in TR if k not in SRV['ok']]
        body={"status":"error","code":"incomplete","missing":miss,"message":"Per l’attestato servono tutti gli esami superati con l’account aperto."} if miss else {"status":"success","cert":{"codice":"FT-X","data":"21/12/2026","nome":"OWNER","societa":"D","media":100,"xp":1,"grado":"","esami":[{"k":k,"best":100} for k in TR]},"firma":None,"titolare":"OWNER"}
    elif a=='quizSave':
        if b.get('exam') and b['pct']>=90: SRV['ok'][b['track']]=b['pct']
        body={"status":"success","quiz":{k:{"ok":True,"best":v} for k,v in SRV['ok'].items()}}
    else: body={"status":"success","version":33}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
def play(pg):
    for _ in range(40):
        if pg.locator('.qz-end').count(): return
        ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)"); opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
        pg.click(f'[data-qzo="{opts.index(ok)}"]'); pg.wait_for_timeout(1050)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    ACC={"token":"TOK","stato":"attivo","ruolo":"proprietario","nome":"OWNER","email":"o@x.it","societa":"D"}
    seed="localStorage.setItem('fiber_tools_academy',JSON.stringify({x:{fibercop:{ok:true,best:95,pts:400},openfiber:{ok:true,best:100,pts:400},enel:{ok:true,best:90,pts:400},tecnica:{ok:true,best:100,pts:400},mista:{ok:true,best:100,pts:400}}}));"
    def ctx(ver):
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
        c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_script_version','{ver}');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});{seed}}}")
        pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", h)
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
    # A: il caso dello screenshot — il bottone c'era e il server dice incomplete
    c,pg,errs=ctx(33)
    pg.evaluate("scriptVersion=32"); pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(600)
    check('A: telefono mostra tutto superato (prima del controllo)', pg.locator('[data-accert]').count()==1)
    pg.evaluate("scriptVersion=33"); pg.click('[data-accert]'); pg.wait_for_timeout(1200)
    mb=pg.inner_text('#modalBody')
    check('A: finestra chiara con l’elenco e il perché', 'mancano questi esami' in mb and 'Codice colori FiberCop' in mb and 'superato solo su questo telefono' in mb and 'Perché' in mb, mb)
    check('A: pulsante «Rifai»', pg.inner_text('#modalOk').startswith('Rifai'), pg.inner_text('#modalOk'))
    pg.screenshot(path='/tmp/mine_modal.png')
    pg.click('#modalOk'); pg.wait_for_timeout(600)
    check('A: parte l’esame FiberCop', pg.evaluate("ac.run && ac.run.track==='fibercop' && ac.run.exam"))
    play(pg); pg.wait_for_timeout(800)
    pg.evaluate("ac.run=null; ac.view='home'; ac.track=null; acRender()"); pg.wait_for_timeout(300)
    check('A: FiberCop torna «Imparato», gli altri «Da rifare»', pg.locator('.ac-ok.redo').count()==4 and 'Imparato' in pg.inner_text('[data-actrack="fibercop"] .ac-ok'), pg.locator('.ac-ok.redo').count())
    check('A: bottone attestato nascosto finché mancano', pg.locator('[data-accert]').count()==0)
    check('A: nessun errore', not errs, errs); c.close()
    # B: all'apertura della Formazione il telefono si allinea da solo
    SRV['ok']={'enel':90}
    c,pg,errs=ctx(33)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(1200)
    check('B: badge allineati al server', pg.locator('.ac-ok.redo').count()==4 and pg.locator('[data-accert]').count()==0, pg.locator('.ac-ok.redo').count())
    pg.screenshot(path='/tmp/mine_home.png')
    SRV['ok']={k:100 for k in TR}; pg.evaluate("void acSyncServer(true)"); pg.wait_for_timeout(800)
    check('B: tutto registrato: badge verdi e bottone attestato', pg.locator('.ac-ok.redo').count()==0 and pg.locator('[data-accert]').count()==1)
    check('B: nessun errore', not errs, errs); c.close(); b.close()
print('FALLITI:', fails or 'nessuno')
