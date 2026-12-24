"""Targeted unit tests for whole-state snapshot isolation in backend.storage."""
import os
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest import mock

from backend import storage


def _record(district, market, modal=1500, arrival_date='2026-12-23'):
    return {
        'state': 'Maharashtra',
        'district': district,
        'commodity': 'Onion',
        'market': market,
        'variety': 'Red',
        'grade': 'FAQ',
        'arrival_date': arrival_date,
        'min_price': 1000,
        'modal_price': modal,
        'max_price': 2000,
    }


class TestStateSnapshots(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._db_path = str(Path(self._tmpdir.name) / 'test.sqlite3')
        self._env = mock.patch.dict(
            os.environ,
            {'MANDI_DB_PATH': self._db_path, 'DATABASE_URL': ''},
            clear=False,
        )
        self._env.start()

    def tearDown(self):
        self._env.stop()
        self._tmpdir.cleanup()

    def test_no_snapshot_returns_empty_and_none(self):
        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, [])
        self.assertIsNone(fetched_at)

    def test_empty_snapshot_preserved_explicitly(self):
        storage.save_state_snapshot('Maharashtra', 'Onion', [], '2026-12-23T01:00:00Z')
        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, [])
        self.assertEqual(fetched_at, '2026-12-23T01:00:00Z')

    def test_case_insensitive_and_trimmed_key(self):
        initial = [_record('Nashik', 'Lasalgaon')]
        storage.save_state_snapshot('  Maharashtra ', 'ONION', initial, '2026-12-23T01:00:00Z')

        records, fetched_at = storage.latest_state_snapshot('maharashtra', ' onion ')
        self.assertEqual(records, initial)
        self.assertEqual(fetched_at, '2026-12-23T01:00:00Z')

        replacement = [_record('Pune', 'Gultekdi')]
        storage.save_state_snapshot('MAHARASHTRA', 'onion', replacement, '2026-12-23T02:00:00Z')
        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, replacement)
        self.assertEqual(fetched_at, '2026-12-23T02:00:00Z')

    def test_replacement_preserves_exact_membership(self):
        first = [_record('Nashik', 'Lasalgaon'), _record('Pune', 'Gultekdi')]
        storage.save_state_snapshot('Maharashtra', 'Onion', first, '2026-12-23T01:00:00Z')

        second = [_record('Pune', 'Gultekdi', modal=1600)]
        storage.save_state_snapshot('Maharashtra', 'Onion', second, '2026-12-23T02:00:00Z')

        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, second)
        self.assertEqual(fetched_at, '2026-12-23T02:00:00Z')

    def test_district_save_does_not_modify_snapshot(self):
        snapshot = [_record('Nashik', 'Lasalgaon')]
        storage.save_state_snapshot('Maharashtra', 'Onion', snapshot, '2026-12-23T01:00:00Z')

        storage.save([_record('Pune', 'Gultekdi', modal=1700)], '2026-12-23T03:00:00Z')

        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, snapshot)
        self.assertEqual(fetched_at, '2026-12-23T01:00:00Z')

        district_records, district_ts = storage.latest('Maharashtra', 'Pune', 'Onion')
        self.assertEqual(len(district_records), 1)
        self.assertEqual(district_records[0]['market'], 'Gultekdi')
        self.assertEqual(district_ts, '2026-12-23T03:00:00Z')

    def test_failed_write_preserves_previous_snapshot(self):
        original = [_record('Nashik', 'Lasalgaon')]
        storage.save_state_snapshot('Maharashtra', 'Onion', original, '2026-12-23T01:00:00Z')

        with self.assertRaises(TypeError):
            storage.save_state_snapshot('Maharashtra', 'Onion', [{'bad': object()}], '2026-12-23T02:00:00Z')

        records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')
        self.assertEqual(records, original)
        self.assertEqual(fetched_at, '2026-12-23T01:00:00Z')

    def test_postgres_placeholder_convention(self):
        executed = []

        class FakeCursor:
            def fetchone(self):
                return ('[]', '2026-12-23T04:00:00Z')

        class FakeDB:
            def execute(self, sql, params=()):
                executed.append((sql, params))
                return FakeCursor()

        @contextmanager
        def fake_connection():
            yield FakeDB(), '%s'

        with mock.patch.object(storage, 'connection', fake_connection):
            storage.save_state_snapshot('Maharashtra', 'Onion', [], '2026-12-23T04:00:00Z')
            records, fetched_at = storage.latest_state_snapshot('Maharashtra', 'Onion')

        self.assertEqual(records, [])
        self.assertEqual(fetched_at, '2026-12-23T04:00:00Z')
        self.assertIn('%s,%s,%s,%s', executed[0][0])
        self.assertNotIn('?', executed[0][0])
        self.assertIn('state_key=%s AND commodity_key=%s', executed[1][0])
        self.assertNotIn('?', executed[1][0])


if __name__ == '__main__':
    unittest.main()
