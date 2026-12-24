import logging
import os
import time
import secrets
from collections import defaultdict, deque
from pathlib import Path
from threading import Lock, Thread
from typing import Annotated
from uuid import uuid4

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from .prices import get_prices, lookup_states, lookup_commodities
from .models import PriceResponse, ClientError

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s %(message)s')
# Request logs must never contain upstream query credentials.
logging.getLogger('httpx').setLevel(logging.WARNING)
logging.getLogger('httpcore').setLevel(logging.WARNING)
log = logging.getLogger('mandi.api')


def scrub_event(event, hint):
    event.pop('request', None)
    event.pop('breadcrumbs', None)
    event.pop('extra', None)
    event.pop('user', None)
    for exception in event.get('exception', {}).get('values', []):
        exception['value'] = 'Exception details omitted to protect credentials'
        for frame in exception.get('stacktrace', {}).get('frames', []):
            frame.pop('vars', None)
    return event


if os.environ.get('SENTRY_DSN'):
    import sentry_sdk
    sentry_sdk.init(dsn=os.environ['SENTRY_DSN'], send_default_pii=False,
                    before_send=scrub_event, traces_sample_rate=0)

app = FastAPI(title='Mandi Saathi API', version='1.0.0')


@app.on_event('startup')
def _warm_commodities_cache():
    if os.environ.get('DATA_GOV_IN_KEY'):
        def _warm():
            try:
                lookup_commodities()
            except Exception:
                log.warning('commodities warmup skipped')
        Thread(target=_warm, daemon=True).start()
_requests = defaultdict(deque)
_rate_lock = Lock()
TextFilter = Annotated[str, Query(min_length=1, max_length=100, pattern=r"^[\w .()&/-]+$")]


@app.middleware('http')
async def request_safety(request: Request, call_next):
    started = time.monotonic()
    request_id = uuid4().hex[:12]
    if request.url.path.startswith('/api/'):
        # Per-worker protection; configure deployment edge limits for multiple workers.
        ip = request.client.host if request.client else 'unknown'
        now = time.monotonic()
        with _rate_lock:
            for key in list(_requests):
                if not _requests[key] or now - _requests[key][-1] >= 60:
                    del _requests[key]
            if ip not in _requests and len(_requests) >= 1024:
                return JSONResponse({'detail': 'Server busy; retry shortly'}, status_code=429, headers={'Retry-After': '60'})
            bucket = _requests[ip]
            while bucket and now - bucket[0] >= 60:
                bucket.popleft()
            if len(bucket) >= int(os.environ.get('MANDI_RATE_LIMIT', '120')):
                return JSONResponse({'detail': 'Too many requests'}, status_code=429, headers={'Retry-After': '60'})
            bucket.append(now)
    try:
        response = await call_next(request)
    except Exception:
        log.error('request_failed request_id=%s path=%s', request_id, request.url.path)
        response = JSONResponse({'detail': 'Service temporarily unavailable', 'request_id': request_id}, status_code=503)
    response.headers['X-Request-ID'] = request_id
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
        log.info('request id=%s path=%s status=%s duration_ms=%s', request_id,
                 request.url.path, response.status_code, round((time.monotonic() - started) * 1000))
    return response


@app.get('/api/mandi-prices', response_model=PriceResponse)
def mandi_prices(state: TextFilter = 'Maharashtra', district: TextFilter = 'Nashik', commodity: TextFilter = 'Onion'):
    if not all(value.strip() for value in (state, district, commodity)):
        raise HTTPException(422, 'Crop and region cannot be blank')
    return get_prices(state.strip(), district.strip(), commodity.strip())


@app.get('/api/states')
def available_states(commodity: TextFilter = 'Onion'):
    if not commodity.strip():
        raise HTTPException(422, 'Crop cannot be blank')
    return {'commodity': commodity.strip(), **lookup_states(commodity.strip())}


@app.get('/api/commodities')
def available_commodities():
    return lookup_commodities()


