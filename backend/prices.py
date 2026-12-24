import json
import logging
import os
import threading
import time
from datetime import date, datetime, timezone
from pathlib import Path

import httpx
from pydantic import ValidationError

from . import storage
from .models import Observation, market_today

log = logging.getLogger('mandi.prices')
RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070'
DEMO = json.loads((Path(__file__).resolve().parents[1] / 'dist/sample-prices.json').read_text(encoding='utf-8'))
# Bound repeated requests within one worker; PostgreSQL shares observations across workers.
_refresh_lock = threading.Lock()
_states_cache = {}
_states_complete_cache = {}
_states_lock = threading.Lock()
_commodities_cache = {'time': 0.0, 'items': []}
_commodities_lock = threading.Lock()

PROVIDER_COMMODITY_MAP = {
    'Soybean': 'Soyabean',
}
REVERSE_COMMODITY_MAP = {
    'Soyabean': 'Soybean',
}


def fetch_records(state, district, commodity):
    key = os.environ.get('DATA_GOV_IN_KEY', '').strip()
    if not key:
        raise RuntimeError('api_key_missing')
    upstream_commodity = PROVIDER_COMMODITY_MAP.get(commodity, commodity)
    params = {'api-key': key, 'format': 'json', 'limit': 1000,
              'filters[state.keyword]': state,
              'filters[commodity]': upstream_commodity}
    if district and district.strip().casefold() not in ('all', 'all districts'):
        params['filters[district]'] = district
    with httpx.Client(timeout=httpx.Timeout(12, connect=5), headers={'User-Agent': 'MandiSaathi/1.0'}) as client:
        # This resource contains current daily observations. Validate every returned
        # report date locally rather than assuming a server-side date sort.
        response = client.get(f'https://api.data.gov.in/resource/{RESOURCE}', params=params)
        response.raise_for_status()
        body = response.json()
    if not isinstance(body, dict) or not isinstance(body.get('records'), list):
        raise ValueError('invalid_upstream_payload')
    records = body['records']
    if 'total' not in body and (len(records) >= 1000 or district.strip().casefold() in ('all', 'all districts')):
        raise ValueError('incomplete_upstream_result')
    if 'total' in body:
        raw_total = body['total']
        if isinstance(raw_total, bool):
            raise ValueError('invalid_upstream_payload')
        if isinstance(raw_total, int):
            if raw_total < 0:
                raise ValueError('invalid_upstream_payload')
            total_digits = str(raw_total)
        elif isinstance(raw_total, str) and raw_total.isascii() and raw_total.isdigit():
            total_digits = raw_total.lstrip('0') or '0'
        else:
            raise ValueError('invalid_upstream_payload')
        expected_digits = str(len(records))
        total_key = (len(total_digits), total_digits)
        expected_key = (len(expected_digits), expected_digits)
        if total_key < expected_key:
            raise ValueError('invalid_upstream_payload')
        if total_key > expected_key:
            raise ValueError('incomplete_upstream_result')
    return records


def validate_records(raw, state, district, commodity):
    latest = {}
    rejected = 0
    all_districts = not district or district.strip().casefold() in ('all', 'all districts')
    expected_provider_name = PROVIDER_COMMODITY_MAP.get(commodity, commodity).casefold()
    for row in raw:
        try:
            row_copy = dict(row)
            row_comm = str(row_copy.get('commodity', '')).strip()
            if row_comm.casefold() == expected_provider_name:
                row_copy['commodity'] = commodity
            r = Observation.model_validate(row_copy)
            if r.state.casefold() != state.casefold() or r.commodity.casefold() != commodity.casefold():
                raise ValueError('mismatched_query')
            if not all_districts and r.district.casefold() != district.casefold():
                raise ValueError('mismatched_query')
            key = (r.district.casefold(), r.market.casefold(), r.variety.casefold(), r.grade.casefold())
            if key not in latest or r.arrival_date > latest[key].arrival_date:
                latest[key] = r
        except (ValidationError, ValueError, TypeError):
            rejected += 1
    return [r.model_dump(mode='json') for r in latest.values()], rejected


