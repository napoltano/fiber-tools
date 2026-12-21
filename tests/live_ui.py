from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
MODE={'start':'','save':False,'me':False}; sent=[]
def h(route):
    b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(b)
    if a=='me': body={"status":"success","user":{"email":"m@x.it","nome":"MARIO","societa":"D","stato":"attivo","ruolo":"tecnico"},"esameAltrove":MODE['me']}
    elif a=='quizLive': body={"status":"success","other":MODE['start'] if b['fase']=='start' else ''}
    elif a=='quizSave': body={"status":"success","quiz":{},"annullato":MODE['save'],"motivo":"account aperto anche su un altro dispositivo durante l'esame" if MODE['save'] else ''}
    else: body={"status":"success","version":32}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
def play(pg):
    for _ in range(40):
        if pg.locator('.qz-end').count(): return
        ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)"); opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
        pg.click(f'[data-qzo="{opts.index(ok)}"]'); pg.wait_for_timeout(1050)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    ACC={"token":"TOK","stato":"attivo","ruolo":"tecnico","nome":"MARIO","email":"m@x.it","societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_geo_off','1');localStorage.setItem('fiber_tools_script_version','32');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", h)
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(400)
    # 1. esame pulito: promosso, sid inviato
    pg.evaluate("acStart('enel',4)"); pg.wait_for_timeout(500)
    st=[x for x in sent if x.get('action')=='quizLive']
    check('inizio esame segnalato al server con il dispositivo', st and st[-1]['fase']=='start' and st[-1].get('did') and st[-1].get('sid'), st)
    check('avviso di inizio esame', 'altri dispositivi' in pg.inner_text('#toastWrap'))
    play(pg)
    q=[x for x in sent if x.get('action')=='quizSave'][-1]
    check('esame pulito: PROMOSSO, sid nel salvataggio', pg.inner_text('.qz-verdict')=='PROMOSSO' and q['sid']==st[-1]['sid'], q)
    # 2. un altro dispositivo era già in esame: annullato subito
    MODE['start']='esame aperto contemporaneamente su due dispositivi'
    pg.evaluate("acStart('tecnica',3)"); pg.wait_for_timeout(1200)
    check('annullato subito: BOCCIATO e motivo dispositivo', pg.locator('.qz-end').count()==1 and pg.inner_text('.qz-verdict')=='BOCCIATO' and 'altro dispositivo' in pg.inner_text('.qz-annul'))
    mb=pg.inner_text('#modalBody')
    check('finestra con cosa è successo e perché, senza Annulla', 'due dispositivi' in mb and 'Perché' in mb and pg.locator('#modalCancel').is_hidden(), mb)
    pg.screenshot(path='/tmp/live_annul.png'); pg.click('#modalOk'); pg.wait_for_timeout(300)
    q=[x for x in sent if x.get('action')=='quizSave'][-1]
    check('al server: annullato per dispositivi', q['annullato'] and q['motivo']=='dispositivi' and q['pct']==0, q)
    # 3. il server annulla dopo: il risultato viene tolto
    MODE['start']=''; MODE['save']=True
    pg.evaluate("ac.track='openfiber'; acStart('openfiber',4)"); pg.wait_for_timeout(500); play(pg); pg.wait_for_timeout(800)
    check('revocato: BOCCIATO e finestra', pg.inner_text('.qz-verdict')=='BOCCIATO' and 'Esame annullato' in pg.inner_text('#modalTitle'), pg.inner_text('.qz-end')[:200])
    check('revoca: spiega il dispositivo', 'Perché' in pg.inner_text('#modalBody'))
    check('esame non risulta superato in locale', not pg.evaluate("!!(acLoad().x||{}).openfiber?.ok"))
    pg.click('#modalOk'); pg.wait_for_timeout(300)
    # 4. esercizio (non esame): nessun controllo
    MODE['save']=False; n=len([x for x in sent if x.get('action')=='quizLive'])
    pg.evaluate("acStart('enel',0)"); pg.wait_for_timeout(500)
    check('esercizio: nessun controllo dispositivi', len([x for x in sent if x.get('action')=='quizLive'])==n)
    pg.evaluate("ac.run=null; ac.view='home'; acRender()")
    # 5. l'altro dispositivo viene avvisato
    MODE['me']=True; pg.evaluate("refreshAccount()"); pg.wait_for_timeout(800)
    check('secondo dispositivo avvisato con il perché', 'esame in corso su un altro dispositivo' in pg.inner_text('#modalBody') and 'Perché' in pg.inner_text('#modalBody'))
    pg.click('#modalOk'); pg.wait_for_timeout(200)
    pg.evaluate("void confirmBox('x','y')"); pg.wait_for_timeout(200)
    check('le altre conferme hanno ancora Annulla', pg.locator('#modalCancel').is_visible()); pg.click('#modalCancel')
    check('nessun errore', not errs, errs); c.close(); b.close()
print('FALLITI:', fails or 'nessuno')
