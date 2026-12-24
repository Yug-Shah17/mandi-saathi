"""Local SQLite persistence; DATABASE_URL enables shared PostgreSQL storage."""
import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def connection():
    url = os.environ.get('DATABASE_URL', '').strip()
    if url:
        if not url.startswith(('postgresql://', 'postgres://')):
            raise ValueError('DATABASE_URL must be a PostgreSQL URL')
        import psycopg
        db = psycopg.connect(url, connect_timeout=5)
    else:
        default = '/tmp/mandi-saathi.sqlite3' if os.environ.get('VERCEL') else str(Path(__file__).resolve().parents[1] / 'data/mandi-saathi.sqlite3')
        path = Path(os.environ.get('MANDI_DB_PATH', default))
        path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(path, timeout=5)
    try:
        db.execute('''CREATE TABLE IF NOT EXISTS observations (
            state TEXT NOT NULL, district TEXT NOT NULL, commodity TEXT NOT NULL,
            market TEXT NOT NULL, variety TEXT NOT NULL, grade TEXT NOT NULL,
            arrival_date TEXT NOT NULL, fetched_at TEXT NOT NULL,
            min_price NUMERIC NOT NULL CHECK(min_price >= 0),
            modal_price NUMERIC NOT NULL CHECK(modal_price > 0),
            max_price NUMERIC NOT NULL CHECK(max_price >= modal_price),
            payload TEXT NOT NULL, CHECK(min_price <= modal_price),
            PRIMARY KEY(state,district,commodity,market,variety,grade,arrival_date))''')
        db.execute('''CREATE TABLE IF NOT EXISTS state_snapshots (
            state_key TEXT NOT NULL, commodity_key TEXT NOT NULL,
            fetched_at TEXT NOT NULL, payload TEXT NOT NULL,
            PRIMARY KEY(state_key, commodity_key))''')
        yield db, '%s' if url else '?'
        db.commit()
    finally:
        db.close()


def save(records, fetched_at):
    with connection() as (db, mark):
        sql = f'''INSERT INTO observations VALUES ({','.join([mark] * 12)})
            ON CONFLICT(state,district,commodity,market,variety,grade,arrival_date)
            DO UPDATE SET fetched_at=excluded.fetched_at, min_price=excluded.min_price,
              modal_price=excluded.modal_price, max_price=excluded.max_price, payload=excluded.payload'''
        for r in records:
            db.execute(sql, (r['state'], r['district'], r['commodity'], r['market'], r['variety'],
                            r['grade'], r['arrival_date'], fetched_at, str(r['min_price']),
                            str(r['modal_price']), str(r['max_price']), json.dumps(r)))


def latest(state, district, commodity):
    all_districts = not district or district.strip().casefold() in ('all', 'all districts')
    with connection() as (db, mark):
        if all_districts:
            rows = db.execute(f'''SELECT payload,fetched_at FROM observations
                WHERE lower(state)=lower({mark})
                  AND lower(commodity)=lower({mark}) ORDER BY arrival_date DESC, fetched_at DESC''',
                              (state, commodity)).fetchall()
        else:
            rows = db.execute(f'''SELECT payload,fetched_at FROM observations
                WHERE lower(state)=lower({mark}) AND lower(district)=lower({mark})
                  AND lower(commodity)=lower({mark}) ORDER BY arrival_date DESC, fetched_at DESC''',
                              (state, district, commodity)).fetchall()
    records, seen, timestamps = [], set(), []
    for payload, fetched_at in rows:
        record = json.loads(payload)
        key = (record.get('district', '').casefold(), record['market'].casefold(), record['variety'].casefold(), record['grade'].casefold())
        if key not in seen:
            records.append(record)
            timestamps.append(fetched_at)
            seen.add(key)
    return records, min(timestamps) if timestamps else None


def _snapshot_key(state, commodity):
    return (state or '').strip().casefold(), (commodity or '').strip().casefold()


def save_state_snapshot(state, commodity, records, fetched_at):
    state_key, commodity_key = _snapshot_key(state, commodity)
    payload = json.dumps(list(records))
    with connection() as (db, mark):
        sql = f'''INSERT INTO state_snapshots (state_key, commodity_key, fetched_at, payload)
            VALUES ({','.join([mark] * 4)})
            ON CONFLICT(state_key, commodity_key)
            DO UPDATE SET fetched_at=excluded.fetched_at, payload=excluded.payload'''
        db.execute(sql, (state_key, commodity_key, fetched_at, payload))


def latest_state_snapshot(state, commodity):
    state_key, commodity_key = _snapshot_key(state, commodity)
    with connection() as (db, mark):
        row = db.execute(
            f'''SELECT payload, fetched_at FROM state_snapshots
                WHERE state_key={mark} AND commodity_key={mark}''',
            (state_key, commodity_key),
        ).fetchone()
    if not row:
        return [], None
    payload, fetched_at = row
    return json.loads(payload), fetched_at
