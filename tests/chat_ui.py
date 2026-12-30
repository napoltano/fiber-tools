from playwright.sync_api import sync_playwright
import json, os, subprocess, time, urllib.request
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
HERE=os.path.dirname(os.path.abspath(__file__))
srv=subprocess.Popen(['node',os.path.join(HERE,'_bridge.js')],stdout=subprocess.PIPE,env={**os.environ,'PORT':'8799'}); srv.stdout.readline()
def api(b):
    r=urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8799/',data=json.dumps(b).encode(),method='POST')); return json.loads(r.read())
def reset(): urllib.request.urlopen('http://127.0.0.1:8799/reset-limits').read()
tok={e:api({'action':'login','email':e,'password':'password1'})['token'] for e in ['owner@x.it','tec@x.it','t2@x.it','t3@x.it','t4@x.it']}
def handler(route):
    body=urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8799/',data=(route.request.post_data or '{}').encode(),method='POST')).read()
    route.fulfill(status=200, content_type='application/json', body=body)
def ctx(b, email, nome, ruolo):
    ACC={"token":tok[email],"stato":"attivo","ruolo":ruolo,"nome":nome,"email":email,"societa":"D"}
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
    c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang','it');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_onboarded','1');localStorage.setItem('fiber_tools_script_version','38');localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});}}")
    pg=c.new_page(); pg.errs=[]; pg.on('pageerror', lambda e: pg.errs.append(str(e))); pg.route("**/script.google.com/**", handler)
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2500)
    if pg.evaluate("!$('modal').hidden"): pg.evaluate("closeModal(false)"); pg.wait_for_timeout(300)
    return c,pg
