#!/usr/bin/env python3
"""Cache election returns for the eleven elected state executive office maps.
Current source: Call the Map (CC BY 4.0; civicAPI where credited). Historical:
OpenElections county-level general-election files. No guessed winners or counties.
"""
import csv, io, json, os, re, sys, zipfile, itertools
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from update_us_2026_election_results import _records, _race_record, _unit_record, fetch_json
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"assets/data/elections/state-executive-results.js"
BASE="https://www.callthemap.com/results/data"
OFFICES=("lieutenantGovernor","attorneyGeneral","secretaryOfState","treasurer","auditor","controller","superintendent","insuranceCommissioner","laborCommissioner","naturalResources","publicService")
PATTERNS={
 "lieutenantGovernor":r"lieutenant governor|lt\.? governor|lt\.? gov\.?",
 "attorneyGeneral":r"attorney general",
 "secretaryOfState":r"secretary of (?:state|the commonwealth)",
 "treasurer":r"(?:state |general )?treasurer(?: of state)?",
 "auditor":r"(?:state )?auditor(?: of state| and inspector| of public accounts)?|auditor general",
 "controller":r"(?:state )?controller|(?:state )?comptroller(?: general| of public accounts| of state)?|chief financial officer",
 "superintendent":r"(?:state |school )?superintendent(?: of (?:public instruction|education|schools))?|commissioner of education",
 "insuranceCommissioner":r"insurance commissioner|commissioner of insurance(?: and safety fire)?|insurance and safety fire commissioner|state auditor and commissioner of securities and insurance",
 "laborCommissioner":r"(?:state )?labor commissioner|commissioner of labor(?: and industries)?|bureau of labor and industries commissioner",
 "naturalResources":r"(?:commissioner of |state )?(?:the general land office|state lands|public lands|school and public lands|natural resources)|(?:state |general )?land commissioner|commissioner of public lands",
 "publicService":r"public service commission(?:er)?|public utilities commission(?:er)?|corporation commission(?:er)?|railroad commission(?:er)?",
}
def norm(x):return re.sub(r"\s+"," ",str(x or "").strip().lower())
def office_key(name,state=""):
    n=norm(name)
    if state=="IN" and re.fullmatch(r"(?:state )?comptroller(?: of state)?(?: \(auditor of state\))?",n):return "auditor"
    if state=="MT" and n=="state auditor":return "insuranceCommissioner"
    if state=="TX" and "railroad" in n:return None
    n=re.sub(r"\s+(?:unexpired|full|short)\b.*$","",n)
    for key,pat in PATTERNS.items():
        if re.fullmatch(pat,n):return key
        if key=="publicService" and re.fullmatch(pat+r"[, ]+(?:district|place|position|seat)\s+[a-z0-9-]+",n):return key
    return None
def party(code):
    x=norm(code)
    if x in ("d","dem","democrat","democratic","dfl","democratic-farmer-labor"):return "democratic"
    if x in ("r","rep","republican","gop"):return "republican"
    if x in ("i","ind","independent"):return "independent"
    if x in ("np","npa","nonpartisan","non-partisan"):return "nonpartisan"
    return "other" if x else "unknown"
STATE_ROWS=json.loads((ROOT/"assets/js/states.js").read_text().split("window.GEO_STATES",1)[1].split("=",1)[1].strip().rstrip(";"))
STATES={s["abbr"]:s for s in STATE_ROWS if s["abbr"]!="DC"}
def build_current(races_payload,counties_payload):
    groups=defaultdict(list); units=defaultdict(list)
    for row in _records(races_payload):
        st=row.get("state"); k=office_key(row.get("office"),st)
        if not k and st in STATES:k=office_key(re.sub(r"^"+re.escape(STATES[st]["name"])+r"\s+","",str(row.get("title") or ""),flags=re.I),st)
        if k and row.get("race_id") and st in STATES:groups[(k,st,row["race_id"])].append(row)
    for row in _records(counties_payload):units[row.get("race_id")].append(row)
    result={k:{} for k in OFFICES}
    for (key,st,rid),rows in groups.items():
        race=_race_record(rows)
        winners=[r for r in rows if r.get("outcome")=="won"]
        if race["status"] in ("called","final") and winners:
            ps={party(r.get("party")) for r in winners}
            race.update(winner=" / ".join(r["candidate"] for r in winners),winners=[r["candidate"] for r in winners],mapParty=next(iter(ps)) if len(ps)==1 else "split",winnerParty=next(iter(ps)) if len(ps)==1 else "split")
        race["districtElected"]=key=="publicService" and st in {"LA","MT","NE","MS"}
        race["units"]={}
        for row in units[rid]:
            fips=str(row.get("fips") or "").zfill(5)
            if not re.fullmatch(r"\d{5}",fips) or norm(row.get("place_kind")) not in {"county","parish","planning region","county equivalent"}:continue
            unit=_unit_record(row)
            for k in ("a","b"):
                if unit.get("winner") and unit["winner"]==row.get("candidate_"+k):
                    unit["mapParty"]=unit["party"]=party(row.get("party_"+k))
            race["units"][fips]=unit
        result[key].setdefault(st,[]).append(race)
    return result
