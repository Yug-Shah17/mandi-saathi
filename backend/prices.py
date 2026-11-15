import json
import logging
import os
import threading
from datetime import date, datetime, timezone
from pathlib import Path

import httpx
from pydantic import ValidationError

from . import storage
from .models import Observation, market_today

log = logging.getLogger('mandi.prices')
RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070'
DEMO = json.loads((Path(__file__).resolve().parents[1] / 'dist/demo-prices.json').read_text(encoding='utf-8'))
# Bound repeated requests within one worker; PostgreSQL shares observations across workers.
_refresh_lock = threading.Lock()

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
              'filters[state.keyword]': state, 'filters[district]': district,
              'filters[commodity]': upstream_commodity}
    with httpx.Client(timeout=httpx.Timeout(12, connect=5), headers={'User-Agent': 'MandiSaathi/1.0'}) as client:
        # This resource contains current daily observations. Validate every returned
        # report date locally rather than assuming a server-side date sort.
        response = client.get(f'https://api.data.gov.in/resource/{RESOURCE}', params=params)
        response.raise_for_status()
        body = response.json()
    if not isinstance(body, dict) or not isinstance(body.get('records'), list):
        raise ValueError('invalid_upstream_payload')
    if int(body.get('total', len(body['records']))) > len(body['records']):
        raise ValueError('incomplete_upstream_result')
    return body['records']


def validate_records(raw, state, district, commodity):
    latest = {}
    rejected = 0
    expected_provider_name = PROVIDER_COMMODITY_MAP.get(commodity, commodity).casefold()
    for row in raw:
        try:
            row_copy = dict(row)
            row_comm = str(row_copy.get('commodity', '')).strip()
            if row_comm.casefold() == expected_provider_name:
                row_copy['commodity'] = commodity
            r = Observation.model_validate(row_copy)
            if (r.state.casefold(), r.district.casefold(), r.commodity.casefold()) != (
                    state.casefold(), district.casefold(), commodity.casefold()):
                raise ValueError('mismatched_query')
            key = (r.market.casefold(), r.variety.casefold(), r.grade.casefold())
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
                        storage.save(records, now)
                        persisted = True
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
        demo = DEMO.get(commodity, []) if state.casefold() == 'maharashtra' and district.casefold() == 'nashik' else []
        return envelope(demo, state, district, commodity, demo=bool(demo), reason=reason, rejected=rejected)
