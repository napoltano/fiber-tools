from playwright.sync_api import sync_playwright
import json, base64
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
PDF=b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
open('/tmp/prova.pdf','wb').write(PDF)
docs=[{"id":"F1","titolo":"Procedura attivazione","cat":"Procedure","note":"rev. 3","mime":"application/pdf","size":len(PDF),"data":"18/12/2026 10:00","ver":1,"autore":"OWNER"}]
store={"F1":base64.b64encode(PDF).decode()}
sent=[]
def mk(role):
    def handler(route):
        b=json.loads(route.request.post_data or '{}'); a=b.get('action'); sent.append(a)
        if a=='me': body={"status":"success","user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":role}}
        elif a=='docsList': body={"status":"success","docs":docs,"cats":["Procedure","Colori e standard","Schede tecniche","Sicurezza","Altro"],"canEdit":role!='tecnico'}
        elif a=='docGet': body={"status":"success","id":b['id'],"ver":1,"mime":"application/pdf","b64":store[b['id']]}
        elif a=='docUpload':
            d={"id":"F%d"%(len(docs)+5),"titolo":b['titolo'],"cat":b['cat'],"note":b.get('note',''),"mime":b['mime'],"size":len(base64.b64decode(b['b64'])),"data":"20/12/2026","ver":2,"autore":"OWNER"}
            docs.append(d); store[d['id']]=b['b64']; body={"status":"success","doc":d}
        elif a=='docDelete':
            docs[:]=[x for x in docs if x['id']!=b['id']]; body={"status":"success"}
        else: body={"status":"success","version":26}
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
    return handler
def ctx(b, role):
    ACC={"token":"TOK","stato":"attivo","ruolo":role,"nome":"OWNER","email":"o@x.it","societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_script_version','26');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", mk(role))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500); return c,pg,errs
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    # senza account
    c=b.new_context(service_workers='block'); c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1')")
    pg=c.new_page(); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2000)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(300); pg.click('[data-actab="doc"]'); pg.wait_for_timeout(300)
    check('senza account: documenti bloccati', 'Documenti riservati' in pg.inner_text('#ac_doc'))
    pg.click('[data-actab="quiz"]'); check('senza account il quiz funziona', pg.locator('[data-actrack]').count()==4); c.close()
    # tecnico
    c,pg,errs=ctx(b,'tecnico')
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(300); pg.click('[data-actab="doc"]'); pg.wait_for_timeout(2000)
    check('tecnico vede il documento', 'Procedura attivazione' in pg.inner_text('#docList'))
    check('tecnico non può caricare né togliere', pg.locator('#docAdd').count()==0 and pg.locator('[data-docdel]').count()==0)
    check('salvato da solo sul telefono', 'Sul telefono' in pg.inner_text('#docList'), pg.inner_text('#docList'))
    c.set_offline(True); pg.evaluate("window.dispatchEvent(new Event('offline'))")
    pg.click('[data-docopen]'); pg.wait_for_timeout(600)
    check('senza campo si apre lo stesso', pg.is_visible('#modal') and pg.locator('#modalBody a[download]').count()==1)
    href=pg.get_attribute('#modalBody a[download]','href')
    data=pg.evaluate(f"fetch('{href}').then(r=>r.arrayBuffer()).then(b=>new TextDecoder().decode(b))")
    check('contenuto del PDF corretto', data.startswith('%PDF-1.4'), data[:20])
    pg.screenshot(path='/tmp/doc_open.png')
    pg.click('#modalCancel'); c.set_offline(False)
    check('nessun errore (tecnico)', not errs, errs); c.close()
    # admin
    c,pg,errs=ctx(b,'proprietario')
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(300); pg.click('[data-actab="doc"]'); pg.wait_for_timeout(1500)
    pg.click('#docAdd'); pg.wait_for_timeout(300)
    pg.set_input_files('#docFile','/tmp/prova.pdf'); pg.wait_for_timeout(200)
    check('titolo proposto dal nome del file', pg.input_value('#docTit')=='prova')
    pg.fill('#docTit','Schede splitter'); pg.select_option('#docCat','Schede tecniche'); pg.click('#modalOk'); pg.wait_for_timeout(2000)
    check('documento caricato e in elenco', 'Schede splitter' in pg.inner_text('#docList') and 'docUpload' in sent, pg.inner_text('#docList'))
    pg.screenshot(path='/tmp/doc_list.png')
    pg.locator('[data-docid="F1"] [data-docdel]').click(); pg.wait_for_timeout(300)
    check('tolto subito dall’elenco', 'Procedura attivazione' not in pg.inner_text('#docList'))
    pg.click('.toast.undo .t-undo'); pg.wait_for_timeout(300)
    check('Annulla lo rimette', 'Procedura attivazione' in pg.inner_text('#docList') and 'docDelete' not in sent)
    pg.locator('[data-docid="F1"] [data-docdel]').click(); pg.wait_for_timeout(6800)
    check('senza Annulla viene tolto dal server', 'docDelete' in sent and not any(d['id']=='F1' for d in docs))
    check('nessun errore (admin)', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
