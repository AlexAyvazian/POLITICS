#!/usr/bin/env python3
"""Build the four Lobbying Influence buckets from official LDA filings."""
from __future__ import annotations

import base64
import gzip
import io
import json
import os
import re
import time
import unicodedata
import urllib.request
import urllib.error
import urllib.parse
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUTPUT=ROOT/"assets/data/lobbying-influence"
BOOTSTRAP_MANIFEST=OUTPUT/"bootstrap-context-batch.json"
YEAR=int(os.environ.get("LOBBYING_YEAR") or datetime.now(timezone.utc).year)
BULK_BASE="https://crimson-mud-d254.alxayvazian.workers.dev/api/lobbying-bulk?file="
GATEWAY_INDEX="https://crimson-mud-d254.alxayvazian.workers.dev/api/lobbying-index-page"
BULK_FILES=(
    f"{YEAR}_1stQuarter_XML.zip",
    f"{YEAR}_2ndQuarter_XML.zip",
    f"{YEAR}_3rdQuarter_XML.zip",
    f"{YEAR}_4thQuarter_XML.zip",
)
HEADERS={
    "User-Agent":"POLITICS-Lobbying-Influence/1.0 (official House Clerk public data)",
    "Accept":"application/zip,application/octet-stream",
}
MAX_ZIP_BYTES=250_000_000
CLASSIFICATION_VERSION=6

CATEGORIES=(
    "foreign-governments",
    "corporations",
    "state-local-governments",
    "special-interest-groups",
)

STATE_LOCAL_START_RE=re.compile(
    r"^(?:CITY(?:(?: AND| &) COUNTY)? OF|COUNTY OF|VILLAGE OF|TOWN OF|TOWNSHIP OF|BOROUGH OF|PARISH OF)\b",
    re.I,
)
STATE_LOCAL_AGENCY_RE=re.compile(
    r"\b(?:COUNTY (?:COMMISSION|GOVERNMENT|TRANSPORTATION COMMISSION|WATER AGENCY|AIRPORT AUTHORITY|"
    r"REGIONAL RAILROAD AUTHORITY|METROPOLITAN TRANSPORTATION AUTHORITY)|PARISH (?:GOVERNMENT|POLICE JURY)|"
    r"UNIFIED GOVERNMENT|CONSOLIDATED GOVERNMENT|METROPOLITAN TRANSPORTATION AUTHORITY|TRANSIT AUTHORITY|"
    r"TRANSPORTATION DISTRICT|TRANSPORTATION COMMISSION|STATE PORT AUTHORITY|PORT AUTHORITY|AIRPORT AUTHORITY|"
    r"HOUSING AUTHORITY|WATER DISTRICT|METROPOLITAN WATER DISTRICT|MUNICIPAL WATER DISTRICT|"
    r"SCHOOL DISTRICT|PUBLIC SCHOOLS|COUNCIL OF GOVERNMENTS)\b",
    re.I,
)
COUNTY_END_RE=re.compile(r"\bCOUNTY\b(?:$|,\s*[A-Z]{2}$)",re.I)
ON_BEHALF_RE=re.compile(r"\b(?:OBO|O/B/O|ON BEHALF OF)\b",re.I)
STRONG_SPECIAL_INTEREST_RE=re.compile(
    r"\b(?:ASSOCIATION|UNION|AFL-CIO|COALITION|FEDERATION|COUNCIL|SOCIETY|ASSEMBLY|ACTION|ORGANIZATION|FOUNDATION|"
    r"CHAMBER(?: OF COMMERCE)?|COMMITTEE|ROUNDTABLE|ADVOCACY)\b",
    re.I,
)
WEAK_SPECIAL_INTEREST_RE=re.compile(
    r"\b(?:INSTITUTE|FUND|FOUNDATION|ALLIANCE|LEAGUE|UNIVERSITY|COLLEGE|SCHOOL|TRUST|"
    r"CONSERVANCY|CENTER|CENTRE|PROJECT|NETWORK|ACTION|TRIBE|TRIBAL|CHARITABLE)\b",
    re.I,
)
SPECIAL_INTEREST_EXACT={
    "AARP","PHRMA","NAREIT","340B HEALTH","FEEDING AMERICA","TROUT UNLIMITED",
    "AIRLINES FOR AMERICA","REPRODUCTIVE FREEDOM FOR ALL",
    "PHARMACEUTICAL RESEARCH AND MANUFACTURERS OF AMERICA",
    "INVESTMENT COMPANY INSTITUTE","NUCLEAR ENERGY INSTITUTE",
    "VICTIMS OF TERRORISM - EAST AFRICA","ENVIRONMENTAL DEFENSE FUND, INCORPORATED",
}

