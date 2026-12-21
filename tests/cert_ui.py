from playwright.sync_api import sync_playwright
import json, shutil
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
sent=[]; SIG={'v':None}
def mk(role,email):
    def h(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
        if a=='me': body={"status":"success","user":{"email":email,"nome":"MASSIMILIANO MARIGLIANO" if role=='proprietario' else "MARIO ROSSI","societa":"DITTA","stato":"attivo","ruolo":role}}
        elif a=='sigSet': SIG['v']={"strokes":b['strokes'],"nome":"MASSIMILIANO MARIGLIANO"}; body={"status":"success"}
        elif a=='sigGet': body={"status":"success","firma":SIG['v']}
        elif a=='certIssue': body={"status":"success","cert":{"codice":"FT-1A2B3C4D","data":"20/12/2026","nome":"MARIO ROSSI","societa":"DITTA","media":96,"xp":1900,"grado":"Esperto di fibra","esami":[{"k":k,"best":b_} for k,b_ in [('fibercop',95),('openfiber',100),('enel',90),('tecnica',95),('mista',100)]]},"firma":SIG['v'],"titolare":"MASSIMILIANO MARIGLIANO"}
        elif a=='quizBoard': body={"status":"success","iscritti":5,"board":[{"nome":"FURBO","email":"f@x.it","societa":"D","xp":300,"grado":"","ultimo":"","tracks":{"enel":{"best":0,"ok":False}},"cert":None,"flag":[{"track":"enel","data":"20/12/2026 10:00","motivo":"esame annullato: pagina lasciata 2 volte","pct":0}]},{"nome":"MARIO ROSSI","email":"m@x.it","societa":"DITTA","xp":1900,"grado":"Esperto di fibra","ultimo":"","tracks":{},"cert":{"codice":"FT-1A2B3C4D","data":"20/12/2026"},"flag":[]}]}
        else: body={"status":"success","version":30}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return h
def ctx(b, role, email, seed=''):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"X","email":email,"societa":"DITTA"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2, accept_downloads=True)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_script_version','32');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});{seed}}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role,email))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
def play(pg, right=True):
    for _ in range(40):
        if pg.locator('.qz-end').count(): return
        ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)"); opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
        j=opts.index(ok) if right else (opts.index(ok)+1)%len(opts)
        pg.click(f'[data-qzo="{j}"]')
        if right: pg.wait_for_timeout(1050)
        else: pg.click('[data-acnext]'); pg.wait_for_timeout(80)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    # titolare: firma
    c,pg,errs=ctx(b,'proprietario','o@x.it')
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    pg.click('[data-acsig]'); pg.wait_for_timeout(800)
    box=pg.locator('#sigPad').bounding_box()
    x0,y0,w,h=box['x'],box['y'],box['width'],box['height']
    pg.mouse.move(x0+w*.1,y0+h*.6); pg.mouse.down()
    import math
    for i in range(40): pg.mouse.move(x0+w*(.1+i*.018), y0+h*(.55+.2*math.sin(i/3)))
    pg.mouse.up()
    pg.mouse.move(x0+w*.3,y0+h*.3); pg.mouse.down(); pg.mouse.move(x0+w*.4,y0+h*.75,steps=10); pg.mouse.move(x0+w*.75,y0+h*.4,steps=10); pg.mouse.up()
    pg.screenshot(path='/tmp/c_sig.png')
    pg.click('#modalOk'); pg.wait_for_timeout(800)
    check('firma inviata', SIG['v'] and len(SIG['v']['strokes'])==2, SIG)
    pg.click('[data-acboard]'); pg.wait_for_timeout(800)
    t=pg.inner_text('#ac_quiz')
    check('classifica: codice attestato e segnalazioni', 'FT-1A2B3C4D' in t and 'segnalazioni' in t, t[:300])
    pg.click('.board-flag summary'); pg.wait_for_timeout(200)
    check('motivo della segnalazione', 'pagina lasciata 2 volte' in pg.inner_text('#ac_quiz'))
    pg.screenshot(path='/tmp/c_board.png', full_page=True)
    check('nessun errore titolare', not errs, errs); c.close()
    # tecnico a metà: niente attestato, solo la barra
    seed="localStorage.setItem('fiber_tools_academy',JSON.stringify({x:{fibercop:{ok:true,best:95},openfiber:{ok:true,best:100}}}));"
    c,pg,errs=ctx(b,'tecnico','m@x.it',seed)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    check('a metà: niente attestato, progresso 2 su 5', pg.locator('[data-accert]').count()==0 and '2 su 5' in pg.inner_text('.ac-certbox'))
    # esame: promosso
    pg.evaluate("acStart('enel',4)"); pg.wait_for_timeout(300); play(pg,True)
    check('timbro PROMOSSO', pg.inner_text('.qz-verdict')=='PROMOSSO')
    pg.screenshot(path='/tmp/c_prom.png')
    # esame: bocciato
    pg.evaluate("acStart('tecnica',3)"); pg.wait_for_timeout(300); play(pg,False)
    check('timbro BOCCIATO', pg.inner_text('.qz-verdict')=='BOCCIATO')
    pg.screenshot(path='/tmp/c_boc.png')
    # uscita dalla pagina
    pg.evaluate("acStart('tecnica',3)"); pg.wait_for_timeout(300)
    def leave():
        pg.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(100)
        pg.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false}); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(300)
    leave()
    check('prima uscita: avviso, esame continua', pg.locator('.qz-end').count()==0 and 'annullato' in pg.inner_text('#toastWrap'))
    pg.evaluate("document.querySelector('.qz-q').dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true}))"); pg.wait_for_timeout(200)
    leave()
    check('seconda uscita: annullato e bocciato', pg.locator('.qz-end').count()==1 and pg.inner_text('.qz-verdict')=='BOCCIATO' and 'annullato' in pg.inner_text('.qz-annul'))
    q=[x for x in sent if x.get('action')=='quizSave'][-1]
    check('al server: annullato, 2 uscite, copia', q['annullato'] and q['uscite']==2 and q['copie']>=1 and q['pct']==0, q)
    # completa e scarica l'attestato
    pg.evaluate("(()=>{const d=acLoad(); ['tecnica','mista'].forEach(k=>d.x[k]={ok:true,best:100}); acStore(d); ac.view='home'; ac.track=null; acRender();})()"); pg.wait_for_timeout(200)
    check('5 su 5: attestato disponibile', pg.locator('[data-accert]').count()==1)
    with pg.expect_download() as d: pg.click('[data-accert]')
    data=open(d.value.path(),'rb').read(); shutil.copy(d.value.path(),'/tmp/attestato2.pdf')
    check('PDF attestato valido', data.startswith(b'%PDF') and len(data)>60000, len(data))
    check('nessun errore tecnico', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
