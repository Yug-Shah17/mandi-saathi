import os
import tempfile
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import httpx
from backend import prices, storage
from backend.models import market_today


def row(district='Nashik', market='Lasalgaon'):
    return {'state':'Maharashtra','district':district,'commodity':'Onion','market':market,
            'variety':'Red','grade':'FAQ','arrival_date':market_today().isoformat(),
            'min_price':'100','modal_price':'200','max_price':'300'}


class LookupIntegrityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'DATA_GOV_IN_KEY':'test-key','DATABASE_URL':'',
                              'MANDI_DB_PATH':self.temp.name+'/data.sqlite3'})
        self.env.start()
        prices._states_cache.clear()
        prices._states_complete_cache.clear()
        prices._commodities_cache.clear()
        prices._commodities_cache.update({'time':0.0,'items':[]})

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def test_statewide_snapshot_is_isolated_and_survives_failure(self):
        now=datetime.now(timezone.utc).isoformat()
        storage.save([row()],now)
        with patch.object(prices,'fetch_records',return_value=[row('Pune','Pune'),row()]):
            result=prices.get_prices('Maharashtra','All','Onion')
        self.assertEqual(result['data_status'],'live')
        self.assertEqual({r['district'] for r in result['records']},{'Pune','Nashik'})
        storage.save([row('Nagpur','Nagpur')],now)
        with patch.object(prices,'fetch_records',side_effect=RuntimeError('down')):
            result=prices.get_prices('Maharashtra','All','Onion',force=True)
        self.assertEqual(result['data_status'],'cached')
        self.assertEqual({r['district'] for r in result['records']},{'Pune','Nashik'})

    def test_statewide_missing_total_is_not_cached_as_complete(self):
        response = httpx.Response(200, json={'records': [row()]}, request=httpx.Request('GET', 'https://example.invalid'))
        with patch.object(prices.httpx, 'Client') as client:
            client.return_value.__enter__.return_value.get.return_value = response
            result = prices.get_prices('Maharashtra', 'All', 'Onion')
        self.assertNotEqual(result['data_status'], 'live')
        self.assertEqual(storage.latest_state_snapshot('Maharashtra', 'Onion'), ([], None))

    def test_lookup_pagination_and_partial_visibility(self):
        responses=[{'total':3,'records':[{'state':'A'},{'state':'B'}]},
                   {'total':3,'records':[{'state':'C'}]}]
        with patch.object(prices.httpx,'Client') as client:
            get=client.return_value.__enter__.return_value.get
            get.side_effect=[httpx.Response(200,json=x,request=httpx.Request('GET','https://example.invalid')) for x in responses]
            with patch.object(prices,'LOOKUP_PAGE_SIZE',2):
                result=prices.lookup_states('Onion')
        self.assertEqual(result['states'],['A','B','C'])
        self.assertEqual(result['data_status'],'complete')
        self.assertEqual([c.kwargs['params']['offset'] for c in get.call_args_list],[0,2])
        prices._states_cache.clear()
        prices._states_complete_cache.clear()
        with patch.object(prices.httpx,'Client') as client:
            get=client.return_value.__enter__.return_value.get
            get.return_value=httpx.Response(200,json=responses[0],request=httpx.Request('GET','https://example.invalid'))
            with patch.object(prices,'LOOKUP_PAGE_SIZE',2):
                result=prices.lookup_states('Onion')
        self.assertEqual(result['data_status'],'partial')
        self.assertEqual(result['states'],['A','B'])

    def test_lookup_unavailable_is_not_complete_or_silent(self):
        with patch.object(prices.httpx,'Client',side_effect=httpx.ConnectError('offline')):
            result=prices.lookup_commodities()
        self.assertEqual(result['data_status'],'unavailable')
        self.assertTrue(result['commodities'])
        self.assertTrue(result['reason'])

    def test_partial_lookup_reuses_previous_complete_list_with_cooldown(self):
        prices._states_complete_cache['onion'] = ['Maharashtra', 'Gujarat']
        with patch.object(prices, '_lookup_rows', return_value=([], 'unavailable', 'upstream_unavailable')) as lookup:
            first = prices.lookup_states('Onion')
            second = prices.lookup_states('Onion')
        self.assertEqual(first['data_status'], 'partial')
        self.assertEqual(first['reason'], 'using_previous_list')
        self.assertEqual(first['states'], ['Maharashtra', 'Gujarat'])
        self.assertEqual(second, first)
        self.assertEqual(lookup.call_count, 1)

    def test_overlapping_pages_are_not_claimed_complete(self):
        pages = [{'total': 4, 'records': [{'state': 'A'}, {'state': 'B'}]},
                 {'total': 4, 'records': [{'state': 'B'}, {'state': 'C'}]}]
        with patch.object(prices.httpx, 'Client') as client:
            get = client.return_value.__enter__.return_value.get
            get.side_effect = [httpx.Response(200, json=x, request=httpx.Request('GET','https://example.invalid')) for x in pages]
            with patch.object(prices, 'LOOKUP_PAGE_SIZE', 2):
                result = prices.lookup_states('Onion')
        self.assertEqual(result['data_status'], 'partial')
        self.assertEqual(result['reason'], 'overlapping_pages')

    def test_complete_empty_lists_do_not_add_demo_entries(self):
        with patch.object(prices, '_lookup_rows', return_value=([], 'complete', None)):
            self.assertEqual(prices.lookup_states('Onion')['states'], [])
            self.assertEqual(prices.lookup_commodities()['commodities'], [])

    def test_changing_total_and_short_page_are_partial(self):
        first={'total':4, 'records':[{'state':'A'},{'state':'B'}]}
        for second in ({'total':3,'records':[{'state':'C'}]}, {'total':4,'records':[]}):
            prices._states_cache.clear()
            with patch.object(prices.httpx, 'Client') as client:
                get=client.return_value.__enter__.return_value.get
                get.side_effect=[httpx.Response(200,json=x,request=httpx.Request('GET','https://example.invalid')) for x in (first,second)]
                with patch.object(prices, 'LOOKUP_PAGE_SIZE',2):
                    result=prices.lookup_states('Onion')
            self.assertEqual(result['data_status'],'partial')
            self.assertEqual(result['states'],['A','B'])

if __name__ == '__main__': unittest.main()
