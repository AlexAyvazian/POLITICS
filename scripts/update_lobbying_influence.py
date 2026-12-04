#!/usr/bin/env python3
"""Build the four Lobbying Influence client buckets from official LDA filings.

The public site reads the compact generated index instead of crawling lda.gov in
the browser. Every filing contributes to exactly one client; each client is
classified once into one of the four public sections.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "assets/data/lobbying-influence"
YEAR = int(os.environ.get("LOBBYING_YEAR") or datetime.now(timezone.utc).year)
API = "https://lda.gov/api/v1/filings/"
API_KEY = os.environ.get("LDA_API_KEY", "").strip()
PAGE_SIZE = 25
HEADERS = {
    "Accept": "application/json",
    "User-Agent": "POLITICS-Lobbying-Influence/1.0 (public LDA data)",
}
if API_KEY:
    HEADERS["Authorization"] = "Token " + API_KEY

CATEGORIES = (
    "foreign-governments",
    "corporations",
    "state-local-governments",
    "special-interest-groups",
)

STATE_LOCAL_RE = re.compile(
    r"\b(?:CITY|COUNTY|STATE|TOWN|TOWNSHIP|VILLAGE|BOROUGH|PARISH)\s+OF\b"
    r"|\b(?:MUNICIPAL|MUNICIPALITY|SCHOOL DISTRICT|PUBLIC SCHOOLS?|PORT AUTHORITY|"
    r"TRANSIT AUTHORITY|HOUSING AUTHORITY|WATER DISTRICT|PUBLIC UTILITY|"
    r"METROPOLITAN GOVERNMENT|REGIONAL AUTHORITY)\b",
    re.I,
)
FOREIGN_GOV_RE = re.compile(
    r"\b(?:GOVERNMENT OF|EMBASSY OF|MINISTRY OF|MINISTRY FOR|REPUBLIC OF|"
    r"KINGDOM OF|STATE OF|PROVINCE OF|PARLIAMENT OF|NATIONAL ASSEMBLY OF|"
    r"ROYAL COURT|MUNICIPALITY OF)\b",
    re.I,
)
CORPORATE_NAME_RE = re.compile(
    r"\b(?:INC(?:ORPORATED)?|CORP(?:ORATION)?|LLC|L\.L\.C|LTD|LIMITED|PLC|"
    r"COMPANY|CO\.?|HOLDINGS?|BANCORP|BANK|LP|L\.P\.|LLP|GMBH|AG|N\.V\.|B\.V\.)\b",
    re.I,
)
CORPORATE_DESC_RE = re.compile(
    r"\b(?:company|corporation|manufacturer|manufacturing|banking|financial services|"
    r"insurance|airline|telecommunications|software|technology company|pharmaceutical|"
    r"biotechnology|retailer|restaurant|automotive|mining|oil and gas|energy company)\b",
    re.I,
)


def _text(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _norm_name(value):
    return re.sub(r"[^A-Z0-9]", "", _text(value).upper())


def _country(client):
    return _text(client.get("country") or client.get("country_display")).upper()


def _is_us(country):
    return country in {"US", "USA", "UNITED STATES", "UNITED STATES OF AMERICA"}


def classify_client(client, foreign_government_names=None):
    """Return exactly one of the four public Lobbying Influence categories."""
    name = _text(client.get("name"))
    desc = _text(client.get("general_description"))
    country = _country(client)
    haystack = (name + " " + desc).strip()

    if foreign_government_names and _norm_name(name) in foreign_government_names:
        return "foreign-governments"

    if _is_us(country) and (
        client.get("client_government_entity") is True or STATE_LOCAL_RE.search(haystack)
    ):
        return "state-local-governments"

    if country and not _is_us(country) and FOREIGN_GOV_RE.search(haystack):
        return "foreign-governments"

    if CORPORATE_NAME_RE.search(name) or CORPORATE_DESC_RE.search(desc):
        return "corporations"

    return "special-interest-groups"



def load_fara_government_names():
    folder = ROOT / "assets/data/foreign-influence/countries"
    names = set()
    if not folder.exists():
        return names
    for path in folder.glob("*.json"):
        try:
            data = json.loads(path.read_text())
        except (OSError, json.JSONDecodeError):
            continue
        for principal in data.get("principals") or []:
            if not isinstance(principal, dict):
                continue
            name = _text(principal.get("principalName"))
            if name and FOREIGN_GOV_RE.search(name):
                names.add(_norm_name(name))
    return names

def _request_json(url, attempts=6):
    delay = 1.0
    for attempt in range(attempts):
        req = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=90) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if exc.code not in {429, 500, 502, 503, 504} or attempt == attempts - 1:
                raise
        except urllib.error.URLError:
            if attempt == attempts - 1:
                raise
        time.sleep(delay)
        delay = min(delay * 2, 30)
    raise RuntimeError("LDA request failed")


def iter_filings(year):
    query = urllib.parse.urlencode(
        {"filing_year": year, "page_size": PAGE_SIZE, "ordering": "dt_posted"}
    )
    url = API + "?" + query
    page = 0
    while url:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != "lda.gov":
            raise ValueError("LDA pagination returned an unexpected host")
        payload = _request_json(url)
        rows = payload.get("results") or []
        if not isinstance(rows, list):
            raise ValueError("Unexpected LDA results payload")
        for row in rows:
            if isinstance(row, dict):
                yield row
        url = payload.get("next")
        page += 1
        if page > 5000:
            raise ValueError("LDA pagination exceeded safety limit")
        # Registered keys are allowed 120/minute; anonymous requests are 15/minute.
        time.sleep(0.55 if API_KEY else 4.1)


def _client_key(client):
    client_id = client.get("id")
    if client_id not in (None, ""):
        return "id:" + str(client_id)
    return "name:" + re.sub(r"[^A-Z0-9]", "", _text(client.get("name")).upper()) + ":" + _country(client)


def _entity_names(activity):
    names = []
    for item in activity.get("government_entities") or []:
        if isinstance(item, str):
            name = _text(item)
        elif isinstance(item, dict):
            nested = item.get("government_entity")
            name = _text(
                item.get("name")
                or item.get("government_entity_name")
                or (nested.get("name") if isinstance(nested, dict) else "")
            )
        else:
            name = ""
        if name:
            names.append(name)
    return names


def build_index(filings, year):
    clients = {}
    fara_government_names = load_fara_government_names()
    total_filings = 0
    skipped = 0

    for filing in filings:
        total_filings += 1
        client = filing.get("client")
        if not isinstance(client, dict) or not _text(client.get("name")):
            skipped += 1
            continue

        key = _client_key(client)
        row = clients.setdefault(
            key,
            {
                "clientId": client.get("id"),
                "name": _text(client.get("name")),
                "description": "",
                "state": _text(client.get("state")),
                "country": _text(client.get("country")) or _text(client.get("country_display")),
                "governmentEntity": client.get("client_government_entity"),
                "filingCount": 0,
                "latestFiled": "",
                "latestFilingUrl": "",
                "_registrants": set(),
                "_issues": set(),
                "_governmentEntities": set(),
            },
        )

        if _text(client.get("general_description")):
            row["description"] = _text(client.get("general_description"))[:400]
        for field in ("state", "country"):
            if not row[field]:
                source = client.get(field) or client.get(field + "_display")
                row[field] = _text(source)
        if row["governmentEntity"] is None and client.get("client_government_entity") is not None:
            row["governmentEntity"] = client.get("client_government_entity")

        row["filingCount"] += 1
        posted = _text(filing.get("dt_posted"))
        if posted and posted > row["latestFiled"]:
            row["latestFiled"] = posted
            row["latestFilingUrl"] = _text(filing.get("filing_document_url"))

        registrant = filing.get("registrant")
        if isinstance(registrant, dict):
            name = _text(registrant.get("name"))
            if name:
                row["_registrants"].add(name)

        for activity in filing.get("lobbying_activities") or []:
            if not isinstance(activity, dict):
                continue
            issue = _text(activity.get("general_issue_code_display") or activity.get("general_issue_code"))
            if issue:
                row["_issues"].add(issue)
            row["_governmentEntities"].update(_entity_names(activity))

    buckets = {category: [] for category in CATEGORIES}
    for row in clients.values():
        category = classify_client(
            {
                "name": row["name"],
                "general_description": row["description"],
                "country": row["country"],
                "client_government_entity": row["governmentEntity"],
            },
            fara_government_names,
        )
        row["category"] = category
        row["registrants"] = sorted(row.pop("_registrants"))[:12]
        row["issues"] = sorted(row.pop("_issues"))[:16]
        row["governmentEntities"] = sorted(row.pop("_governmentEntities"))[:16]
        buckets[category].append(row)

    output_categories = {}
    for category, rows in buckets.items():
        rows.sort(key=lambda x: (-x["filingCount"], x["name"].casefold()))
        output_categories[category] = {
            "clientCount": len(rows),
            "filingCount": sum(x["filingCount"] for x in rows),
            "clients": rows,
        }

    return {
        "schemaVersion": 1,
        "source": "U.S. Lobbying Disclosure Act API (lda.gov)",
        "year": year,
        "retrievedAt": datetime.now(timezone.utc).isoformat(),
        "totalFilings": total_filings,
        "totalClients": len(clients),
        "skippedFilings": skipped,
        "categories": output_categories,
        "notice": "Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.",
    }


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    data = build_index(iter_filings(YEAR), YEAR)
    target = OUTPUT / f"{YEAR}.json"
    temporary = target.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    temporary.replace(target)
    print(
        f"Lobbying Influence {YEAR}: {data['totalFilings']} filings, "
        f"{data['totalClients']} clients -> {target.relative_to(ROOT)}"
    )


if __name__ == "__main__":
    main()