def county_key(name):
    return re.sub(r"[^a-z0-9]","",re.sub(r"\s+(county|parish|borough|census area|planning region|municipality)$","",norm(name)))
def county_index():
    raw=(ROOT/"assets/vendor/us-atlas-counties-albers-10m.js").read_text().split("window.US_ATLAS=",1)[1].strip().rstrip(";")
    idx=defaultdict(lambda:defaultdict(list))
    for f in json.loads(raw)["objects"]["counties"]["geometries"]:
        fid=str(f["id"]).zfill(5)
        idx[fid[:2]][county_key(f.get("properties",{}).get("name"))].append(fid)
    return idx
DATES={2022:"20221108",2023:"20231107",2024:"20241105",2025:"20251104"}
def download(url,api=False):
    headers={"User-Agent":"POLITICS executive election cache"}
    if api and os.environ.get("GH_TOKEN"):headers["Authorization"]="Bearer "+os.environ["GH_TOKEN"]
    with urlopen(Request(url,headers=headers),timeout=45) as r:return r.read()
def historical_csv(raw,st,date,url,index):
    groups=defaultdict(lambda:defaultdict(lambda:defaultdict(int)));seen=set()
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
        row={norm(k):v for k,v in row.items() if k}
        key=office_key(row.get("office"),st)
        if not key or key=="publicService":continue
        if norm(row.get("district")) not in ("","0","00","at large","at-large","statewide"):continue
        name=str(row.get("candidate") or "").strip()
        if not name or re.search(r"^(?:total|overvotes?|undervotes?|blank|ballots)",name,re.I):continue
        try:v=int(str(row.get("votes") or "").replace(",",""))
        except ValueError:continue
        if v<0:continue
        c=norm(row.get("county"));ck=county_key(c)
        if st=="MS" and ck=="jeffdavis":ck="jeffersondavis"
        if c in ("statewide","state total","total","state","all counties"):fid="state"
        else:
            ids=index.get(STATES[st]["fips"],{}).get(ck,[])
            if len(ids)!=1:continue
            fid=ids[0]
        cand=(name,party(row.get("party")));sig=(key,fid,cand,v)
        if sig in seen:continue
        seen.add(sig);groups[key][fid][cand]+=v
    out={};expected={fid for ids in index.get(STATES[st]["fips"],{}).values() for fid in ids}
    for key,places in groups.items():
        ids=set(places)-{"state"}
        if "state" in places:totals=dict(places["state"])
        elif expected and ids==expected:
            totals=defaultdict(int)
            for fid in ids:
                for cand,v in places[fid].items():totals[cand]+=v
        else:continue
        ranked=sorted(totals.items(),key=lambda x:-x[1])
        if not ranked or ranked[0][1]<=0 or len(ranked)>1 and ranked[0][1]==ranked[1][1]:continue
        (name,p),v=ranked[0];total=sum(totals.values());units={}
        for fid in ids:
            rows=sorted(places[fid].items(),key=lambda x:-x[1])
            if not rows or rows[0][1]<=0 or len(rows)>1 and rows[0][1]==rows[1][1]:continue
            (n,cp),cv=rows[0];t=sum(places[fid].values())
            units[fid]={"winner":n,"mapParty":cp,"party":cp,"winnerVotes":cv,"totalVotes":t,"winnerPct":100*cv/t}
        out[key]={"raceId":f"{key}-{st}-{date}","state":st,"title":key,"electionDate":f"{date[:4]}-{date[4:6]}-{date[6:]}","status":"historical","mapParty":p,"winner":name,"winnerParty":p,"winnerVotes":v,"totalVotes":total,"winnerPct":100*v/total,"source":"OpenElections historical election returns","sourceUrl":url,"units":units}
    return out