US_TERRITORY_GOV_RE=re.compile(
    r"^GOVERNMENT OF (?:THE )?(?:DISTRICT OF COLUMBIA|U\.?S\.? VIRGIN ISLANDS|"
    r"UNITED STATES VIRGIN ISLANDS|AMERICAN SAMOA|PUERTO RICO)\b",
    re.I,
)
FOREIGN_GOV_RE=re.compile(
    r"\b(?:GOVERNMENT OF|EMBASSY OF|MINISTRY OF|MINISTRY FOR|REPUBLIC OF|"
    r"KINGDOM OF|STATE OF|PROVINCE OF|PARLIAMENT OF|NATIONAL ASSEMBLY OF|"
    r"ROYAL COURT|MUNICIPALITY OF)\b",
    re.I,
)
FOREIGN_GOV_STRONG_RE=re.compile(
    r"^(?:GOVERNMENT OF|EMBASSY OF|MINISTRY OF|MINISTRY FOR|REPUBLIC OF|KINGDOM OF|"
    r"PROVINCE OF|PARLIAMENT OF|ROYAL COURT|CONSULATE GENERAL OF)\b"
    r"|^KURDISTAN REGIONAL GOVERNMENT\b",
    re.I,
)
CORPORATE_NAME_RE=re.compile(
    r"\b(?:INC(?:ORPORATED)?|CORP(?:ORATION)?|LLC|L\.L\.C|LTD|LIMITED|PLC|"
    r"COMPANY|CO\.?|HOLDINGS?|BANCORP|BANK|LP|L\.P\.|LLP|GMBH|AG|N\.V\.|B\.V\.)\b",
    re.I,
)
CORPORATE_DESC_RE=re.compile(
    r"\b(?:company|corporation|manufacturer|manufacturing|banking|financial services|"
    r"insurance|airline|telecommunications|software|technology company|pharmaceutical|"
    r"biotechnology|retailer|restaurant|automotive|mining|oil and gas|energy company|"
    r"for-profit|business)\b",
    re.I,
)

def _text(value):
    return re.sub(r"\s+"," ",str(value or "")).strip()

def _norm_name(value):
    s=unicodedata.normalize("NFKD",_text(value))
    s="".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"[^A-Z0-9]","",s.upper())

def _country(client):
    return _text(client.get("country") or client.get("country_display")).upper()

def _is_us(country):
    return country in {"US","USA","UNITED STATES","UNITED STATES OF AMERICA"}

def _subject_name(name):
    """Use the represented client when a disclosure name embeds OBO/on-behalf-of text."""
    text=_text(name)
    matches=list(re.finditer(r"\b(?:OBO|O/B/O|ON BEHALF OF)\b",text,re.I))
    if not matches:
        return text
    subject=text[matches[-1].end():].strip(" ()-,:;")
    return subject or text

