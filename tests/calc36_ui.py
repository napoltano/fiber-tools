from playwright.sync_api import sync_playwright
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {str(x)[:300]}'),flush=True); fails+=(not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    for lang in ['it','en']:
        c=b.new_context(service_workers='block', viewport={'width':390,'height':844}, device_scale_factor=2)
        c.add_init_script(f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_lang','{lang}');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');}}")
        pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(2000)
        pg.click('[data-open="calculatorScreen"]'); pg.wait_for_timeout(400)
        check(f'[{lang}] voci 25–36 nascoste con tubetto da 12', pg.evaluate("[...$('rangeSelect').options].filter(o=>o.hidden).length")==2)
        pg.select_option('#tubeSizeSelect','36'); pg.wait_for_timeout(200)
        pg.fill('#fiberInput','30'); pg.wait_for_timeout(300)
        sub=pg.inner_text('#resSubtext'); tag=pg.inner_text('#resTag')
        if lang=='it':
            check('fibra 30: tubetto 1 posizione 30 su 36', 'Tubetto N° 1' in sub and 'Posizione 30 su 36' in sub, sub)
            check('fibra 30: doppia riga', tag=='DOPPIA RIGA BIANCA' and 'has-stripe2' in pg.get_attribute('#resBadge','class'), tag)
            pg.fill('#fiberInput','40'); pg.wait_for_timeout(300)
            check('fibra 40: tubetto 2 posizione 4, liscia', 'Tubetto N° 2' in pg.inner_text('#resSubtext') and 'Posizione 4 su 36' in pg.inner_text('#resSubtext') and pg.is_hidden('#resTag'), pg.inner_text('#resSubtext'))
            pg.fill('#fiberInput','20'); pg.wait_for_timeout(300)
            check('fibra 20: una riga', pg.inner_text('#resTag')=='RIGA BIANCA' and 'has-stripe2' not in pg.get_attribute('#resBadge','class'))
        else:
            check('[en] tag tradotto', tag=='DOUBLE WHITE STRIPE', tag)
        pg.select_option('#rangeSelect','25-36'); pg.wait_for_timeout(300)
        check(f'[{lang}] elenco 25–36: 12 fibre doppia riga', pg.locator('#colorList .color-item').count()==12 and pg.locator('#colorList .has-stripe2').count()==12)
        pg.select_option('#rangeSelect','all'); pg.wait_for_timeout(300)
        check(f'[{lang}] «tutte» con tubetto 36 = 36 fibre', pg.locator('#colorList .color-item').count()==36)
        pg.screenshot(path=f'/tmp/calc36_{lang}.png', full_page=False)
        pg.select_option('#rangeSelect','all36'); pg.select_option('#tubeSizeSelect','24'); pg.wait_for_timeout(300)
        check(f'[{lang}] torno a 24: elenco 1–24', pg.input_value('#rangeSelect')=='all' and pg.locator('#colorList .color-item').count()==24)
        check(f'[{lang}] nessun errore', not errs, errs); c.close()
    b.close()
print('FALLITI:', fails or 'nessuno')
