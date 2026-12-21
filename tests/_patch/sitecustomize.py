# Caricato automaticamente da tests/run_all.sh: nelle prove la finestra «Novità» risulta sempre già vista,
# qualunque sia l'ultima versione delle novità, così cambiare NEWS_ID nell'app non rompe le prove.
import os, re
try:
    here = os.path.dirname(os.path.abspath(__file__))
    NEWS = re.search(r"NEWS_ID = '([^']+)'", open(os.path.join(here, '..', '..', 'index.html'), encoding='utf-8').read()).group(1)
    from playwright.sync_api._generated import BrowserContext, Page
    for cls in (BrowserContext, Page):
        orig = cls.add_init_script
        def patched(self, script=None, path=None, _orig=orig):
            if isinstance(script, str):
                script = re.sub(r"fiber_tools_news_seen','[^']*'", "fiber_tools_news_seen','" + NEWS + "'", script)
                if 'fiber_tools_lang_asked' not in script:
                    script = "try{localStorage.setItem('fiber_tools_lang_asked','1')}catch(e){};" + script
            return _orig(self, script=script, path=path)
        cls.add_init_script = patched
except Exception as e:
    print('sitecustomize: patch non applicata:', e)