def classify_client(client,foreign_government_names=None):
    raw_name=_text(client.get("name"))
    name=_subject_name(raw_name)
    desc=_text(client.get("general_description"))
    country=_country(client)
    haystack=(name+" "+desc).strip()

    if foreign_government_names and _norm_name(name) in foreign_government_names:
        return "foreign-governments"

    if US_TERRITORY_GOV_RE.search(name):
        return "state-local-governments"

    if country and not _is_us(country) and FOREIGN_GOV_RE.search(haystack):
        return "foreign-governments"
    if not country and FOREIGN_GOV_STRONG_RE.search(name):
        return "foreign-governments"

    can_be_us=not country or _is_us(country)
    looks_public=(
        client.get("client_government_entity") is True
        or STATE_LOCAL_START_RE.search(name)
        or STATE_LOCAL_AGENCY_RE.search(name)
        or COUNTY_END_RE.search(name)
    )
    if can_be_us and looks_public:
        if not STRONG_SPECIAL_INTEREST_RE.search(name) or STATE_LOCAL_START_RE.search(name):
            return "state-local-governments"

    upper_name=name.upper()
    if upper_name in SPECIAL_INTEREST_EXACT:
        return "special-interest-groups"
    if STRONG_SPECIAL_INTEREST_RE.search(name):
        return "special-interest-groups"
    if re.match(r"^(?:AMERICANS?|CITIZENS?|FRIENDS?)\s+(?:FOR|AGAINST)\b",name,re.I):
        return "special-interest-groups"

    # A legal corporate marker wins over weaker words such as Network, Institute,
    # Fund, Trust or Alliance. This keeps DISH Network LLC, SAS Institute Inc.,
    # BlackRock Fund Services LLC and Western Alliance Bank in Corporations.
    if CORPORATE_NAME_RE.search(name) or CORPORATE_DESC_RE.search(desc):
        return "corporations"

    if WEAK_SPECIAL_INTEREST_RE.search(name):
        return "special-interest-groups"

    # The four public buckets are exhaustive. Bare private-company names such as
    # General Dynamics, AMGEN, Novartis, SpaceX and T-Mobile land here.
    return "corporations"

def load_fara_government_names():
    folder=ROOT/"assets/data/foreign-influence/countries"
    names=set()
    if not folder.exists():
        return names
    for path in folder.glob("*.json"):
        try:
            data=json.loads(path.read_text())
        except (OSError,json.JSONDecodeError):
            continue
        for principal in data.get("principals") or []:
            if not isinstance(principal,dict):
                continue
            name=_text(principal.get("principalName"))
            if name and FOREIGN_GOV_RE.search(name):
                names.add(_norm_name(name))
    return names

def _tag(element):
    return re.sub(r"[^a-z0-9]","",element.tag.split("}")[-1].lower())

def _first(root,*names):
    wanted={re.sub(r"[^a-z0-9]","",name.lower()) for name in names}
    for element in root.iter():
        if _tag(element) in wanted and _text(element.text):
            return _text(element.text)
    return ""

def _all(root,*names):
    wanted={re.sub(r"[^a-z0-9]","",name.lower()) for name in names}
    values=[]
    seen=set()
    for element in root.iter():
        if _tag(element) in wanted:
            value=_text(element.text)
            if value and value not in seen:
                seen.add(value)
                values.append(value)
    return values

def _nested_first(root,parent_names,child_names):
    parents={re.sub(r"[^a-z0-9]","",x.lower()) for x in parent_names}
    children={re.sub(r"[^a-z0-9]","",x.lower()) for x in child_names}
    for parent in root.iter():
        if _tag(parent) not in parents:
            continue
        for child in parent.iter():
            if child is parent:
                continue
            if _tag(child) in children and _text(child.text):
                return _text(child.text)
    return ""

def _truthy(value):
    return _text(value).lower() in {"1","true","yes","y","checked","x"}

def _activity_nodes(root):
    nodes=[e for e in root.iter() if _tag(e) in {"aliinfo","lobbyingactivity","activity"}]
    return nodes or [root]

