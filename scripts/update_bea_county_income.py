#!/usr/bin/env python3
"""Build a keyless, annual county personal-income snapshot from BEA CAINC1.

Preserve only published numeric Line 3 values and exact geographic identifiers.
Some BEA rows represent combined areas and are never allocated to constituents.
"""
from __future__ import annotations
import argparse
import csv
import io
import json
import re
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

SOURCE_URL = 'https://www.bea.gov/data/income-saving/personal-income-by-county'
DOWNLOAD_URL = 'https://apps.bea.gov/regional/zip/CAINC1.zip'
OUTPUT = Path(__file__).resolve().parents[1] / 'assets/data/county/bea-personal-income.json'
STATE_FIPS = frozenset('01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56'.split())

def build_snapshot(raw: bytes, retrieved_at: str, min_counties: int=3000, min_states: int=51) -> dict:
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        names = [name for name in archive.namelist() if re.fullmatch(r'CAINC1__ALL_AREAS_\d{4}_\d{4}\.csv', name)]
        if len(names) != 1:
            raise ValueError('Expected one official CAINC1 all-areas CSV')
        with io.TextIOWrapper(archive.open(names[0]), encoding='latin1', newline='') as source:
            reader = csv.DictReader(source)
            years = [int(col) for col in reader.fieldnames or [] if re.fullmatch(r'\d{4}', col)]
            if not years:
                raise ValueError('No published CAINC1 year')
            year = max(years)
            counties, states = {}, {}
            for row in reader:
                if (row.get('TableName') or '').strip() != 'CAINC1' or (row.get('LineCode') or '').strip() != '3':
                    continue
                fips = (row.get('GeoFIPS') or '').strip().strip('"')
                if not re.fullmatch(r'\d{5}', fips) or fips[:2] not in STATE_FIPS:
                    continue
                value = (row.get(str(year)) or '').strip().replace(',', '')
                if not value.isdigit() or int(value) <= 0:
                    continue
                if (row.get('Unit') or '').strip().lower() != 'dollars':
                    raise ValueError(f'Unexpected unit for {fips}')
                records, key = (states, fips[:2]) if fips.endswith('000') else (counties, fips)
                if key in records:
                    raise ValueError(f'Duplicate CAINC1 geography {fips}')
                records[key] = {'name': (row.get('GeoName') or '').strip(),
                                'perCapitaPersonalIncome': int(value)}
    if len(counties) < min_counties or len(states) < min_states:
        raise ValueError(f'Incomplete US BEA coverage ({len(counties)} county-area rows, {len(states)} states/DC)')
    return {
        'source': 'U.S. Bureau of Economic Analysis', 'dataset': 'CAINC1',
        'year': year, 'sourceUrl': SOURCE_URL, 'downloadUrl': DOWNLOAD_URL,
        'retrievedAt': retrieved_at, 'count': len(counties), 'stateCount': len(states),
        'coverage': 'Published CAINC1 line 3 per-capita personal income, current dollars. County and county-equivalent or combined-area identifiers are retained exactly as released; combined areas are not allocated to separate counties.',
        'fields': {'perCapitaPersonalIncome': {'label': 'Per capita personal income', 'unit': 'currency'}},
        'states': dict(sorted(states.items())), 'counties': dict(sorted(counties.items()))
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, help='Read an existing official CAINC1 ZIP')
    args = parser.parse_args()
    if args.archive:
        raw = args.archive.read_bytes()
    else:
        request = urllib.request.Request(DOWNLOAD_URL, headers={'User-Agent':'POLITICS civic transparency project (+https://politics-e5yt.onrender.com)'})
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read()
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z')
    data = build_snapshot(raw, now)
    if OUTPUT.exists():
        old = json.loads(OUTPUT.read_text(encoding='utf-8'))
        if old.get('year', 0) > data['year']:
            raise ValueError('Refusing to replace a newer BEA snapshot')
        if all(old.get(k) == data[k] for k in ('year','counties','states','source','coverage')):
            print(f'BEA CAINC1 unchanged ({data["year"]})')
            return
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
    print(f'Wrote {data["count"]} BEA county-area records and {data["stateCount"]} states/DC for {data["year"]}')

if __name__ == '__main__':
    main()
