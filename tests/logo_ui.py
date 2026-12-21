from playwright.sync_api import sync_playwright
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {x}'),flush=True); fails+=(not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
    c=b.new_context(service_workers='block', viewport={'width':390,'height':844})
    c.add_init_script("localStorage.setItem('fiber_tools_lang_asked','1');localStorage.setItem('fiber_tools_news_seen','2026-12-21a');localStorage.setItem('fiber_tools_onboarded','1');")
    pg=c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500)
    for scr in ['calculatorScreen','academyScreen','ontScreen']:
        pg.click(f'[data-open="{scr}"]'); pg.wait_for_timeout(300)
        check(f'{scr} aperta', pg.locator(f'#{scr}.active').count()==1)
        pg.click('header .brand-logo'); pg.wait_for_timeout(300)
        check(f'logo → home da {scr}', pg.locator('#homeScreen.active').count()==1 and pg.inner_text('#headerTitle')=='Fiber Tools')
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(300); pg.click('[data-acsim]'); pg.wait_for_timeout(500)
    pg.click('#headerTitle'); pg.wait_for_timeout(300)
    check('anche il nome «Fiber Tools» → home (dal simulatore)', pg.locator('#homeScreen.active').count()==1)
    pg.click('[data-open="calculatorScreen"]'); pg.wait_for_timeout(300); pg.focus('header .brand'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    check('da tastiera (Invio) → home', pg.locator('#homeScreen.active').count()==1)
    pg.click('[data-open="academyScreen"]'); pg.wait_for_timeout(300); pg.click('[data-acsim]'); pg.wait_for_timeout(400); pg.go_back(); pg.wait_for_timeout(400)
    check('«indietro» del telefono dal simulatore → Formazione', pg.locator('#academyScreen.active').count()==1)
    pg.go_back(); pg.wait_for_timeout(400)
    check('«indietro» ancora → home', pg.locator('#homeScreen.active').count()==1)
    check('nessun errore', not errs, errs); c.close(); b.close()
print('FALLITI:', fails or 'nessuno')