def historical_state(st,index):
    found={};base=f"https://api.github.com/repos/openelections/openelections-data-{st.lower()}"
    try:
        branch=json.loads(download(base,True))["default_branch"]
        tree=json.loads(download(base+"/git/trees/"+branch+"?recursive=1",True))
        if tree.get("truncated"):return st,found,"tree truncated"
        paths=[x["path"] for x in tree.get("tree",[]) if x.get("type")=="blob"]
        for year,date in sorted(DATES.items(),reverse=True):
            if st=="LA":continue # Louisiana primary/runoff requires its own source adapter.
            pattern=re.compile(r"^"+date+r"__"+st.lower()+r"__general__county\.csv$",re.I)
            matches=[p for p in paths if pattern.fullmatch(p.rsplit("/",1)[-1])]
            if len(matches)!=1:continue
            url=f"https://raw.githubusercontent.com/openelections/openelections-data-{st.lower()}/{branch}/{matches[0]}"
            try:
                for key,race in historical_csv(download(url),st,date,url,index).items():found.setdefault(key,[]).append(race)
            except Exception as e:print(st,year,"historical read failed",str(e),flush=True)
        return st,found,None
    except Exception as e:return st,found,str(e)

def medsl_rows(rows,st,date,url,index):
    """Aggregate MEDSL's standardized precinct records, never mixing TOTAL and vote modes."""
    expected={fid for ids in index.get(STATES[st]["fips"],{}).values() for fid in ids}
    groups=defaultdict(lambda:defaultdict(lambda:defaultdict(int)))
    offices=defaultdict(set)
    invalid=set()
    for row in rows:
        if norm(row.get("dataverse"))!="state" or norm(row.get("stage"))!="gen":continue
        if norm(row.get("state_po"))!=st.lower() or str(row.get("date") or "")!=date:continue
        office=norm(row.get("office"))
        k=office_key(office,st)
        if not k or k=="publicService":continue
        if norm(row.get("district")) not in ("","statewide","at large","at-large","0","00"):continue
        name=str(row.get("candidate") or "").strip()
        if not name or re.fullmatch(r"overvotes?|undervotes?|blank|total|ballots(?: cast)?",name,re.I):continue
        offices[k].add(office)
        if norm(row.get("magnitude")) not in ("","1","1.0"):invalid.add(k);continue
        fid=str(row.get("county_fips") or "").strip().zfill(5)
        if fid not in expected:
            if norm(row.get("county_name"))=="state floating":fid="floating"
            else:invalid.add(k);continue
        try:v=int(str(row.get("votes") or "").strip())
        except ValueError:invalid.add(k);continue
        if v<0:invalid.add(k);continue
        p=party(row.get("party_simplified") or row.get("party_detailed"))
        if norm(row.get("party_detailed"))=="independent":p="independent"
        # Preserve candidate identity and distinguish precincts with identical names in different towns.
        unit=(fid,str(row.get("jurisdiction_fips") or row.get("jurisdiction_name") or ""),str(row.get("precinct") or ""),name,p)
        mode=norm(row.get("mode")) or "total"
        groups[k][unit][mode]+=v
    out={}
    for k,units_by_precinct in groups.items():
        if k in invalid or len(offices[k])!=1:continue
        places=defaultdict(lambda:defaultdict(int))
        for (fid,jurisdiction,precinct,name,p),modes in units_by_precinct.items():
            v=modes["total"] if "total" in modes else sum(modes.values())
            places[fid][(name,p)]+=v
        if not expected or set(places)-{"floating"}!=expected:continue
        totals=defaultdict(int)
        for counts in places.values():
            for cand,v in counts.items():totals[cand]+=v
        ranked=sorted(totals.items(),key=lambda x:-x[1])
        if not ranked or ranked[0][1]<=0 or len(ranked)>1 and ranked[0][1]==ranked[1][1]:continue
        (name,p),v=ranked[0]
        # Do not treat pooled write-in votes as an individual winner.
        if norm(name) in ("write-in","write in","scattering","write-ins"):continue
        total=sum(totals.values());county_units={}
        for fid,counts in places.items():
            if fid=="floating":continue
            rr=sorted(counts.items(),key=lambda x:-x[1])
            if not rr or rr[0][1]<=0 or len(rr)>1 and rr[0][1]==rr[1][1]:continue
            (n,cp),cv=rr[0];ct=sum(counts.values())
            if norm(n) in ("write-in","write in","scattering","write-ins"):continue
            county_units[fid]={"winner":n,"mapParty":cp,"party":cp,"winnerVotes":cv,"totalVotes":ct,"winnerPct":100*cv/ct}
        out[k]={"raceId":f"{k}-{st}-{date.replace('-','')}","state":st,"title":k,"electionDate":date,"status":"historical","mapParty":p,"winner":name,"winnerParty":p,"winnerVotes":v,"totalVotes":total,"winnerPct":100*v/total,"source":"MIT Election Data and Science Lab (MEDSL)","sourceUrl":url,"units":county_units}
    return out