def envelope(records, state, district, commodity, *, fetched_at=None, cached=False, demo=False, reason=None, rejected=0, persisted=False):
    stale = bool(records) and not demo and any(
        (market_today() - date.fromisoformat(r['arrival_date'])).days > 1 for r in records)
    status = 'demo' if demo else 'unavailable' if not records else 'stale' if stale else 'cached' if cached else 'live'
    return {'source': 'Illustrative demo — not market observations' if demo else 'Agmarknet via data.gov.in',
            'data_status': status, 'is_live': status == 'live', 'is_demo': demo, 'is_stale': stale,
            'state': state, 'district': district, 'commodity': commodity,
            'unit': '₹ / Quintal (100 kg)', 'fetched_at': fetched_at,
            'observation_dates': sorted({r['arrival_date'] for r in records if r.get('arrival_date')}),
            'reason': reason, 'rejected_records': rejected, 'persisted': persisted, 'count': len(records), 'records': records}


def get_prices(state='Maharashtra', district='Nashik', commodity='Onion', *, force=False):
    with _refresh_lock:
        cached, fetched_at = [], None
        try:
            if district.strip().casefold() in ('all', 'all districts'):
                cached, fetched_at = storage.latest_state_snapshot(state, commodity)
            else:
                cached, fetched_at = storage.latest(state, district, commodity)
            cached, _ = validate_records(cached, state, district, commodity)
        except Exception:
            cached, fetched_at = [], None
            log.warning('storage_read_failed')  # Never log exception URLs/credentials.
        if cached and fetched_at and not force:
            age = (datetime.now(timezone.utc) - datetime.fromisoformat(fetched_at)).total_seconds()
            if 0 <= age < 300:
                return envelope(cached, state, district, commodity, fetched_at=fetched_at, cached=True, persisted=True)
        reason, rejected = 'api_key_missing', 0
        if os.environ.get('DATA_GOV_IN_KEY', '').strip():
            try:
                raw = fetch_records(state, district, commodity)
                records, rejected = validate_records(raw, state, district, commodity)
                if records:
                    now = datetime.now(timezone.utc).isoformat()
                    persisted = False
                    try:
                        if district.strip().casefold() in ('all', 'all districts'):
                            storage.save_state_snapshot(state, commodity, records, now)
                        else:
                            storage.save(records, now)
                        persisted = True
                        if district.strip().casefold() in ('all', 'all districts'):
                            try:
                                storage.save(records, now)
                            except Exception:
                                log.warning('observation_write_failed')
                    except Exception:
                        log.warning('storage_write_failed')
                    log.info('price_refresh status=success records=%s rejected=%s', len(records), rejected)
                    return envelope(records, state, district, commodity, fetched_at=now, rejected=rejected, persisted=persisted)
                reason = 'no_valid_observations'
            except Exception:
                reason = 'upstream_unavailable'
                log.warning('price_refresh status=upstream_unavailable')
        if cached:
            return envelope(cached, state, district, commodity, fetched_at=fetched_at,
                            cached=True, reason=reason, rejected=rejected, persisted=True)
        is_maharashtra_demo = state.casefold() == 'maharashtra' and district.strip().casefold() in ('nashik', 'all', 'all districts')
        demo = DEMO.get(commodity, []) if is_maharashtra_demo else []
        return envelope(demo, state, district, commodity, demo=bool(demo), reason=reason, rejected=rejected)


# Lists are best-effort when the provider cannot supply all pages within these bounds.
LOOKUP_PAGE_SIZE = 1000
LOOKUP_MAX_PAGES = 5
LOOKUP_BUDGET_SECONDS = 8.0


