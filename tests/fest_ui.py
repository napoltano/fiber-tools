from playwright.sync_api import sync_playwright
import json,os
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
def shim(when): return "(()=>{const R=Date,off=new R(%s)-R.now();function D(...a){return a.length?new R(...a):new.target?new R(R.now()+off):new R(R.now()+off).toString()}D.prototype=R.prototype;D.now=()=>R.now()+off;D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();" % json.dumps(when)
def handler(route): route.fulfill(status=200, content_type='application/json', body=json.dumps({"status":"success","version":37,"utenti":553,"user":{"email":"o@x.it","nome":"OWNER","societa":"D","stato":"attivo","ruolo":"proprietario","popRis":True}}))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    errs=[]
    def page(when, theme='dark', lang='it', acc=False, **kw):
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2, timezone_id='Europe/Rome', **kw)
        a={"token":"TOK","stato":"attivo","ruolo":"proprietario","nome":"OWNER","email":"o@x.it","societa":"D"}
        c.add_init_script(shim(when)+f"if(!localStorage.getItem('x')){{const s=(k,v)=>localStorage.setItem(k,v);s('x','1');s('theme','{theme}');s('fiber_tools_lang','{lang}');s('fiber_tools_lang_asked','1');s('fiber_tools_news_seen','2026-12-21a');s('fiber_tools_onboarded','1');s('fiber_tools_geo_off','1');{'s('+json.dumps('fiber_tools_account')+','+json.dumps(json.dumps(a))+');' if acc else ''}}}")
        pg=c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.route("**/script.google.com/**", handler)
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500); return pg
    fest=lambda pg: pg.evaluate("document.documentElement.dataset.fest||''")
    # date
    pg=page('2026-12-22T23:59:57')
    check('22 dicembre: aspetto normale', fest(pg)=='' and pg.locator('.fest-el').count()==0)
    norm=pg.inner_text('#donateCard')
    pg.wait_for_timeout(3000); check('a mezzanotte parte Natale da solo', fest(pg)=='natale')
    exp={'2026-12-23':'natale','2026-12-26':'natale','2026-12-27':'fineanno','2026-12-31':'fineanno','2027-01-01':'capodanno','2027-01-02':'','2027-01-06':'epifania','2027-02-09':'carnevale','2027-02-14':'valentino','2027-03-08':'donna','2027-03-28':'pasqua','2027-03-29':'pasquetta','2028-04-16':'pasqua','2028-02-29':'carnevale','2027-04-25':'liberazione','2027-05-01':'lavoro','2027-06-02':'repubblica','2027-08-15':'ferragosto','2027-08-16':'','2027-10-31':'halloween','2027-12-08':'immacolata','2027-07-10':''}
    got=pg.evaluate("ds=>ds.map(d=>festOf(new Date(d+'T12:00:00')))", list(exp)); check('calendario delle feste', got==list(exp.values()), [x for x in zip(exp,got) if exp[x[0]]!=x[1]])
    # natale
    pg=page('2026-12-24T20:00:00')
    check('24: Buona Vigilia, cappello, luci, neve', 'Buona Vigilia' in pg.inner_text('.hero') and pg.locator('.fest-hat').count()==1 and pg.locator('.fest-luci i').count()==12 and pg.evaluate("FX.layers.length")==2)
    an=lambda pg,ps: pg.evaluate("ps=>getComputedStyle(document.querySelector('#heroColors span'),ps).animationName",ps)
    check('puntini accesi come lucine, colori veri', an(pg,'::before')=='festGlow' and pg.evaluate("getComputedStyle(document.querySelector('#heroColors span')).backgroundColor")!='rgba(0, 0, 0, 0)')
    check('donazione natalizia', 'albero' in pg.inner_text('#donateCard') and pg.get_attribute('#donateBtn','href').startswith('https://www.paypal.com/'))
    check('i tocchi passano attraverso la neve', pg.evaluate("getComputedStyle(document.querySelector('.fest-full')).pointerEvents")=='none')
    pg.screenshot(path='/tmp/f_natale.png'); pg.wait_for_timeout(8500); check('la nevicata a tutto schermo finisce', pg.locator('.fest-full').count()==0)
    pg.locator('#donateCard').scroll_into_view_if_needed(); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/f_dona.png')
    pg.evaluate("openScreen('pfsScreen','PFS','')"); pg.wait_for_timeout(500); check('fuori dalla home le animazioni si fermano', pg.evaluate("FX.raf")==0)
    pg.evaluate("goHome()"); pg.wait_for_timeout(500); check('tornando in home ripartono', pg.evaluate("FX.raf")!=0)
    pg.evaluate("setSun(true)"); check('pieno sole: niente tema', fest(pg)=='' and pg.locator('.fest-el').count()==0); pg.evaluate("setSun(false)"); check('spento il pieno sole torna', fest(pg)=='natale')
    pg=page('2026-12-26T23:59:57'); pg.wait_for_timeout(2500); check('dal 26 al 27: passa a fine anno', fest(pg)=='fineanno' and pg.locator('.fest-hat').count()==0)
    # conto alla rovescia e mezzanotte
    pg=page('2026-12-29T21:58:55'); t=pg.evaluate("[...document.querySelectorAll('#festCd b')].map(x=>x.textContent)")
    check('conto alla rovescia giusto', t[:3]==['2','02','01'] or t[:3]==['2','02','00'], t); check('puntini che scoppiettano', an(pg,'::after')=='festBoom'); check('verso il 2027', pg.inner_text('#festYear')=='2027'); pg.screenshot(path='/tmp/f_conto.png')
    pg=page('2026-12-31T23:59:54'); pg.wait_for_timeout(1000); check('ultimi secondi evidenziati', pg.locator('.fest-cd.last').count()==1); pg.wait_for_timeout(5200)
    check('scocca la mezzanotte: Buon anno 2027 e fuochi', fest(pg)=='capodanno' and 'Buon anno 2027' in pg.inner_text('.hero') and pg.locator('.fest-full').count()==1, pg.inner_text('.hero')); pg.screenshot(path='/tmp/f_anno.png')
    pg=page('2027-01-01T23:59:57'); pg.wait_for_timeout(2500); check('2 gennaio: puntini normali', an(pg,'::before')=='none' and an(pg,'::after')=='none'); check('2 gennaio: tutto come prima', fest(pg)=='' and pg.locator('.fest-el').count()==0 and pg.inner_text('#donateCard')==norm and not pg.evaluate("document.documentElement.style.cssText"))
    # interruttore, anteprima, lingue, movimento ridotto
    pg=page('2026-12-25T10:00:00','light',acc=True); pg.wait_for_timeout(1500); pg.screenshot(path='/tmp/f_chiaro.png'); pg.evaluate("void openSettings()"); pg.wait_for_timeout(400)
    check('impostazioni: anche lì la frase a tema', 'albero' in pg.inner_text('#modalBody')); pg.uncheck('#setFest'); check('si può spegnere', fest(pg)==''); pg.check('#setFest'); check('e riaccendere', fest(pg)=='natale')
    pg.select_option('#setFestTry','halloween'); pg.wait_for_timeout(1500); check('anteprima admin', fest(pg)=='halloween' and pg.locator('#homeScreen.active').count()==1); pg.screenshot(path='/tmp/f_hall.png')
    for k in ['epifania','carnevale','valentino','pasqua','ferragosto','repubblica']:
        pg.evaluate("k=>{festPreview=k;festApply()}",k); pg.wait_for_timeout(1800); pg.screenshot(path=f'/tmp/f_{k}.png',clip={'x':0,'y':0,'width':390,'height':420})
    pg=page('2026-12-25T10:00:00',lang='en'); pg.wait_for_timeout(1500); check('inglese', 'Merry Christmas' in pg.inner_text('.hero') and 'tree' in pg.inner_text('#donateCard'), pg.inner_text('.hero')); check('utente senza account: niente anteprima', pg.evaluate("(openSettings(),!document.getElementById('setFestTry'))"))
    pg=page('2026-12-25T10:00:00',reduced_motion='reduce'); check('movimento ridotto: tema sì, animazioni no', fest(pg)=='natale' and not pg.evaluate("FX.on"))
    check('nessuna larghezza in eccesso', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check('nessun errore', not errs, errs); b.close()
print('FALLITI:', fails or 'nessuno')
