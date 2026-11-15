"""Uses only explicitly provided TEST_DATABASE_URL; never uses a production DSN."""
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import uuid4

from backend import storage
from backend.models import market_today


@unittest.skipUnless(os.environ.get('TEST_DATABASE_URL'), 'No dedicated PostgreSQL test database configured')
class PostgresTests(unittest.TestCase):
    def test_roundtrip_and_database_price_constraints(self):
        market = '__mandi_test_' + uuid4().hex
        record = dict(state='Maharashtra', district='Nashik', commodity='Onion', market=market,
                      variety='Red', grade='FAQ', arrival_date=market_today().isoformat(),
                      min_price='2000', modal_price='2400', max_price='2800')
        with patch.dict(os.environ, {'DATABASE_URL': os.environ['TEST_DATABASE_URL']}):
            try:
                storage.save([record], datetime.now(timezone.utc).isoformat())
                records, fetched_at = storage.latest('Maharashtra', 'Nashik', 'Onion')
                self.assertIn(record, records)
                self.assertIsNotNone(fetched_at)
                import psycopg
                with self.assertRaises(psycopg.errors.CheckViolation):
                    storage.save([dict(record, modal_price='9999')], datetime.now(timezone.utc).isoformat())
            finally:
                with storage.connection() as (db, marker):
                    db.execute(f'DELETE FROM observations WHERE market={marker}', (market,))


if __name__ == '__main__':
    unittest.main()
