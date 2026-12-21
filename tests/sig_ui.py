from playwright.sync_api import sync_playwright
fails=0
def check(n,c,x=''):
    global fails; print(('PASS ' if c else 'FAIL ')+n+('' if c else f' -> {x}'),flush=True); fails+=(not c)
with sync_playwright() as p:
    sig={}
    for name in ['iPhone 14','Pixel 7','Galaxy S9+']:
        d=p.devices[name]
        for eng,launcher in [('chromium',p.chromium),('webkit',p.webkit)] if name=='iPhone 14' else [('chromium',p.chromium),('firefox',p.firefox)]:
            try:
                b=launcher.launch() if eng!='chromium' else launcher.launch(executable_path=__import__('os').environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
            except Exception as e:
                print('skip',eng,str(e)[:80]); continue
            kw=dict(d); 
            if eng=='firefox': kw.pop('is_mobile',None); kw.pop('has_touch',None)
            c=b.new_context(**kw, service_workers='block')
            pg=c.new_page(); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500)
            s=pg.evaluate("deviceSig()"); did=pg.evaluate("deviceId()")
            sig.setdefault(name,[]).append((eng,s,did)); b.close()
    print(sig)
    for name,v in sig.items():
        check(f'{name}: stessa impronta in browser/contesti diversi', len(set(x[1] for x in v))==1, v)
        check(f'{name}: codici dispositivo diversi (memorie separate)', len(set(x[2] for x in v))==len(v), v)
    a=[v[0][1] for v in sig.values()]
    check('telefoni diversi: impronte diverse', len(set(a))==len(a), a)
print('FALLITI:', fails or 'nessuno')