def medsl_state(st,index,history):
    # Alaska's ranked-choice rounds and Louisiana's runoff system require separate adapters.
    if st in {"AK","LA"}:return st,{},[]
    found=defaultdict(list);errors=[]
    for year in (2024,2022):
        date=f"{year}-11-{'05' if year==2024 else '08'}"
        slug=st.lower()
        filename=f"{slug}24.zip" if year==2024 else f"2022-{slug}-local-precinct-general.zip"
        url=f"https://raw.githubusercontent.com/MEDSL/{year}-elections-official/main/individual_states/{filename}"
        try:
            with zipfile.ZipFile(io.BytesIO(download(url))) as archive:
                files=[n for n in archive.namelist() if n.lower().endswith((".csv",".tsv",".tab")) and "__MACOSX" not in n]
                if len(files)!=1:raise ValueError(f"expected one return file, found {len(files)}")
                with archive.open(files[0]) as f:
                    stream=io.TextIOWrapper(f,encoding="utf-8-sig",newline="")
                    first=stream.readline()
                    delimiter="\t" if first.count("\t")>first.count(",") else ","
                    reader=csv.DictReader(itertools.chain([first],stream),delimiter=delimiter)
                    required={"office","candidate","county_fips","votes","state_po","date","stage","dataverse","mode"}
                    if not required.issubset(reader.fieldnames or []):raise ValueError("missing expected MEDSL fields")
                    for k,race in medsl_rows(reader,st,date,url,index).items():
                        if not any(r.get("electionDate")==date for r in history.get(k,{}).get(st,[])):
                            found[k].append(race)
        except Exception as exc:errors.append(f"{year}: {exc}")
    return st,found,errors

def main():
    current=build_current(fetch_json(f"{BASE}/2026/races.json"),fetch_json(f"{BASE}/2026/counties.json"))
    count=sum(len(r) for x in current.values() for r in x.values())
    if count<80:raise ValueError(f"Unexpectedly incomplete executive results: {count} races")
    old={}
    if OUT.exists():
        try:old=json.loads(OUT.read_text().split("Object.freeze(",1)[1].rsplit(");",1)[0])
        except (ValueError,IndexError):pass
    history=old.get("history",{});errors=old.get("historicalErrors",{});medsl_errors=old.get("medslErrors",{})
    if not history or "--history" in sys.argv or old.get("historicalSchemaVersion")!=2:
        idx=county_index();errors={}
        with ThreadPoolExecutor(max_workers=8) as pool:
            for st,found,error in pool.map(lambda s:historical_state(s,idx),STATES):
                if error:errors[st]=error
                for key,races in found.items():
                    previous=history.setdefault(key,{}).get(st,[])
                    merged={r["electionDate"]:r for r in previous}
                    merged.update({r["electionDate"]:r for r in races})
                    history[key][st]=sorted(merged.values(),key=lambda r:r["electionDate"],reverse=True)
        medsl_errors={}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for st,found,failures in pool.map(lambda st:medsl_state(st,idx,history),STATES):
                if failures:medsl_errors[st]=failures
                for key,races in found.items():
                    previous=history.setdefault(key,{}).get(st,[])
                    merged={r["electionDate"]:r for r in races}
                    merged.update({r["electionDate"]:r for r in previous})
                    history[key][st]=sorted(merged.values(),key=lambda r:r["electionDate"],reverse=True)
    data={"source":"Call the Map (CC BY 4.0), civicAPI where identified; OpenElections; MIT Election Data and Science Lab","sourceUrl":BASE+"/2026/races.json","current":current,"history":history,"historicalErrors":errors,"medslErrors":medsl_errors,"historicalSchemaVersion":2,"coverage":{key:{"currentStates":len(current[key]),"historicalStates":len(history.get(key,{}))} for key in OFFICES}}
    OUT.write_text("/* State executive election returns; see per-race source URLs. */\n(function(root){root.POLITICS_EXECUTIVE_RESULTS=Object.freeze("+json.dumps(data,ensure_ascii=False,separators=(",",":"))+");})(typeof window!=='undefined'?window:globalThis);\n",encoding="utf-8")
    print(json.dumps(data["coverage"],indent=2));print("2026 contests:",count,"historical fetch errors:",errors)
if __name__=="__main__":main()
