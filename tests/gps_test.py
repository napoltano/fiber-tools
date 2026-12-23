from playwright.sync_api import sync_playwright
import json, time
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:400]}'),flush=True); fails+=(not c)
TILE=open(''+__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'tile.png')+'','rb').read()
POS={"NA_01_05":{"pfs":"NA_01_05","lat":40.85005,"lng":14.27,"anello":"NA_01"},"NA_01_06":{"pfs":"NA_01_06","lat":40.8505,"lng":14.2700,"anello":"NA_01"},"A123_CNO_9":{"pfs":"A123_CNO_9","lat":40.8509,"lng":14.2703,"anello":"A123"}}
ACC={"token":"t","stato":"attivo","ruolo":"tecnico","nome":"Mario Rossi","email":"m@x.it"}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    for theme in ['light','dark']:
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, color_scheme=theme, device_scale_factor=2,
            geolocation={'latitude':40.85,'longitude':14.27,'accuracy':6}, permissions=['geolocation','camera','microphone'], accept_downloads=True)
        c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');"
            f"if(!sessionStorage.getItem('x')){{sessionStorage.setItem('x',1);localStorage.setItem('fiber_tools_account',{json.dumps(json.dumps(ACC))});localStorage.setItem('fiber_tools_pfs_pos',{json.dumps(json.dumps(POS))});}}")
        pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route("**/script.google.com/**", lambda r: r.fulfill(status=200, content_type='application/json', body='{"status":"error","message":"offline test"}'))
        pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type='image/png', body=TILE, headers={'Access-Control-Allow-Origin':'*'}))
        pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body=json.dumps({"address":{"road":"Via Toledo","house_number":"12","postcode":"80134","city":"Napoli","ISO3166-2-lvl6":"IT-NA","state":"Campania","country":"Italia"}})))
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500)
        T=theme+': '
        check(T+'riquadro Metro GPS (08)', pg.is_visible('[data-open="metroScreen"]') and '08' in pg.inner_text('[data-open="metroScreen"]'))
        check(T+'posizioni caricate', pg.evaluate("Object.keys(getPositions()).length")==3, pg.evaluate("Object.keys(getPositions()).length"))
        pg.screenshot(path=f'/tmp/home_{theme}.png', full_page=True)
        # ---------- METRO: cammina ----------
        pg.click('[data-open="metroScreen"]'); pg.wait_for_timeout(1500)
        check(T+'mappa metro caricata', pg.locator('#mtMap .leaflet-tile').count()>0)
        pg.click('#mtStart'); pg.wait_for_timeout(800)
        check(T+'in registrazione', pg.evaluate("mt.rec && !mt.paused") and 'Pausa' in pg.inner_text('#mtStart'))
        lat=40.85
        for i in range(1,11):
            lat=40.85+i*0.0001   # ~11 m per passo, verso nord
            c.set_geolocation({'latitude':lat,'longitude':14.27,'accuracy':6}); pg.wait_for_timeout(350)
            if i==5: pg.click('#mtMark'); pg.wait_for_timeout(300)
        # rumore da fermo: non deve aggiungere metri
        d1=pg.evaluate("mtTotal()")
        for k in range(4):
            c.set_geolocation({'latitude':lat+0.00001*(k%2),'longitude':14.27,'accuracy':8}); pg.wait_for_timeout(300)
        d2=pg.evaluate("mtTotal()")
        check(T+'distanza a piedi ~111 m', 100<=d1<=115, d1)
        check(T+'fermo: nessun metro in più', abs(d2-d1)<0.5, (d1,d2))
        # punto impreciso scartato
        c.set_geolocation({'latitude':lat+0.001,'longitude':14.27,'accuracy':80}); pg.wait_for_timeout(400)
        check(T+'GPS impreciso scartato', abs(pg.evaluate("mtTotal()")-d1)<0.5)
        c.set_geolocation({'latitude':lat,'longitude':14.27,'accuracy':6}); pg.wait_for_timeout(300)
        check(T+'punto segnato con PFS vicino', pg.evaluate("mt.marks.length")==1 and 'NA_01_06' in pg.evaluate("mt.marks[0].label"), pg.evaluate("mt.marks"))
        check(T+'cavo consigliato (10%)', 'Cavo consigliato' in pg.inner_text('#mtCable'), pg.inner_text('#mtCable'))
        pg.fill('#mtFix','20'); pg.wait_for_timeout(200)
        exp=pg.evaluate("Math.ceil((mtTotal()*1.1+20)/5)*5")
        check(T+'scorta + metri in più', f"{exp}" in pg.inner_text('#mtCable').replace('.',''), (exp, pg.inner_text('#mtCable')))
        check(T+'schermo acceso in registrazione', pg.evaluate("window.__mtRec===true"))
        pg.screenshot(path=f'/tmp/metro_walk_{theme}.png', full_page=True)
        pg.click('#mtStart'); pg.wait_for_timeout(300)
        check(T+'pausa', pg.evaluate("mt.paused") and 'Riprendi' in pg.inner_text('#mtStart'))
        # salva
        pg.click('#mtSave'); pg.wait_for_timeout(400)
        pg.fill('#mtSaveName','Via Toledo prova'); pg.click('#modalOk'); pg.wait_for_timeout(500)
        check(T+'misura salvata', pg.evaluate("mtLoadSaved().length")==1 and 'Via Toledo prova' in pg.inner_text('#mtSaved'))
        gpx=pg.evaluate("mtGpx(mtLoadSaved()[0])"); kml=pg.evaluate("mtKml(mtLoadSaved()[0])"); txt=pg.evaluate("mtText(mtLoadSaved()[0])")
        check(T+'GPX valido', gpx.count('<trkpt')>=10 and '<wpt' in gpx, gpx[:200])
        check(T+'KML valido', '<LineString>' in kml and 'NA_01_06' in kml)
        check(T+'testo WhatsApp', 'Cavo consigliato' in txt and 'maps.google.com' in txt, txt)
        # ricarica: la misura resta
        pg.reload(); pg.wait_for_timeout(1500)
        pg.click('[data-open="metroScreen"]'); pg.wait_for_timeout(1200)
        check(T+'misura ancora lì dopo il ricaricamento', pg.evaluate("mt.pts.length")>=10)
        # ---------- METRO: mappa ----------
        pg.click('#mtNew'); pg.wait_for_timeout(300)
        pg.click('[data-mtmode="map"]'); pg.wait_for_timeout(500)
        check(T+'modalità mappa', pg.evaluate("mt.mode")=='map' and pg.is_visible('#mtCtrlMap'))
        pg.evaluate("mt.map.setView([40.8503,14.2701],18)"); pg.wait_for_timeout(800)
        check(T+'PFS sulla mappa', pg.evaluate("mt.pfsLayer.getLayers().length")==3, pg.evaluate("mt.pfsLayer.getLayers().length"))
        pt=pg.evaluate("(()=>{const p=mt.map.latLngToContainerPoint([40.85005,14.27]);const r=$('mtMap').getBoundingClientRect();return [r.left+p.x+5,r.top+p.y+4]})()")
        pg.mouse.click(pt[0],pt[1]); pg.wait_for_timeout(300)
        pt2=pg.evaluate("(()=>{const p=mt.map.latLngToContainerPoint([40.8505,14.2709]);const r=$('mtMap').getBoundingClientRect();return [r.left+p.x,r.top+p.y]})()")
        pg.mouse.click(pt2[0],pt2[1]); pg.wait_for_timeout(300)
        check(T+'tocco vicino al PFS si aggancia', pg.evaluate("mt.pts.length")==2 and 'NA_01_05' in (pg.evaluate("mt.pts[0].label") or ''), pg.evaluate("mt.pts"))
        dd=pg.evaluate("mtTotal()")
        check(T+'distanza sulla mappa ~92 m', 85<dd<100, dd)
        pg.click('#mtHere'); pg.wait_for_timeout(300)
        check(T+'punto dove sono', pg.evaluate("mt.pts.length")==3)
        pg.screenshot(path=f'/tmp/metro_map_{theme}.png', full_page=True)
        pg.click('#mtUndo'); pg.wait_for_timeout(200)
        check(T+'annulla ultimo', pg.evaluate("mt.pts.length")==2)
        pg.click('[data-mtren="1"]'); pg.wait_for_timeout(300)
        pg.click('[data-mtsug="POZZETTO"]'); pg.keyboard.type('3'); pg.click('#modalOk'); pg.wait_for_timeout(300)
        check(T+'rinomina punto', pg.evaluate("mt.pts[1].label")=='POZZETTO 3', pg.evaluate("mt.pts[1].label"))
        check(T+'nome predefinito da PFS a punto', pg.evaluate("mtDefaultName()")=='PFS NA_01_05 → POZZETTO 3', pg.evaluate("mtDefaultName()"))
        # uscita: GPS spento se non registra
        pg.click('#metroScreen [data-back]'); pg.wait_for_timeout(400)
        check(T+'GPS spento uscendo', pg.evaluate("mt.watch")==None)
        # ---------- FOTO GPS ----------
        c.set_geolocation({'latitude':40.85003,'longitude':14.27,'accuracy':5})
        pg.click('#geoCamBtn'); pg.wait_for_timeout(3500)
        check(T+'fotocamera avviata', pg.evaluate("!!gc.stream && $('gcVideo').readyState>=2"), pg.inner_text('#gcMsg'))
        check(T+'PFS automatico', 'NA_01_05' in pg.inner_text('#gcPfsTxt') and 'auto' in pg.inner_text('#gcPfsTxt'), pg.inner_text('#gcPfsTxt'))
        check(T+'mini mappa nel timbro', pg.evaluate("!$('gcMiniPrev').hidden && !!gcMini.canvas"))
        pg.evaluate("window.dispatchEvent(new DeviceOrientationEvent(gc.compassEvt,{alpha:90,beta:90,gamma:0,absolute:true}))"); pg.wait_for_timeout(1200)
        check(T+'direzione dalla bussola (ovest)', 'Direzione 270° O' in pg.inner_text('#gcStLines'), pg.inner_text('#gcStLines'))
        pg.click('[data-gctag="DOPO"]'); pg.wait_for_timeout(300)
        check(T+'etichetta Dopo nel timbro', 'DOPO' in pg.inner_text('#gcStLines'))
        # scelta PFS a mano
        pg.click('#gcPfsBtn'); pg.wait_for_timeout(300)
        check(T+'elenco PFS vicini', pg.locator('#gcPickList [data-gcpick]').count()==5, pg.inner_text('#gcPickList'))
        pg.fill('#gcPickQ','A123'); pg.wait_for_timeout(200)
        pg.click('[data-gcpick="A123_CNO_9"]'); pg.wait_for_timeout(1100)
        check(T+'CNO scelto a mano', 'CNO A123_CNO_9' == pg.inner_text('#gcPfsTxt') and 'CNO A123_CNO_9' in pg.inner_text('#gcStLines'), (pg.inner_text('#gcPfsTxt'), pg.inner_text('#gcStLines')))
        pg.screenshot(path=f'/tmp/geocam_{theme}.png')
        # impostazioni
        pg.click('#gcSettings'); pg.wait_for_timeout(300)
        pg.check('#gcSetName'); pg.select_option('#gcSetFmt','dms'); pg.screenshot(path=f'/tmp/geocam_set_{theme}.png'); pg.click('#gcSheetClose'); pg.wait_for_timeout(1100)
        st=pg.inner_text('#gcStLines')
        check(T+'nome e coordinate in gradi/minuti', 'MARIO ROSSI' in st and "40°51'" in st, st)
        # scatto
        with pg.expect_download(timeout=8000) as dl:
            pg.click('#gcShutter')
        name=dl.value.suggested_filename
        check(T+'nome file con CNO e Dopo', name.startswith('FiberTools_A123_CNO_9_DOPO_'), name)
        pg.wait_for_timeout(1500)
        idx=pg.evaluate("gcArchIndex()")
        check(T+'copia nell’archivio collegata al CNO', len(idx)==1 and idx[0]['pfs']=='A123_CNO_9' and idx[0]['tag']=='DOPO', idx)
        # foto: EXIF con direzione e immagine con mappa
        info=pg.evaluate("""(async()=>{const it=gc.items[0];const b=new Uint8Array(await it.blob.arrayBuffer());let s='';for(let i=0;i<4000;i++)s+=String.fromCharCode(b[i]);return {exif:s.includes('Exif'),m:s.includes('M\\u0000'),w:0}})()""")
        check(T+'EXIF presente', info['exif'], info)
        url=pg.evaluate("gc.items[0].url")
        pg.evaluate("u=>{const i=new Image();i.id='shot';i.src=u;i.style='position:fixed;inset:0;width:100%;z-index:999;background:#000';document.body.appendChild(i)}", url); pg.wait_for_timeout(800)
        pg.screenshot(path=f'/tmp/shot_{theme}.png'); pg.evaluate("$('shot').remove()")
        # archivio nella fotocamera
        pg.click('#gcSettings'); pg.wait_for_timeout(500)
        check(T+'info archivio', '1 foto' in pg.inner_text('#gcArchInfo'), pg.inner_text('#gcArchInfo'))
        pg.click('#gcArchOpen'); pg.wait_for_timeout(900)
        check(T+'archivio diviso per PFS', 'CNO A123_CNO_9 · 1' in pg.inner_text('#gcArchBody'), pg.inner_text('#gcArchBody'))
        pg.click('[data-gcone]'); pg.wait_for_timeout(600)
        check(T+'foto singola', pg.is_visible('.gc-arch-one img'))
        pg.screenshot(path=f'/tmp/arch_{theme}.png')
        pg.click('#gcArchClose'); pg.wait_for_timeout(300); pg.click('#gcArchClose'); pg.wait_for_timeout(200)
        pg.click('#gcClose'); pg.wait_for_timeout(500)
        check(T+'bussola spenta alla chiusura', pg.evaluate("gc.compassH===null"))
        # scheda del CNO: foto + tasto Foto
        pg.evaluate("void openPosSheet('A123_CNO_9')"); pg.wait_for_timeout(1500)
        check(T+'foto nella scheda del CNO', pg.is_visible('#psGcSec') and pg.locator('#psGc [data-gcph]').count()==1)
        pg.screenshot(path=f'/tmp/sheet_{theme}.png')
        pg.click('#psGc [data-gcph]'); pg.wait_for_timeout(800)
        check(T+'visualizza foto dalla scheda', pg.is_visible('.gcv-img'))
        pg.click('#modalCancel'); pg.wait_for_timeout(1500)
        check(T+'torna alla scheda', pg.is_visible('#psGcSec'))
        pg.click('[data-ps="cam"]'); pg.wait_for_timeout(2500)
        check(T+'Foto dalla scheda: PFS già collegato', not pg.is_hidden('#geocam') and pg.inner_text('#gcPfsTxt')=='CNO A123_CNO_9', pg.inner_text('#gcPfsTxt'))
        pg.click('#gcClose'); pg.wait_for_timeout(300)
        # gemini: nuove schermate
        check(T+'Gemini apre Metro GPS', pg.evaluate("gemOpen('metro_gps') && $('metroScreen').classList.contains('active')"))
        check(T+'nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
