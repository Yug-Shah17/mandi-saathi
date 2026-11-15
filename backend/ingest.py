"""Run using a scheduler: python -m backend.ingest (nonzero if refresh fails)."""
import os
import sys

from .prices import DEMO, get_prices


def main():
    if not os.environ.get('DATA_GOV_IN_KEY', '').strip():
        print('DATA_GOV_IN_KEY is required for ingestion', file=sys.stderr)
        return 1
    failed = False
    for crop in DEMO:
        result = get_prices(commodity=crop, force=True)
        successful = result['data_status'] == 'live' and result['persisted']
        print(f"{crop}: status={result['data_status']} records={result['count']}")
        failed |= not successful
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
