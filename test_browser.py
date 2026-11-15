"""Real Chromium regression checks. All external APIs are replaced by bounded fixtures."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
DEMO = json.loads((ROOT / 'dist/demo-prices.json').read_text(encoding='utf-8'))


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        cls.url = f'http://127.0.0.1:{port}'
        env = dict(os.environ, DATA_GOV_IN_KEY='', DATABASE_URL='', SENTRY_DSN='', CRON_SECRET='',
                   MANDI_RATE_LIMIT='2000', MANDI_DB_PATH=cls.temp.name + '/prices.sqlite3')
        cls.server = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'server:app', '--host', '127.0.0.1',
                                       '--port', str(port), '--no-access-log'], cwd=ROOT, env=env,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                      creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        for _ in range(60):
            try:
                with urlopen(cls.url + '/api/status', timeout=1):
                    break
            except OSError:
                if cls.server.poll() is not None:
                    raise RuntimeError('Test server stopped before startup')
                time.sleep(.1)
        else:
            cls.server.terminate()
            raise RuntimeError('Test server unavailable')
        cls.playwright = sync_playwright().start()
        channel = os.environ.get('PLAYWRIGHT_CHANNEL')
        cls.browser = cls.playwright.chromium.launch(headless=True, **({'channel': channel} if channel else {}))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.terminate()
        cls.server.wait(timeout=10)
        cls.temp.cleanup()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width': 1280, 'height': 900}, reduced_motion='reduce',
            service_workers='allow' if 'offline_reload' in self._testMethodName else 'block')
        self.context.set_default_timeout(10000)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(error.stack))
        self.context.route('https://**', lambda route: route.abort())
        self.page.add_init_script('''
          window.SpeechSynthesisUtterance = class { constructor(text){this.text=text;} };
          window.__opened = []; window.open = url => { window.__opened.push(url); return null; };
          Object.defineProperty(navigator, 'clipboard', {value:{writeText: async text => {window.__copied = text;}}});
          Object.defineProperty(window, 'speechSynthesis', {value:{
            cancel(){}, addEventListener(){}, getVoices(){return ['en-IN','mr-IN','hi-IN'].map(lang=>({name:lang,lang}));},
            speak(u){window.__spoken={text:u.text,lang:u.lang};if(u.onend)u.onend();}
          }});
        ''')

    def tearDown(self):
        errors = list(self.errors)
        self.context.close()
        self.assertEqual(errors, [], 'No uncaught browser errors')

    def open_demo(self):
        self.page.goto(self.url)
        expect(self.page.locator('#live-data-status')).to_contain_text('DEMO')

    def calculate(self):
        self.page.locator('#quantity').fill('20')
        self.page.locator('#transportA').fill('1000')
        self.page.locator('#transportB').fill('1500')
        self.page.locator('#comparison button[type="submit"]').click()
        expect(self.page.locator('#result')).to_be_visible()
        expect(self.page.locator('#verdict-headline')).not_to_be_empty()

    def test_crops_picker_calculation_languages_sharing_and_speech_fallback(self):
        self.open_demo()
        for crop, records in DEMO.items():
            self.page.locator(f'.crop-pill[data-crop="{crop}"]').click()
            expect(self.page.locator('#crop')).to_have_value(crop)
            expect(self.page.locator('#live-market-select-a option')).to_have_count(len(records))
            expect(self.page.locator('#priceA')).to_have_value(str(records[0]['modal_price']))
            self.page.locator('#live-market-select-a').select_option('2')
            expect(self.page.locator('#priceA')).to_have_value(str(records[2]['modal_price']))
            expect(self.page.locator('.ticker-item')).to_have_count(len(records) * 2)
        self.calculate()
        output = ROOT / 'test-results'
        output.mkdir(exist_ok=True)
        self.page.locator('#result').screenshot(path=str(output / 'desktop-results.png'))
        expect(self.page.locator('#price-provenance')).to_contain_text('DEMO')
        self.page.locator('#copy-summary-btn').click()
        self.page.wait_for_function('window.__copied')
        self.assertIn('DEMO', self.page.evaluate('window.__copied'))
        self.page.locator('#whatsapp-share-btn').click()
        self.assertIn('https://api.whatsapp.com/send?text=', self.page.evaluate('window.__opened[0]'))
        self.page.route('**/api/tts?**', lambda route: route.fulfill(status=502, body='Unavailable'))
        for language, label in [('mr', 'नमुना'), ('hi', 'नमूना'), ('en', 'DEMO')]:
            self.page.locator(f'.language[data-lang="{language}"]').click()
            expect(self.page.locator('html')).to_have_attribute('lang', language)
            expect(self.page.locator('#live-data-status')).to_contain_text(label)
            self.page.evaluate('window.__spoken = null')
            self.page.locator('#voice-readout-btn').click()
            self.page.wait_for_function('window.__spoken && window.__spoken.text.length > 0')
            self.assertEqual(self.page.evaluate('window.__spoken.lang'), language + '-IN')
        self.page.locator('#priceA').fill('1234')
        self.calculate()
        expect(self.page.locator('#price-provenance')).to_contain_text('Manual / imported')

    def test_real_observations_survive_an_offline_reload(self):
        from backend.models import market_today
        rows = [dict(r, arrival_date=market_today().isoformat(), is_demo=False, min_price=2000,
                     modal_price=2400 + i * 100, max_price=3000, grade='FAQ') for i,r in enumerate(DEMO['Onion'][:2])]
        body = dict(records=rows, data_status='live', is_demo=False, is_live=True, fetched_at='2026-11-10T10:00:00+00:00')
        enabled = [True]
        def prices(route):
            if enabled[0]:
                route.fulfill(json=body)
            else:
                route.abort()
        self.context.route('**/api/mandi-prices?**', prices)
        self.page.goto(self.url)
        expect(self.page.locator('#live-data-status')).to_contain_text('Official observations')
        self.page.wait_for_function('navigator.serviceWorker.controller')
        self.page.evaluate('navigator.serviceWorker.ready')
        enabled[0] = False
        self.context.set_offline(True)
        self.page.reload()
        expect(self.page.locator('#live-data-status')).to_contain_text('Saved official observations')
        expect(self.page.locator('#priceA')).to_have_value('2400')
        self.calculate()
        expect(self.page.locator('#price-provenance')).to_contain_text(market_today().isoformat())

    def test_mobile_keyboard_accessibility_and_csv(self):
        self.context.set_default_timeout(10000)
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.open_demo()
        self.page.locator('.crop-pill[data-crop="Onion"]').click()
        self.page.locator('.ticker-item').first.focus()
        self.page.keyboard.press('Enter')
        self.page.locator('#csv-file').set_input_files(str(ROOT / 'test-fixture.csv'))
        expect(self.page.locator('#csv-results')).to_be_visible()
        self.page.locator('#csv-rows').select_option('1')
        self.page.locator('#csv-rows-b').select_option('2')
        self.page.locator('#csv-load').click()
        expect(self.page.locator('#crop')).to_have_value('Onion · Unhali · Local')
        self.calculate()
        expect(self.page.locator('#price-provenance')).to_contain_text('Manual / imported')
        output = ROOT / 'test-results'
        output.mkdir(exist_ok=True)
        self.page.screenshot(path=str(output / 'mobile.png'), full_page=True)
        self.page.screenshot(path=str(output / 'mobile-viewport.png'))
        overflow = self.page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
        if overflow:
            print(self.page.evaluate("Array.from(document.querySelectorAll('main *, header')).map(e=>({tag:e.tagName,id:e.id,cls:e.className,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right})).filter(e=>e.right>innerWidth+1||e.left< -1).slice(0,20)"))
        self.assertFalse(overflow, 'Mobile page should not scroll horizontally')
        axe = ROOT / 'node_modules/axe-core/axe.min.js'
        self.assertTrue(axe.exists(), 'Run npm ci --ignore-scripts before browser tests')
        self.page.add_script_tag(path=str(axe))
        violations = self.page.evaluate("async () => (await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,data:n.any.map(c=>c.data)}))}))")
        serious = [v for v in violations if v['impact'] in ('serious','critical')]
        self.assertEqual(serious, [])
        output = ROOT / 'test-results'
        output.mkdir(exist_ok=True)
        self.page.screenshot(path=str(output / 'mobile.png'), full_page=True)


if __name__ == '__main__':
    unittest.main()