def parse_house_xml(raw,source_file,bucket):
    """Normalize one House Clerk XML filing into the shape consumed by build_index."""
    root=ET.fromstring(raw)

    registrant_name=(
        _first(root,"organizationName","registrantName")
        or _nested_first(root,{"registrant"},{"name","registrantName"})
    )
    client_name=(
        _first(root,"clientName")
        or _nested_first(root,{"client"},{"name","clientName"})
    )
    if not client_name:
        raise ValueError("House filing is missing clientName")

    state=(
        _first(root,"clientState","clientStateCode")
        or _nested_first(root,{"client"},{"state","stateCode"})
    )
    country=(
        _first(root,"clientCountry","clientCountryCode")
        or _nested_first(root,{"client"},{"country","countryCode"})
    )
    description=(
        _first(root,"clientGeneralDescription","generalDescription","clientDescription")
        or _nested_first(root,{"client"},{"generalDescription","description"})
    )
    gov_flag=_first(
        root,
        "clientStateOrLocalGov",
        "clientStateOrLocalGovernment",
        "clientGovernmentEntity",
        "stateOrLocalGovernment",
    )

    year_text=_first(root,"reportYear","filingYear","year")
    try:
        filing_year=int(year_text) if year_text else YEAR
    except ValueError:
        filing_year=YEAR

    filing_type=_first(root,"reportType","filingType") or bucket
    house_id=_first(root,"houseID","houseId")
    senate_id=_first(root,"senateID","senateId")
    filed=_first(root,"receivedDate","signatureDate","filingDate","registrationDate")

    activities=[]
    for node in _activity_nodes(root):
        code=_first(node,"generalIssueCode","issueCode","generalIssueCodeDisplay")
        specific=_first(node,"specificIssue","specificIssues","description")
        government_entities=_all(
            node,
            "governmentEntity",
            "governmentEntityName",
            "housesAndAgencies",
            "houseOrAgency",
        )
        if code or specific or government_entities:
            activities.append({
                "general_issue_code":code,
                "general_issue_code_display":code,
                "description":specific,
                "government_entities":government_entities,
            })

    if not activities:
        codes=_all(root,"generalIssueCode","issueCode","generalIssueCodeDisplay")
        for code in codes:
            activities.append({
                "general_issue_code":code,
                "general_issue_code_display":code,
                "description":"",
                "government_entities":[],
            })

    return {
        "filing_uuid":Path(source_file).stem,
        "filing_type":filing_type,
        "filing_year":filing_year,
        "dt_posted":filed,
        "filing_document_url":"",
        "registrant":{"name":registrant_name},
        "client":{
            "id":None,
            "house_id":house_id,
            "senate_id":senate_id,
            "name":client_name,
            "general_description":description,
            "client_government_entity":_truthy(gov_flag) if gov_flag else None,
            "state":state,
            "country":country,
        },
        "lobbying_activities":activities,
    }

def _request_json(url,attempts=6):
    delay=1
    for attempt in range(attempts):
        try:
            request=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":HEADERS["User-Agent"]})
            with urllib.request.urlopen(request,timeout=180) as response:
                return json.load(response)
        except Exception as exc:
            if isinstance(exc,urllib.error.HTTPError) and exc.code==400:
                raise
            if attempt==attempts-1:
                raise
            time.sleep(delay)
            delay=min(delay*2,20)
    raise RuntimeError("Lobbying index request failed")

def iter_gateway_filings(year):
    """Validate pagination even when LDA caps the upstream page size."""
    page=1
    seen=set()
    while True:
        url=GATEWAY_INDEX+"?"+urllib.parse.urlencode({"year":year,"page":page})
        payload=_request_json(url)
        if not isinstance(payload,dict) or (payload.get("year"),payload.get("page"))!=(year,page):
            raise ValueError("Unexpected LDA reporting year or page")
        more=payload["nextPage"] if "nextPage" in payload else False
        if more is not None and (type(more) is not int or more!=page+1):
            raise ValueError("Missing or discontinuous LDA pagination")
        yield from checked_rows(payload,year,seen,more)
        if more is None:
            return
        page=more
        if page>5000:
            raise ValueError("Lobbying index pagination exceeded safety limit")
        if page%100==0:
            print("Fetched through LDA page",page-1,flush=True)

def checked_rows(payload,year,seen,more):
    rows=payload.get("results")
    count=payload.get("count")
    if type(count) is not int or count<0 or not isinstance(rows,list) or (not rows and (count or seen or more)):
        raise ValueError("Invalid LDA page")
    for row in rows:
        if not isinstance(row,dict) or str(row.get("filing_year"))!=str(year):
            raise ValueError("Wrong LDA reporting year")
        uid=_text(row.get("filing_uuid"))
        if not uid or uid in seen:
            raise ValueError("Missing or repeated LDA filing ID")
        seen.add(uid)
        yield row
    # Reports may arrive while the oldest-first walk is running.
    if (more and len(seen)>=count) or (not more and len(seen)!=count):
        raise ValueError("LDA page count did not reconcile")

