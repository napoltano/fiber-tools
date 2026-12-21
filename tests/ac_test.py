from playwright.sync_api import sync_playwright
import json, sys
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:400]}'),flush=True); fails+=(not c)
ACC={"token":"TOK","stato":"attivo","ruolo":"tecnico","nome":"MARIO ROSSI","email":"m@x.it","societa":"DITTA"}
sent=[]
def handler(route):
    b=json.loads(route.request.post_data or '{}'); sent.append(b); a=b.get('action')
    if a=='me': body={"status":"success","user":{k:ACC[k] for k in ['email','nome','societa','stato','ruolo']}}
    elif a=='quizSave': body={"status":"success","quiz":{}}
    else: body={"status":"success","version":26}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});localStorage.setItem('fiber_tools_script_version','26');}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", handler)
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    # correttezza dei generatori
    bad=pg.evaluate("""(()=>{const out=[];for(const net of ['fibercop','openfiber','enel'])for(const g of ['num2col','col2num','tac','cable'])for(let i=0;i<400;i++){
       const q=acQ(g,net); const vs=q.opts.map(o=>String(o.v));
       if(q.opts.length!==4||new Set(vs).size!==4||vs.filter(v=>v===String(q.ok)).length!==1) out.push([net,g,q.q,vs,q.ok]);
       // verifica la risposta con le regole dell'app
       const seq=SJ_NETS[net].seq;
       if(g==='num2col'){const n=+q.q.match(/\\d+/)[0]; if(seq[n-1]!==q.ok) out.push(['wrong',net,q.q,q.ok]);}
       if(g==='col2num'){ if(seq[q.ok-1]===undefined) out.push(['wrong2',net,q.q]); }
       if(g==='tac'){const n=+q.q.match(/la fibra (\\d+)/)[1]; const f=sjFiber(net,96,n); if(q.ok!==f.color+'|'+f.ring) out.push(['wrong3',net,q.q,q.ok]);}
       if(g==='cable'){const m=q.q.match(/Cavo da (\\d+) fibre \\(tubetti da (\\d+)\\): la fibra (\\d+)/); const f=sjFiber(net,+m[1],+m[3]); if(q.ok!==f.tube+'|'+f.color+'|'+f.ring) out.push(['wrong4',net,q.q,q.ok]);}
     }
     for(let i=0;i<400;i++){const q=acQMix(); const vs=q.opts.map(o=>String(o.v)); if(vs.filter(v=>v===String(q.ok)).length!==1||new Set(vs).size!==vs.length) out.push(['mix',q.q,vs,q.ok]);}
     return out.slice(0,5);})()""")
    check('generatori: 4 opzioni diverse, una sola giusta e coerente con lo schema di giunzione (6800 domande)', not bad, bad)
    # percorso completo FiberCop rispondendo bene
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(500)
    def play(right=True):
        for _ in range(40):
            if pg.locator('.qz-end').count(): return
            ok=pg.evaluate("String(ac.run.qs[ac.run.i].ok)")
            opts=pg.evaluate("ac.run.qs[ac.run.i].opts.map(o=>String(o.v))")
            j=opts.index(ok) if right else (opts.index(ok)+1)%4
            pg.click(f'[data-qzo="{j}"]')
            if right: pg.wait_for_timeout(1050)
            else: pg.click('[data-acnext]'); pg.wait_for_timeout(100)
    pg.click('[data-actrack="fibercop"]'); pg.wait_for_timeout(300)
    check('esercizio 2 bloccato all’inizio', pg.locator('[data-acmis="1"].locked').count()==1)
    pg.click('[data-acmis="0"]'); pg.wait_for_timeout(300); play(False)
    check('tutto sbagliato: 0%, niente sblocco', '0%' in pg.inner_text('.qz-end') and pg.locator('[data-acstart]').count()==0)
    pg.screenshot(path='/tmp/ac_end_bad.png')
    pg.click('[data-acretry]'); pg.wait_for_timeout(300); play(True)
    check('tutto giusto: 100% e 3 stelle', '100%' in pg.inner_text('.qz-end') and '★★★' in pg.inner_text('.qz-end-stars'))
    for i in range(1,4):
        pg.click('[data-acstart]'); pg.wait_for_timeout(300); play(True)
    check('dopo 4 esercizi si sblocca l’esame', pg.locator('[data-acstart]').count()==1)
    pg.click('[data-acstart]'); pg.wait_for_timeout(300)
    check('esame: 20 domande con timer', pg.evaluate("ac.run.qs.length")==20 and pg.locator('#qzTime').count()==1)
    play(True)
    check('esame superato: colori imparati', 'FiberCop' in pg.inner_text('.qz-end h3') and pg.evaluate("acLoad().x.fibercop.ok"))
    pg.screenshot(path='/tmp/ac_end_pass.png')
    check('risultato inviato al server', any(x.get('action')=='quizSave' and x.get('track')=='fibercop' and x.get('pct')==100 for x in sent), [x for x in sent if x.get('action')=='quizSave'])
    # timeout
    pg.evaluate("acStart('fibercop',4)"); pg.wait_for_timeout(15800)
    check('tempo scaduto conta come errore', 'Tempo scaduto' in pg.inner_text('#qzFb') if pg.locator('#qzFb').is_visible() else False)
    pg.click('[data-acquit]'); pg.wait_for_timeout(200)
    # mista bloccata, poi sbloccata
    pg.click('[data-acback]'); pg.wait_for_timeout(200)
    check('sfida mista bloccata', pg.locator('[data-acmix].locked').count()==1)
    pg.evaluate("(()=>{const d=acLoad(); d.x.openfiber={ok:true,best:95,pts:300}; d.x.enel={ok:true,best:92,pts:300}; acStore(d); acRender();})()")
    check('sfida mista sbloccata', pg.locator('[data-acmix].locked').count()==0)
    pg.click('[data-acmix]'); pg.wait_for_timeout(300); play(True)
    check('diploma', 'Diploma' in pg.inner_text('.qz-end h3'))
    pg.click('[data-acback]'); pg.wait_for_timeout(200)
    check('grado salito', 'Apprendista' not in pg.inner_text('.ac-rank'), pg.inner_text('.ac-rank'))
    pg.screenshot(path='/tmp/ac_home_done.png')
    # azzera con annulla
    pg.click('[data-acreset]'); pg.wait_for_timeout(200)
    check('azzera', not pg.evaluate("acLoad().x"))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(200)
    check('annulla azzeramento', pg.evaluate("acLoad().x.fibercop.ok"))
    # glossario
    pg.click('[data-actab="glo"]'); pg.wait_for_timeout(200)
    n=pg.locator('.glo-i').count(); check('glossario: tutte le voci', n>=40, n)
    pg.fill('#gloQ','otdr'); pg.wait_for_timeout(200)
    check('ricerca nel glossario', pg.locator('.glo-i').count()>=1 and 'OTDR' in pg.inner_text('#gloList'))
    pg.fill('#gloQ',''); pg.click('[data-glocat="Connettori"]'); pg.wait_for_timeout(200)
    check('filtro categoria', pg.locator('.glo-i').count()==4, pg.locator('.glo-i').count())
    pg.click('.glo-i >> nth=0'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/ac_glo.png')
    check('nessun errore', not errs, errs)
    b.close()
print('FALLITI:', fails or 'nessuno')