def _lookup_rows(params):
    rows, pages_seen, previous_rows = [], set(), set()
    total = None
    start = time.monotonic()
    try:
        with httpx.Client(timeout=httpx.Timeout(6, connect=4), headers={'User-Agent': 'MandiSaathi/1.0'}) as client:
            for page in range(LOOKUP_MAX_PAGES):
                remaining = LOOKUP_BUDGET_SECONDS - (time.monotonic() - start)
                if remaining <= 0:
                    return rows, 'partial' if rows else 'unavailable', 'time_limit'
                query = dict(params, limit=LOOKUP_PAGE_SIZE, offset=page * LOOKUP_PAGE_SIZE)
                response = client.get(f'https://api.data.gov.in/resource/{RESOURCE}', params=query,
                                      timeout=httpx.Timeout(remaining, connect=min(4, remaining)))
                response.raise_for_status()
                body = response.json()
                if not isinstance(body, dict) or not isinstance(body.get('records'), list):
                    return rows, 'partial' if rows else 'unavailable', 'invalid_response'
                records = body['records']
                if len(records) > LOOKUP_PAGE_SIZE or any(not isinstance(r, dict) for r in records):
                    return rows, 'partial' if rows else 'unavailable', 'invalid_response'
                raw_total = body.get('total')
                if isinstance(raw_total, bool) or not (isinstance(raw_total, int) and raw_total >= 0 or
                        isinstance(raw_total, str) and raw_total.isascii() and raw_total.isdigit() and len(raw_total) <= 12):
                    rows.extend(records)
                    return rows, 'partial' if rows else 'unavailable', 'unknown_total'
                new_total = int(raw_total)
                if total is not None and new_total != total:
                    return rows, 'partial' if rows else 'unavailable', 'changing_total'
                total = new_total
                fingerprint = json.dumps(records, sort_keys=True, ensure_ascii=False)
                if records and fingerprint in pages_seen:
                    return rows, 'partial' if rows else 'unavailable', 'repeated_page'
                page_rows = {json.dumps(row, sort_keys=True, ensure_ascii=False) for row in records}
                if page and page_rows & previous_rows:
                    return rows, 'partial' if rows else 'unavailable', 'overlapping_pages'
                previous_rows.update(page_rows)
                pages_seen.add(fingerprint)
                rows.extend(records)
                if len(rows) > total:
                    return rows, 'partial' if rows else 'unavailable', 'invalid_total'
                if len(rows) == total:
                    return rows, 'complete', None
                if len(records) < LOOKUP_PAGE_SIZE:
                    return rows, 'partial' if rows else 'unavailable', 'short_page'
    except Exception:
        return rows, 'partial' if rows else 'unavailable', 'upstream_unavailable'
    return rows, 'partial' if rows else 'unavailable', 'page_limit'


def _cached_lookup(cache, key, ttl):
    entry = cache.get(key)
    if entry and time.monotonic() - entry[0] < ttl:
        return entry[1].copy()
    return None


def lookup_states(commodity='Onion'):
    key_name = commodity.casefold()
    with _states_lock:
        cached = _cached_lookup(_states_cache, key_name, 300 if _states_cache.get(key_name, (None, {}))[1].get('data_status') == 'complete' else 30)
    if cached:
        return cached
    key = os.environ.get('DATA_GOV_IN_KEY', '').strip()
    rows, status, reason = _lookup_rows({'api-key': key, 'format': 'json',
        'filters[commodity]': PROVIDER_COMMODITY_MAP.get(commodity, commodity)}) if key else ([], 'unavailable', 'api_key_missing')
    states = sorted({str(r.get('state') or '').strip() for r in rows} - {''})
    if not states and status != 'complete' and commodity in DEMO:
        states = ['Maharashtra']
    result = {'states': states, 'data_status': status, 'reason': reason}
    with _states_lock:
        prior = _states_complete_cache.get(key_name)
        if status == 'complete':
            _states_complete_cache[key_name] = result['states']
        elif prior is not None:
            result = {'states': prior, 'data_status': 'partial', 'reason': 'using_previous_list'}
        _states_cache[key_name] = (time.monotonic(), result)
    return result.copy()


def lookup_commodities():
    with _commodities_lock:
        entry = _commodities_cache.get('result')
        if entry and time.monotonic() - _commodities_cache['time'] < (600 if entry['data_status'] == 'complete' else 30):
            return entry.copy()
    key = os.environ.get('DATA_GOV_IN_KEY', '').strip()
    rows, status, reason = _lookup_rows({'api-key': key, 'format': 'json'}) if key else ([], 'unavailable', 'api_key_missing')
    names = {str(r.get('commodity') or '').strip() for r in rows} - {''}
    names = {REVERSE_COMMODITY_MAP.get(name, name) for name in names}
    if status != 'complete':
        names |= set(DEMO)
    result = {'commodities': sorted(names), 'data_status': status, 'reason': reason}
    with _commodities_lock:
        previous = _commodities_cache.get('complete')
        if status == 'complete':
            _commodities_cache['complete'] = result['commodities']
        elif previous is not None:
            result = {'commodities': previous, 'data_status': 'partial', 'reason': 'using_previous_list'}
        _commodities_cache['result'] = result
        _commodities_cache['time'] = time.monotonic()
    return result.copy()


def get_available_states(commodity='Onion'):
    return lookup_states(commodity)['states']


def get_available_commodities():
    return lookup_commodities()['commodities']