def public_detail(row):
    """Only keep fields the directory displays. No addresses, contacts or raw responses."""
    def pick(obj,fields):
        return {k:obj[k] for k in fields.split() if k in (obj or {})}
    detail=pick(row,"filing_uuid filing_year filing_type filing_type_display filing_period filing_period_display dt_posted filing_document_url income expenses")
    detail["client"]=pick(row.get("client"),"id name country country_display state general_description client_government_entity")
    detail["registrant"]=pick(row.get("registrant"),"name")
    detail["lobbying_activities"]=[]
    for issue in row.get("lobbying_activities") or []:
        item=pick(issue,"general_issue_code general_issue_code_display description foreign_entity_issues")
        item["government_entities"]=[{"name":name} for name in _entity_names(issue)]
        item["lobbyists"]=[dict(pick(p,"new covered_position"),lobbyist=pick(p.get("lobbyist"),
            "first_name middle_name last_name suffix_display")) for p in issue.get("lobbyists") or []]
        detail["lobbying_activities"].append(item)
    for group in ["foreign_entities","affiliated_organizations"]:
        detail[group]=[pick(x,"name country country_display") for x in row.get(group) or []]
    return detail

PART_SIZE=500

def public_year(year,existing):
    """Read the same official API if the deployed gateway rejects a new year.
    Recheck the last saved block, then append newer filings in posting order.
    A changed prefix or an unreconciled total blocks publication.
    """
    rows=[]
    seen=set()
    page=1
    step=25
    url="https://lda.gov/api/v1/filings/?"
    while page<=5000:
        if page>1:
            time.sleep(4.2)  # Public endpoint: at most 15 requests per minute
        payload=_request_json(url+urllib.parse.urlencode(dict(filing_year=year,page=page,page_size=step,ordering="dt_posted")))
        if not isinstance(payload,dict) or "next" not in payload or type(payload.get("count")) is not int:
            raise ValueError("Invalid public LDA response")
        more=payload["next"]
        if more is not None:
            if not isinstance(more,str) or urllib.parse.parse_qs(urllib.parse.urlsplit(more).query).get("page")!=[str(page+1)]:
                raise ValueError("Invalid public LDA pagination")
            if len(payload.get("results") or [])!=step:
                raise ValueError("Incomplete public LDA page")
        rows.extend(public_detail(row) for row in checked_rows(payload,year,seen,more))
        if not more:
            return rows
        if page==1 and isinstance(existing,dict) and existing.get("year")==year and existing.get("detailParts",0)>2:
            prefix=[]
            for i in range(existing["detailParts"]-1):
                part=json.loads((OUTPUT/str(year)/f"{i}.json").read_text())
                if len(part)!=PART_SIZE:
                    raise ValueError("Incomplete saved LDA block")
                prefix.extend(part)
            if prefix[:step]==rows and len(prefix)<payload["count"]:
                seen.clear()
                rows=list(checked_rows(dict(count=payload["count"],results=prefix),year,seen,True))
                page=len(rows)//step
        page+=1
    raise ValueError("Public LDA page limit reached")