def openChat(pg):
    pg.evaluate("openScreen('chatScreen','Chat dei tecnici','Aiutiamoci tra colleghi')"); pg.wait_for_timeout(1500)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c1,a=ctx(b,'tec@x.it','LUCA BIANCHI','tecnico')
    check('il riquadro della chat c’è in home', a.locator('[data-open="chatScreen"]').count()==1)
    openChat(a)
    check('la prima volta compaiono le regole', 'Regole della chat' in a.inner_text('#modalTitle') and not a.evaluate("$('modal').hidden"))
    a.screenshot(path='/tmp/chat_rules.png')
    a.click('#modalOk'); a.wait_for_timeout(300)
    check('chat vuota', 'nessun messaggio' in a.inner_text('#chatList').lower(), a.inner_text('#chatList'))
    check('il microfono non copre il pulsante Invia', a.evaluate("$('gemFab').hidden"))
    a.evaluate("""(()=>{window.__saw=0;const ob=new MutationObserver(()=>{const el=document.querySelector('.chat-m.mine.sending');if(el&&/invio/.test(el.textContent))window.__saw=performance.now()-window.__t0});ob.observe(document.getElementById('chatList'),{childList:true,subtree:true});})()""")
    a.fill('#chatInput','Ciao a tutti! Qualcuno sa il numero ordine per il SICO?'); a.evaluate("window.__t0=performance.now()"); a.click('#chatSend'); a.wait_for_timeout(1500)
    saw=a.evaluate("window.__saw")
    check(f'il mio messaggio compare subito, «invio…» ({saw:.0f} ms), prima della risposta del server', 0<saw<300, saw)
    check('il messaggio compare come mio', a.locator('.chat-m.mine').count()==1 and 'SICO' in a.inner_text('.chat-m.mine'))
    reset(); a.fill('#chatInput','sei uno str0nz0'); a.click('#chatSend'); a.wait_for_timeout(1500)
    check('con una parolaccia non parte e lo dice', a.locator('.chat-m').count()==1 and 'parolacce' in a.inner_text('#toastWrap').lower() and a.input_value('#chatInput')=='sei uno str0nz0', a.inner_text('#toastWrap'))
    reset(); a.fill('#chatInput','chiamami al 333 123 4567'); a.click('#chatSend'); a.wait_for_timeout(1300)
    check('il numero di telefono viene coperto', '[numero nascosto]' in a.inner_text('#chatList') and '4567' not in a.inner_text('#chatList'), a.inner_text('#chatList'))
    # un collega risponde e mette 👍
    c2,o=ctx(b,'t2@x.it','ANNA VERDI','tecnico'); openChat(o); o.click('#modalOk'); o.wait_for_timeout(300)
    check('l’altro tecnico vede i messaggi con nome e società', 'Luca Bianchi' in o.inner_text('#chatList') and 'DITTA BIANCHI' in o.inner_text('#chatList'), o.inner_text('#chatList'))
    first=o.locator('.chat-m').first
    first.locator('[data-cup]').click(); o.wait_for_timeout(800)
    check('👍', '👍 1' in first.inner_text())
    first.locator('[data-cre]').click(); o.wait_for_timeout(200)
    check('rispondi: si vede a cosa rispondi', not o.evaluate("$('chatReply').hidden") and 'SICO' in o.inner_text('#chatReply'))
    reset(); o.fill('#chatInput','Sì: numero ordine FW e il codice cliente'); o.click('#chatSend'); o.wait_for_timeout(1300)
    check('la risposta cita il messaggio', o.locator('.chat-m.mine .chat-q').count()==1 and 'SICO' in o.inner_text('.chat-m.mine .chat-q'))
    # arriva dall'altra parte da solo, entro pochi secondi
    t0=time.time()
    while time.time()-t0<8 and 'numero ordine FW' not in a.inner_text('#chatList'): a.wait_for_timeout(200)
    dt=time.time()-t0
    check(f'Luca vede la risposta da solo, senza ricaricare (attesa {dt:.1f} s)', 'numero ordine FW' in a.inner_text('#chatList') and dt<5, dt)
    a.screenshot(path='/tmp/chat_tec.png', full_page=False)
    # segnalazioni: 3 persone su un messaggio di Luca
    o.locator('.chat-m').first.locator('[data-cmore]').click(); o.wait_for_timeout(300); o.click('[data-cact="report"]'); o.wait_for_timeout(300)
    o.screenshot(path='/tmp/chat_report.png'); o.click('[data-cmot="spam"]'); o.wait_for_timeout(1000)
    check('segnalazione inviata', 'segnalazione inviata' in o.inner_text('#toastWrap').lower(), o.inner_text('#toastWrap'))
    mid=api({'action':'chatPoll','token':tok['t2@x.it']})['msgs'][0]['id']
    api({'action':'chatReport','token':tok['t3@x.it'],'id':mid,'motivo':'spam'}); api({'action':'chatReport','token':tok['t4@x.it'],'id':mid,'motivo':'offensivo'})
    o.evaluate("chatPoll(true)"); o.wait_for_timeout(1000)
    check('con 3 segnalazioni sparisce per gli altri', 'Qualcuno sa il numero' not in o.inner_text('#chatList'))
    a.evaluate("chatPoll(true)"); a.wait_for_timeout(1000)
    check('l’autore lo vede segnato come nascosto', a.locator('.chat-m.hid').count()==1)
    # amministratore
    c3,ad=ctx(b,'owner@x.it','MARIO ROSSI','proprietario'); openChat(ad)
    if ad.evaluate("!$('modal').hidden"): ad.click('#modalOk'); ad.wait_for_timeout(300)
    check('l’amministratore vede il contatore dei segnalati', not ad.evaluate("$('chatPendBtn').hidden") and ad.inner_text('#chatPendN')=='1', ad.inner_text('#chatPendN'))
    ad.click('#chatPendBtn'); ad.wait_for_timeout(300)
    check('filtro: solo i segnalati, con i motivi', ad.locator('.chat-m').count()==1 and 'spam' in ad.inner_text('.chat-flag').lower(), ad.inner_text('#chatList'))
    ad.screenshot(path='/tmp/chat_admin.png')
    ad.locator('.chat-m [data-cmore]').click(); ad.wait_for_timeout(300)
    check('azioni di moderazione', ad.locator('[data-cact="restore"]').count()==1 and ad.locator('[data-cact="m24"]').count()==1 and ad.locator('[data-cact="ban"]').count()==1)
    ad.screenshot(path='/tmp/chat_mod.png')
    ad.click('[data-cact="m1"]'); ad.wait_for_timeout(1200)
    a.evaluate("chatPoll(true)"); a.wait_for_timeout(1000)
    check('silenziato: Luca non può scrivere e vede fino a quando', a.evaluate("$('chatInput').disabled") and 'non puoi scrivere' in a.inner_text('#chatMuted').lower(), a.inner_text('#chatMuted'))
    # pallino in home
    o.evaluate("goHome()"); o.wait_for_timeout(300)
    reset(); api({'action':'chatSend','token':tok['t3@x.it'],'testo':'Buongiorno','accept':True})
    o.evaluate("syncFromGoogleSheets(true)"); o.wait_for_timeout(2000)
    check('pallino rosso in home quando ci sono messaggi nuovi', o.evaluate("!$('chatDot').hidden"))
    o.screenshot(path='/tmp/chat_home.png')
    openChat(o); o.evaluate("goHome()"); o.wait_for_timeout(300)
    check('aperta la chat il pallino sparisce', o.evaluate("$('chatDot').hidden"))
    check('a chat chiusa non chiede più niente al server', o.evaluate("chat.timer===null"))
    # senza account
    c4=b.new_context(service_workers='block', viewport={'width':390,'height':844}); c4.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_onboarded','1')")
    n=c4.new_page(); n.route("**/script.google.com/**", handler); n.goto('http://127.0.0.1:8765/'); n.wait_for_timeout(1500)
    if n.evaluate("!$('modal').hidden"): n.evaluate("closeModal(false)")
    openChat(n); check('senza account: chat chiusa', 'riservata agli account approvati' in n.inner_text('#chatGate') and n.evaluate("$('chatComposer').hidden"))
    for pg in (a,o,ad): check('nessun errore', not pg.errs, pg.errs)
    b.close()
finally:
    srv.kill()
print('FALLITI:', fails or 'nessuno')
