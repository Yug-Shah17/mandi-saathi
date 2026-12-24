import importlib
import json
import os
import re
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from backend import prices, storage
from backend.models import market_today

api = importlib.import_module('backend.app')


def observation(**changes):
    return dict(state='Maharashtra', district='Nashik', market='Lasalgaon', commodity='Onion',
                variety='Red', grade='FAQ', arrival_date=market_today().isoformat(),
                min_price='2000', modal_price='2400', max_price='2800', **changes)


class BackendTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'DATA_GOV_IN_KEY': 'test-only', 'DATABASE_URL': '',
            'MANDI_DB_PATH': self.temp.name + '/prices.sqlite3', 'MANDI_RATE_LIMIT': '120'})
        self.env.start()
        api._requests.clear()
        self.client = TestClient(api.app)

    def tearDown(self):
        self.client.close()
        self.env.stop()
        self.temp.cleanup()

    def fetch(self, rows, crop='Onion'):
        with patch.object(prices, 'fetch_records', return_value=rows):
            response = self.client.get('/api/mandi-prices', params={'commodity': crop})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_valid_observations_roundtrip_and_outage_uses_real_cache(self):
        body = self.fetch([observation()])
        self.assertTrue(body['is_live'])
        self.assertEqual(body['records'][0]['arrival_date'], market_today().isoformat())
        with patch.object(prices, 'fetch_records', side_effect=RuntimeError('secret-url')):
            cached = prices.get_prices(force=True)
        self.assertEqual(cached['data_status'], 'cached')
        self.assertFalse(cached['is_live'])
        self.assertNotIn('secret-url', json.dumps(cached))
        self.assertEqual(cached['records'], body['records'])

    def test_empty_response_is_crop_correct_demo(self):
        body = self.fetch([], 'Pomegranate')
        self.assertEqual(body['data_status'], 'demo')
        self.assertFalse(body['is_live'])
        self.assertTrue(all(r['commodity'] == 'Pomegranate' and r['arrival_date'] is None for r in body['records']))
        self.assertEqual(storage.latest('Maharashtra', 'Nashik', 'Pomegranate'), ([], None))

    def test_invalid_rows_are_rejected(self):
        base = observation()
        bad = [dict(base, modal_price='9999'), dict(base, modal_price='NaN'), dict(base, min_price=None),
               dict(base, arrival_date='Today'), dict(base, commodity='Pomegranate'),
               dict(base, arrival_date=(market_today() + timedelta(days=1)).isoformat())]
        body = self.fetch(bad + [base])
        self.assertEqual(body['rejected_records'], len(bad))
        self.assertEqual(body['count'], 1)

    def test_soybean_provider_mapping_normalizes(self):
        raw_soyabean = [dict(observation(), commodity='Soyabean', market='Lasalgaon(Vinchur)')]
        body = self.fetch(raw_soyabean, 'Soybean')
        self.assertTrue(body['is_live'])
        self.assertEqual(body['records'][0]['commodity'], 'Soybean')
        self.assertEqual(body['commodity'], 'Soybean')

    def test_old_observations_are_never_live(self):
        body = self.fetch([dict(observation(), arrival_date=(market_today() - timedelta(days=7)).isoformat())])
        self.assertEqual(body['data_status'], 'stale')
        self.assertFalse(body['is_live'])
        self.assertEqual(self.client.get('/api/readiness').status_code, 503)

    def test_newest_per_market_and_variety_is_retained(self):
        older = dict(observation(), arrival_date=(market_today() - timedelta(days=1)).isoformat())
        body = self.fetch([older, observation(), dict(observation(), variety='White')])
        self.assertEqual(body['count'], 2)
        self.assertTrue(all(r['arrival_date'] == market_today().isoformat() for r in body['records']))

    def test_unknown_crop_does_not_get_onion_samples(self):
        body = self.fetch([], 'Wheat')
        self.assertEqual(body['data_status'], 'unavailable')
        self.assertEqual(body['records'], [])

    def test_queries_and_tts_are_bounded(self):
        self.assertEqual(self.client.get('/api/mandi-prices?commodity=%3Cscript%3E').status_code, 422)
        self.assertEqual(self.client.get('/api/mandi-prices?commodity=%20%20').status_code, 422)
        self.assertEqual(self.client.get('/api/tts', params={'text': 'x' * 301}).status_code, 422)
        self.assertEqual(self.client.get('/api/tts', params={'text': 'hello', 'lang': 'xx'}).status_code, 422)
        self.assertEqual(self.client.get('/api/tts', params={'text': '   '}).status_code, 400)

    def test_tts_audio_and_safe_failure(self):
        response = httpx.Response(200, content=b'fake-test-audio', headers={'content-type': 'audio/mpeg'},
                                  request=httpx.Request('GET', 'https://example.invalid'))
        with patch('backend.app.httpx.Client') as client:
            client.return_value.__enter__.return_value.get.return_value = response
            for language in ('en', 'mr', 'hi'):
                result = self.client.get('/api/tts', params={'text': 'test', 'lang': language})
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.content, b'fake-test-audio')
            client.return_value.__enter__.return_value.get.side_effect = RuntimeError('credential-must-not-leak')
            result = self.client.get('/api/tts?text=hello')
        self.assertEqual(result.status_code, 502)
        self.assertNotIn('credential-must-not-leak', result.text)

    def test_rate_limit_and_static_frontend(self):
        with patch.dict(os.environ, {'MANDI_RATE_LIMIT': '1'}):
            self.assertEqual(self.client.get('/api/status').status_code, 200)
            response = self.client.get('/api/status')
            self.assertEqual(response.status_code, 429)
            self.assertEqual(response.headers['retry-after'], '60')
        page = self.client.get('/')
        self.assertEqual(page.status_code, 200)
        assets = re.findall(r'(?:src|href)="(/assets/[^\"]+\.(?:js|css))"', page.text)
        self.assertTrue(any(asset.endswith('.js') for asset in assets))
        self.assertTrue(any(asset.endswith('.css') for asset in assets))
        for asset in assets:
            self.assertEqual(self.client.get(asset).status_code, 200, asset)
        self.assertEqual(self.client.get('/sample-prices.json').status_code, 200)

    def test_deployment_adapters_use_same_application(self):
        import runpy
        for path in ('server.py', 'api/index.py', 'api/mandi-prices.py', 'api/tts.py'):
            self.assertIs(runpy.run_path(path)['app'], api.app)

    def test_refresh_requires_secret_and_reports_persistence_failure(self):
        self.assertEqual(self.client.get('/api/refresh').status_code, 401)
        with patch.dict(os.environ, {'CRON_SECRET': 'test-secret'}):
            self.assertEqual(self.client.get('/api/refresh', headers={'Authorization': 'Bearer wrong'}).status_code, 401)
            with patch('backend.app.get_prices', return_value={'data_status': 'live', 'persisted': False}):
                result = self.client.get('/api/refresh', headers={'Authorization': 'Bearer test-secret'})
        self.assertEqual(result.status_code, 503)

    def test_client_error_reports_cannot_include_user_text(self):
        result = self.client.post('/api/client-error', json={'kind': 'script_error', 'script': 'app.js', 'line': 42, 'column': 8})
        self.assertEqual(result.status_code, 202)
        result = self.client.post('/api/client-error', json={'kind': 'script_error', 'script': 'app.js', 'message': 'private input'})
        self.assertEqual(result.status_code, 422)

    def _mock_httpx_get(self, json_body):
        response = httpx.Response(200, json=json_body,
                                  request=httpx.Request('GET', 'https://example.invalid'))
        client_patch = patch('backend.prices.httpx.Client')
        mock_client = client_patch.start()
        self.addCleanup(client_patch.stop)
        mock_client.return_value.__enter__.return_value.get.return_value = response

    def test_fetch_records_accepts_valid_payloads_and_totals(self):
        row = observation()
        for body, expected in (
            ({'records': [row]}, [row]),
            ({'records': [row], 'total': 1}, [row]),
            ({'records': [row], 'total': '1'}, [row]),
            ({'records': [row], 'total': '0' * 5000 + '1'}, [row]),
            ({'records': []}, []),
            ({'records': [], 'total': 0}, []),
            ({'records': [], 'total': '0'}, []),
        ):
            with self.subTest(body=body):
                self._mock_httpx_get(body)
                self.assertEqual(prices.fetch_records('Maharashtra', 'Nashik', 'Onion'), expected)

    def test_fetch_records_rejects_malformed_bodies_and_invalid_totals(self):
        row = observation()
        invalid_bodies = [
            [],
            'not-a-dict',
            {},
            {'records': 'not-a-list'},
            {'records': [row], 'total': None},
            {'records': [row], 'total': True},
            {'records': [], 'total': False},
            {'records': [row], 'total': 1.0},
            {'records': [row], 'total': -1},
            {'records': [], 'total': -1},
            {'records': [row], 'total': ''},
            {'records': [row], 'total': 'abc'},
            {'records': [row], 'total': ' 1'},
            {'records': [row], 'total': '1.0'},
            {'records': [row], 'total': '\u0967'},
            {'records': [row, row], 'total': 1},
        ]
        for body in invalid_bodies:
            with self.subTest(body=body):
                self._mock_httpx_get(body)
                with self.assertRaisesRegex(ValueError, '^invalid_upstream_payload$'):
                    prices.fetch_records('Maharashtra', 'Nashik', 'Onion')

    def test_fetch_records_rejects_overcount_as_incomplete(self):
        row = observation()
        for body in (
            {'records': [row], 'total': 2},
            {'records': [row], 'total': '2'},
            {'records': [row], 'total': '9' * 5000},
            {'records': [], 'total': 1},
        ):
            with self.subTest(body=body):
                self._mock_httpx_get(body)
                with self.assertRaisesRegex(ValueError, '^incomplete_upstream_result$'):
                    prices.fetch_records('Maharashtra', 'Nashik', 'Onion')

    def test_incomplete_upstream_result_never_saved_or_shown_live(self):
        self._mock_httpx_get({'records': [observation()], 'total': 2})
        result = prices.get_prices('Maharashtra', 'Nashik', 'Onion', force=True)
        self.assertFalse(result['is_live'])
        self.assertEqual(result['reason'], 'upstream_unavailable')
        self.assertEqual(storage.latest('Maharashtra', 'Nashik', 'Onion'), ([], None))


if __name__ == '__main__':
    unittest.main()