@app.post('/api/client-error', status_code=202, include_in_schema=False)
def client_error(report: ClientError):
    log.warning('client_error kind=%s script=%s line=%s column=%s',
                report.kind, report.script, report.line, report.column)
    if os.environ.get('SENTRY_DSN'):
        import sentry_sdk
        sentry_sdk.capture_message(f'Browser {report.kind} in {report.script}:{report.line}', level='warning')
    return {'accepted': True}


@app.get('/api/refresh', include_in_schema=False)
def refresh(request: Request):
    """Daily deployment scheduler; credentials never appear in a URL."""
    secret = os.environ.get('CRON_SECRET', '')
    if not secret or not secrets.compare_digest(request.headers.get('authorization', ''), 'Bearer ' + secret):
        raise HTTPException(401, 'Unauthorized')
    if not os.environ.get('DATA_GOV_IN_KEY') or (os.environ.get('VERCEL') and not os.environ.get('DATABASE_URL')):
        raise HTTPException(503, 'Persistent storage and upstream credentials must be configured')
    from .prices import DEMO
    responses = {crop: get_prices(commodity=crop, force=True) for crop in DEMO}
    results = {crop: result['data_status'] for crop, result in responses.items()}
    ready = all(result['data_status'] == 'live' and result['persisted'] for result in responses.values())
    if not ready:
        log.warning('scheduled_refresh status=degraded')
    return JSONResponse({'status': 'ok' if ready else 'degraded', 'crops': results}, status_code=200 if ready else 503)


@app.get('/api/status')
def status():
    return {'status': 'ok', 'api_key_configured': bool(os.environ.get('DATA_GOV_IN_KEY', '').strip()),
            'storage': 'postgresql' if os.environ.get('DATABASE_URL') else 'sqlite',
            'persistent_across_deployments': bool(os.environ.get('DATABASE_URL')) or not bool(os.environ.get('VERCEL'))}


@app.get('/api/readiness')
def readiness():
    """Check observation freshness and storage without upstream requests."""
    from . import storage
    from .prices import envelope, validate_records
    try:
        records, fetched_at = storage.latest('Maharashtra', 'Nashik', 'Onion')
        records, _ = validate_records(records, 'Maharashtra', 'Nashik', 'Onion')
        data = envelope(records, 'Maharashtra', 'Nashik', 'Onion', fetched_at=fetched_at, cached=True)
        healthy = bool(records) and not data['is_stale']
        return JSONResponse({'status': 'ready' if healthy else 'degraded', 'data_status': data['data_status'],
                             'fetched_at': fetched_at, 'observation_dates': data['observation_dates']}, status_code=200 if healthy else 503)
    except Exception:
        return JSONResponse({'status': 'degraded', 'reason': 'storage_unavailable'}, status_code=503)


@app.get('/api/tts')
def tts(text: Annotated[str, Query(min_length=1, max_length=300)],
        lang: Annotated[str, Query(pattern=r'^(en|en-IN|hi|hi-IN|mr|mr-IN)$')] = 'mr'):
    if not text.strip():
        raise HTTPException(400, 'Missing text parameter')
    code = 'en-IN' if lang.startswith('en') else lang[:2]
    try:
        with httpx.Client(timeout=httpx.Timeout(8, connect=4)) as client:
            response = client.get('https://translate.google.com/translate_tts',
                                  params={'ie': 'UTF-8', 'client': 'tw-ob', 'tl': code, 'q': text},
                                  headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://translate.google.com/'})
            response.raise_for_status()
            if not response.headers.get('content-type', '').startswith('audio/'):
                raise ValueError('invalid_audio')
        return Response(response.content, media_type='audio/mpeg')
    except Exception:
        raise HTTPException(502, 'Speech service unavailable; use device speech') from None


app.mount('/', StaticFiles(directory=Path(__file__).resolve().parents[1] / 'dist', html=True), name='frontend')