def write_json(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    temporary=path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
    temporary.replace(path)

def _bucket_from_context_record(record):
    item=_text(record.get("itemId")).lower()
    url=_text(record.get("url"))
    if item in {"q1","q2","q3","q4"}:
        return item.upper()
    if "1stQuarter" in url:return "Q1"
    if "2ndQuarter" in url:return "Q2"
    if "3rdQuarter" in url:return "Q3"
    if "4thQuarter" in url:return "Q4"
    return ""

def _iter_context_records(lines):
    parsed=0
    for raw_line in lines:
        line=raw_line.decode() if isinstance(raw_line,(bytes,bytearray)) else raw_line
        if not line.strip():
            continue
        record=json.loads(line)
        if record.get("status")!="ok":
            continue
        payload=((record.get("result") or {}).get("bytes") or {})
        data=payload.get("data") or {}
        encoded=data.get("base64")
        bucket=_bucket_from_context_record(record)
        if not encoded or not bucket:
            continue
        archive_bytes=base64.b64decode(encoded,validate=True)
        if not zipfile.is_zipfile(io.BytesIO(archive_bytes)):
            raise ValueError("Context batch item is not a valid lobbying ZIP")
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
            members=[item for item in archive.infolist() if item.filename.lower().endswith(".xml")]
            print(f"Parsing {len(members)} XML filings from {bucket}",flush=True)
            for item in members:
                if item.file_size>2_000_000:
                    continue
                try:
                    row=parse_house_xml(archive.read(item),Path(item.filename).name,bucket)
                except (ET.ParseError,ValueError,UnicodeError):
                    continue
                parsed+=1
                if parsed%5000==0:
                    print("Parsed",parsed,"bootstrap filings",flush=True)
                yield row

def iter_context_batch_bytes(packed):
    with gzip.GzipFile(fileobj=io.BytesIO(packed),mode="rb") as stream:
        yield from _iter_context_records(stream)

def iter_context_bootstrap(manifest_path=BOOTSTRAP_MANIFEST):
    manifest=json.loads(Path(manifest_path).read_text())
    files=manifest.get("files") or []
    if not files:
        raise ValueError("Lobbying bootstrap manifest has no files")
    for entry in files:
        url=entry.get("url") if isinstance(entry,dict) else entry
        if not isinstance(url,str) or not url.startswith("https://storage.googleapis.com/context-dev-batches/"):
            raise ValueError("Unexpected lobbying bootstrap download URL")
        print("Downloading complete Context lobbying bootstrap",flush=True)
        request=urllib.request.Request(
            url,
            headers={"User-Agent":HEADERS["User-Agent"],"Accept":"application/gzip,application/octet-stream"},
        )
        with urllib.request.urlopen(request,timeout=300) as response:
            with gzip.GzipFile(fileobj=response,mode="rb") as stream:
                yield from _iter_context_records(stream)

def _download_zip(filename,attempts=4):
    url=BULK_BASE+urllib.parse.quote(filename,safe="")
    delay=2
    for attempt in range(attempts):
        try:
            request=urllib.request.Request(url,headers=HEADERS)
            with urllib.request.urlopen(request,timeout=180) as response:
                data=response.read(MAX_ZIP_BYTES+1)
            if len(data)>MAX_ZIP_BYTES:
                raise ValueError(filename+" exceeds safety limit")
            if not zipfile.is_zipfile(io.BytesIO(data)):
                raise ValueError(filename+" is not a valid ZIP")
            return data
        except Exception:
            if attempt==attempts-1:
                raise
            time.sleep(delay)
            delay*=2
    raise RuntimeError("unreachable")

def iter_bulk_filings():
    count=0
    for filename in BULK_FILES:
        bucket=(
            "Q1" if "1stQuarter" in filename else
            "Q2" if "2ndQuarter" in filename else
            "Q3" if "3rdQuarter" in filename else
            "Q4"
        )
        print("Downloading",filename,flush=True)
        raw=_download_zip(filename)
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            members=[item for item in archive.infolist() if item.filename.lower().endswith(".xml")]
            print(f"Parsing {len(members)} XML filings from {filename}",flush=True)
            for item in members:
                if item.file_size>2_000_000:
                    continue
                try:
                    row=parse_house_xml(archive.read(item),Path(item.filename).name,bucket)
                except (ET.ParseError,ValueError,UnicodeError):
                    continue
                count+=1
                if count%5000==0:
                    print("Parsed",count,"filings",flush=True)
                yield row

def _client_key(client):
    return "name:"+_norm_name(client.get("name"))+":"+_country(client)

def _entity_names(activity):
    names=[]
    for item in activity.get("government_entities") or []:
        if isinstance(item,str):
            name=_text(item)
        elif isinstance(item,dict):
            nested=item.get("government_entity")
            name=_text(
                item.get("name")
                or item.get("government_entity_name")
                or (nested.get("name") if isinstance(nested,dict) else "")
            )
        else:
            name=""
        if name:
            names.append(name)
    return names

def build_index(filings,year,*,detail_blocks=False):
    clients={}
    fara_government_names=load_fara_government_names()
    total_filings=0
    skipped=0

    for filing in filings:
        total_filings+=1
        client=filing.get("client")
        if not isinstance(client,dict) or not _text(client.get("name")):
            skipped+=1
            continue
        key=_client_key(client)
        row=clients.setdefault(key,{
            "clientId":client.get("id"),
            "name":_text(client.get("name")),
            "description":"",
            "state":_text(client.get("state")),
            "country":_country(client),
            "governmentEntity":client.get("client_government_entity"),
            "filingCount":0,
            "latestFiled":"",
            "latestFilingUrl":"",
            "_registrants":set(),
            "_issues":set(),
            "_governmentEntities":set(),
        })

        if _text(client.get("general_description")):
            row["description"]=_text(client.get("general_description"))[:400]
        if not row["state"]:
            row["state"]=_text(client.get("state"))
        if not row["country"]:
            row["country"]=_text(client.get("country"))
        if row["governmentEntity"] is None and client.get("client_government_entity") is not None:
            row["governmentEntity"]=client.get("client_government_entity")

        if detail_blocks:
            block=(total_filings-1)//PART_SIZE
            blocks=row.setdefault("detailBlocks",[])
            if not blocks or blocks[-1]!=block:
                blocks.append(block)
        row["filingCount"]+=1
        filed=_text(filing.get("dt_posted"))
        if filed and filed>row["latestFiled"]:
            row["latestFiled"]=filed

        registrant=filing.get("registrant")
        if isinstance(registrant,dict):
            name=_text(registrant.get("name"))
            if name:
                row["_registrants"].add(name)

        for activity in filing.get("lobbying_activities") or []:
            if not isinstance(activity,dict):
                continue
            issue=_text(activity.get("general_issue_code_display") or activity.get("general_issue_code"))
            if issue:
                row["_issues"].add(issue)
            row["_governmentEntities"].update(_entity_names(activity))

    buckets={category:[] for category in CATEGORIES}
    for row in clients.values():
        category=classify_client({
            "name":row["name"],
            "general_description":row["description"],
            "country":row["country"],
            "client_government_entity":row["governmentEntity"],
        },fara_government_names)
        row["category"]=category
        row["registrants"]=sorted(row.pop("_registrants"))[:12]
        row["issues"]=sorted(row.pop("_issues"))[:16]
        row["governmentEntities"]=sorted(row.pop("_governmentEntities"))[:16]
        buckets[category].append(row)

    output_categories={}
    for category,rows in buckets.items():
        rows.sort(key=lambda x:(-x["filingCount"],x["name"].casefold()))
        output_categories[category]={
            "clientCount":len(rows),
            "filingCount":sum(x["filingCount"] for x in rows),
            "clients":rows,
        }

    return {
        "schemaVersion":2,
        "source":"LDA.gov official filings via authenticated POLITICS gateway",
        "year":year,
        "retrievedAt":datetime.now(timezone.utc).isoformat(),
        "totalFilings":total_filings,
        "totalClients":len(clients),
        "skippedFilings":skipped,
        "categories":output_categories,
        "notice":"Official LDA.gov filing data. POLITICS classifies clients into the four Lobbying Influence sections.",
    }

def reclassify_index(data,foreign_government_names=None):
    foreign_government_names=foreign_government_names or set()
    rows=[]
    for bucket in (data.get("categories") or {}).values():
        for row in bucket.get("clients") or []:
            if isinstance(row,dict):
                rows.append(row)

    buckets={category:[] for category in CATEGORIES}
    for row in rows:
        category=classify_client({
            "name":row.get("name"),
            "general_description":row.get("description"),
            "country":row.get("country"),
            "client_government_entity":row.get("governmentEntity"),
        },foreign_government_names)
        row["category"]=category
        buckets[category].append(row)

    categories={}
    for category,items in buckets.items():
        items.sort(key=lambda x:(-int(x.get("filingCount") or 0),str(x.get("name") or "").casefold()))
        categories[category]={
            "clientCount":len(items),
            "filingCount":sum(int(x.get("filingCount") or 0) for x in items),
            "clients":items,
        }

    data["categories"]=categories
    data["classificationVersion"]=CLASSIFICATION_VERSION
    data["classificationUpdatedAt"]=datetime.now(timezone.utc).isoformat()

    if sum(x["clientCount"] for x in categories.values()) != int(data.get("totalClients") or 0):
        raise RuntimeError("Client reconciliation failed during lobbying reclassification")
    if sum(x["filingCount"] for x in categories.values()) != int(data.get("totalFilings") or 0):
        raise RuntimeError("Filing reconciliation failed during lobbying reclassification")
    return data

def main():
    OUTPUT.mkdir(parents=True,exist_ok=True)
    target=OUTPUT/f"{YEAR}.json"

    data=existing=details=None
    if target.exists():
        try:
            existing=json.loads(target.read_text())
        except (OSError,json.JSONDecodeError):
            existing=None
        if isinstance(existing,dict) and existing.get("year")==YEAR and "detailParts" not in existing:
            retrieved=_text(existing.get("retrievedAt"))[:10]
            today=datetime.now(timezone.utc).date().isoformat()
            if (
                retrieved==today
                and int(existing.get("totalFilings") or 0)>=1000
                and int(existing.get("totalClients") or 0)>=100
                and int(existing.get("classificationVersion") or 0)<CLASSIFICATION_VERSION
            ):
                print("Reclassifying today's existing lobbying index without refetching filings",flush=True)
                data=reclassify_index(existing,load_fara_government_names())

    bootstrap=YEAR==2026 and BOOTSTRAP_MANIFEST.exists()
    if data is None:
        filings=iter_context_bootstrap() if bootstrap else iter_gateway_filings(YEAR)
        try:
            data=build_index(filings,YEAR)
        except urllib.error.HTTPError as exc:
            if bootstrap or YEAR<=2026 or exc.code!=400 or json.load(exc).get("error")!="Invalid LDA filing year":
                raise
            print("Using LDA.gov directly for the new reporting year",flush=True)
            details=public_year(YEAR,existing)
            data=build_index(details,YEAR,detail_blocks=True)
            data["source"]="LDA.gov official filings (public API)"
            data["detailParts"]=(len(details)+PART_SIZE-1)//PART_SIZE
        data["classificationVersion"]=CLASSIFICATION_VERSION
        data["classificationUpdatedAt"]=datetime.now(timezone.utc).isoformat()
        if bootstrap:
            data["source"]="Office of the Clerk, U.S. House of Representatives — 2026 quarterly LD XML bulk archives"
            data["bootstrap"]="Context batch transfer of official House archives"

    # Keep the mature-year guard. A small new year is valid only after a
    # complete, count-checked walk, never after an error or a shrinking index.
    prior=existing if isinstance(existing,dict) and existing.get("year")==YEAR else {}
    sparse=data["totalFilings"]<1000 or data["totalClients"]<100
    now=datetime.now(timezone.utc)
    opening_quarter=YEAR>2026 and YEAR==now.year and now.month<=3
    if (data["skippedFilings"] or (sparse and not opening_quarter)
            or data["totalFilings"]<prior.get("totalFilings",0)
            or data["totalClients"]<prior.get("totalClients",0)):
        raise RuntimeError(f"Refusing incomplete {YEAR} index: {data['totalFilings']} filings / {data['totalClients']} clients")
    if details is not None:
        for i in range(data["detailParts"]):
            write_json(OUTPUT/str(YEAR)/f"{i}.json",details[i*PART_SIZE:(i+1)*PART_SIZE])
    write_json(target,data)
    if bootstrap and BOOTSTRAP_MANIFEST.exists():
        BOOTSTRAP_MANIFEST.unlink()
    print(
        f"Lobbying Influence {YEAR}: {data['totalFilings']} filings, "
        f"{data['totalClients']} clients -> {target.relative_to(ROOT)}",
        flush=True,
    )
    for category in CATEGORIES:
        item=data["categories"][category]
        print(category,item["clientCount"],"clients",item["filingCount"],"filings",flush=True)

if __name__=="__main__":
    main()
