import importlib
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend import prices

api = importlib.import_module('backend.app')

class DataIntegrityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'DATA_GOV_IN_KEY':'', 'DATABASE_URL':'', 'MANDI_DB_PATH':self.temp.name+'/prices.sqlite3'})
        self.env.start()
        api._requests.clear()

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def test_empty_government_response_is_never_live(self):
        with patch.dict(os.environ, {'DATA_GOV_IN_KEY':'test-only'}), patch.object(prices,'fetch_records',return_value=[]):
            body = TestClient(api.app).get('/api/mandi-prices?commodity=Pomegranate').json()
        self.assertFalse(body['is_live'])
        self.assertTrue(body['records'])
        self.assertTrue(all(r['commodity']=='Pomegranate' for r in body['records']))

    def test_deployment_demo_is_not_dated_today(self):
        for crop in prices.DEMO:
            body = TestClient(api.app).get('/api/mandi-prices',params={'commodity':crop}).json()
            self.assertEqual(body['data_status'],'demo')
            self.assertFalse(body['is_live'])
            self.assertTrue(all(r['arrival_date'] is None for r in body['records']))

if __name__ == '__main__':
    unittest.main()
