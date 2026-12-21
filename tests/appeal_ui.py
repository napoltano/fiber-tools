from playwright.sync_api import sync_playwright
import json
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
ACC={"token":"TOK","stato":"attivo","ruolo":"tecnico","nome":"Mario Rossi","email":"m@x.it"}
BLK="Account bloccato automaticamente da Fiber Tools per uso anomalo (accesso da troppi dispositivi diversi). Ti abbiamo inviato un’email con i dettagli: puoi chiedere lo sblocco da qui o rispondendo all’email."
sent=[]
def handler(route):
    b=json.loads(route.request.post_data or '{}'); a=b.get('action')
    if a=='appeal': sent.append(b); body={"status":"success"}
    elif a=='login': body={"status":"error","code":"blocked","message":BLK}
    else: body={"status":"error","code":"blocked","message":BLK}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    for lang in ['it','en']:
        sent.clear()
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
        c.add_init_script(f"if(!sessionStorage.x){{sessionStorage.x=1;localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
        pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route("**/script.google.com/**", handler)
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(3500)
        T=lang+': '
        if lang!='it' and pg.is_visible('#modal') and 'Account' not in pg.inner_text('#modalTitle'): pg.click('#modalOk'); pg.wait_for_timeout(500)
        check(T+'finestra di sblocco aperta da sola', pg.is_visible('#apText'), pg.inner_text('#modalTitle') if pg.is_visible('#modal') else 'nessuna finestra')
        pg.screenshot(path=f'/tmp/appeal_{lang}.png')
        pg.fill('#apText','corto'); pg.click('#modalOk'); pg.wait_for_timeout(300)
        check(T+'testo corto segnalato', pg.is_visible('#apMsg') and not sent)
        pg.fill('#apText','Ho cambiato telefono e reinstallato l’app, uso l’account solo io.'); pg.click('#modalOk'); pg.wait_for_timeout(800)
        check(T+'richiesta inviata con token', len(sent)==1 and sent[0].get('token')=='TOK' and 'cambiato' in sent[0]['testo'], sent)
        pg.screenshot(path=f'/tmp/appeal_sent_{lang}.png')
        pg.click('#modalOk'); pg.wait_for_timeout(400)
        check(T+'finestra chiusa', pg.is_hidden('#modal'))
        pg.evaluate("void openAccountMenu()"); pg.wait_for_timeout(500)
        check(T+'menu account: pulsante Chiedi lo sblocco', pg.locator('[data-choice="appeal"]').count()==1)
        pg.click('[data-choice="appeal"]'); pg.wait_for_timeout(500)
        check(T+'dal menu si riapre il modulo', pg.is_visible('#apText'))
        pg.click('#modalCancel'); pg.wait_for_timeout(300)
        # login con account bloccato
        pg.evaluate("setAccount(null)"); pg.wait_for_timeout(200); sent.clear()
        pg.evaluate("void openAccount()"); pg.wait_for_timeout(500)
        pg.fill('#accEmail','x@y.it'); pg.fill('#accPass','password1'); pg.click('#modalOk'); pg.wait_for_timeout(1200)
        check(T+'login bloccato: si apre il modulo di sblocco', pg.is_visible('#apText'))
        pg.fill('#apText','Spiegazione abbastanza lunga per la richiesta di sblocco.'); pg.click('#modalOk'); pg.wait_for_timeout(800)
        check(T+'richiesta con email e password', len(sent)==1 and sent[0].get('email')=='x@y.it' and sent[0].get('password')=='password1', sent)
        check(T+'nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
