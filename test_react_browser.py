"""Browser checks for the React site served by the real FastAPI application."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime
from urllib.request import urlopen
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent


class ReactBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        cls.url = f'http://127.0.0.1:{port}'
        env = dict(os.environ, DATA_GOV_IN_KEY='', DATABASE_URL='', SENTRY_DSN='',
                   CRON_SECRET='', MANDI_RATE_LIMIT='2000',
                   MANDI_DB_PATH=cls.temp.name + '/prices.sqlite3')
        cls.server = subprocess.Popen(
            [sys.executable, '-m', 'uvicorn', 'server:app', '--host', '127.0.0.1',
             '--port', str(port), '--no-access-log'], cwd=ROOT, env=env,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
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
        cls.browser = cls.playwright.chromium.launch(
            headless=True, **({'channel': channel} if channel else {}))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.terminate()
        cls.server.wait(timeout=10)
        cls.temp.cleanup()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width': 390, 'height': 844},
                                                reduced_motion='reduce')
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.context.route('https://**', lambda route: route.abort())

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected browser errors')

    def choose_region(self):
        for label, value in [('Crop', 'Onion'), ('State', 'Maharashtra'), ('District', 'Nashik')]:
            self.page.get_by_role('combobox', name=label).click()
            self.page.get_by_role('option', name=value, exact=True).click()

    def test_demo_comparison_mobile_languages_and_accessibility(self):
        self.page.goto(self.url, wait_until='networkidle')
        self.choose_region()
        expect(self.page.get_by_text('Sample data', exact=True)).to_be_visible()
        self.assertLessEqual(self.page.evaluate(
            'document.documentElement.scrollWidth - window.innerWidth'), 1)
        self.page.get_by_role('button', name='Distance Trap').click()
        results = self.page.get_by_test_id('results')
        expect(results).to_contain_text('₹19,100.00')
        expect(results).to_contain_text('₹18,800.00')
        expect(self.page.get_by_text('Example figures', exact=True)).to_be_visible()
        self.page.get_by_role('button', name='हिन्दी').click()
        expect(results).to_contain_text('ज्यादा भाव, कम मुनाफा')
        self.page.get_by_role('button', name='English').click()
        self.page.add_script_tag(path=str(ROOT / 'node_modules/axe-core/axe.min.js'))
        violations = self.page.evaluate('''async () => {
            const result = await axe.run(document, {
                runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}
            });
            return result.violations.filter(v => ['serious', 'critical'].includes(v.impact))
                .map(v => ({id: v.id, nodes: v.nodes.map(n => ({target: n.target, summary: n.failureSummary}))}));
        }''')
        self.assertEqual(violations, [], json.dumps(violations))

    def test_live_fixture_and_desktop_layout(self):
        today = datetime.now(ZoneInfo('Asia/Kolkata')).date().isoformat()
        records = [dict(commodity='Onion', state='Maharashtra', district='Nashik',
                        market=market, modal_price=price, arrival_date=today, is_demo=False)
                   for market, price in [('Market A', 2000), ('Market B', 2500)]]
        bundle = dict(records=records, data_status='live', is_demo=False, is_live=True,
                      is_stale=False, state='Maharashtra', district='Nashik', fetched_at=None)
        self.context.route('**/api/mandi-prices?*', lambda route: route.fulfill(json=bundle))
        self.page.set_viewport_size({'width': 1440, 'height': 900})
        self.page.goto(self.url, wait_until='networkidle')
        self.choose_region()
        expect(self.page.get_by_text('Live', exact=True)).to_be_visible()
        self.assertLessEqual(self.page.evaluate(
            'document.documentElement.scrollWidth - window.innerWidth'), 1)
        self.page.get_by_role('button', name='Compare proceeds').click()
        expect(self.page.get_by_test_id('provenance-detail')).to_contain_text('Official observations')
        self.page.get_by_label('Price per quintal (₹)').first.fill('1234')
        expect(self.page.get_by_text('Manually edited', exact=True)).to_be_visible()
        expect(self.page.get_by_test_id('provenance-detail')).to_contain_text('not official')
        self.page.get_by_role('button', name='Compare proceeds').click()
        expect(self.page.get_by_test_id('results')).to_be_visible()

    def test_same_name_markets_keep_their_own_prices(self):
        today = datetime.now(ZoneInfo('Asia/Kolkata')).date().isoformat()
        records = [dict(commodity='Onion', state='Maharashtra', district=district,
                        market='Central', modal_price=price, arrival_date=today, is_demo=False)
                   for district, price in [('Nashik', 2000), ('Pune', 2500)]]
        bundle = dict(records=records, data_status='live', is_demo=False, is_live=True,
                      is_stale=False, state='Maharashtra', district='All', fetched_at=None)
        self.context.route('**/api/mandi-prices?*', lambda route: route.fulfill(json=bundle))
        self.page.goto(self.url, wait_until='networkidle')
        self.choose_region()
        self.page.get_by_role('combobox', name='District').click()
        self.page.get_by_role('option', name='All', exact=True).click()
        expect(self.page.get_by_text('Live', exact=True)).to_be_visible()
        markets = self.page.get_by_role('combobox', name='Market', exact=True)
        expect(markets.nth(0)).to_have_value('Central — Nashik · ' + today + ' · ₹2000')
        expect(markets.nth(1)).to_have_value('Central — Pune · ' + today + ' · ₹2500')
        self.page.get_by_label('Price per quintal (₹)').first.fill('2000')
        self.page.get_by_role('button', name='Compare proceeds').click()
        results = self.page.get_by_test_id('results')
        expect(results).to_contain_text('Central — Nashik')
        expect(results).to_contain_text('Central — Pune')
        expect(results).to_contain_text('₹9,600.00')
        expect(results).to_contain_text('₹9,300.00')
        markets.nth(0).click()
        self.page.get_by_role('option').filter(has_text='Central — Pune').click()
        expect(self.page.get_by_label('Price per quintal (₹)').first).to_have_value('2500')
        expect(self.page.get_by_text('Live', exact=True)).to_be_visible()


if __name__ == '__main__':
    unittest.main()
