#!/usr/bin/env python3
"""Daily source-check of congressional vacancies and California AD03.

Official current-vacancy registry: U.S. House Clerk. State Assembly district
status: California State Assembly. Produces a short-lived public JavaScript
snapshot; it never requests an API key on website visits.
"""
from __future__ import annotations
from datetime import date, datetime, timezone, timedelta
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
import json
import re

BASE=Path(__file__).resolve().parents[1]
OUTPUT=BASE/'assets'/'js'/'verified-vacancies.js'
CLERK='https://clerk.house.gov/Members/ViewVacancies'
ASSEMBLY='https://www.assembly.ca.gov/assemblymembers/03'
STATE_NAMES=dict(zip(
 ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut',
  'Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas',
  'Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota',
  'Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey',
  'New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon',
  'Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas',
  'Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming'],
 ['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS',
  'KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY',
  'NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV',
  'WI','WY']
))

class TextOnly(HTMLParser):
 def __init__(self):
  super().__init__();self.items=[];self.ignore=0
 def handle_starttag(self,tag,attrs):
  if tag in ('script','style'):self.ignore+=1
 def handle_endtag(self,tag):
  if tag in ('script','style') and self.ignore:self.ignore-=1
 def handle_data(self,s):
  if not self.ignore and s.strip():self.items.append(s)
 def text(self):return re.sub(r'\s+',' ',' '.join(self.items)).strip()

def html_text(html):
 p=TextOnly();p.feed(html);return unescape(p.text())

HANDOFF=datetime(2027,1,3,17,tzinfo=timezone.utc)

class PublicationPending(ValueError):
 """Recognized term transition, not an HTTP failure or arbitrary response."""

def parse_current_house(html,congress=119,as_of=None):
 text=html_text(html)
 header=re.search(r'\bVacancies of the (119|120)th Congress\b',text)
 if not header or congress not in (119,120):
  raise ValueError('House Clerk vacancy list heading not found')
 if int(header[1])!=congress:
  raise PublicationPending(f'Clerk still shows a different Congress ({header[1]})')
 # Never merge Congresses. A new first session may have zero or one entry.
 text=text[header.end():]
 if re.search(r'Vacancies of the \d+\w+ Congress',text,re.I):
  raise ValueError('Mixed House Clerk vacancy lists')
 if not re.search(r'\bSession 2\b' if congress==119 else r'\bSession [12]\b',text):
  if congress==120 and re.fullmatch(r'\s*No (?:current |reported )?vacancies[.]?\s*',text,re.I):return []
  if congress==120 and not text.strip():
   raise PublicationPending('No vacancy sessions posted yet')
  raise ValueError('House Clerk vacancy session not found')
 pattern=re.compile(r'(?<![A-Za-z])('+ '|'.join(re.escape(s) for s in sorted(STATE_NAMES,key=len,reverse=True))
                    +r')\s*[–—-]\s*(\d{1,2})(?:st|nd|rd|th)\s+District',re.I)
 matches=list(pattern.finditer(text))
 if congress==119 and len(matches)<3:
  raise ValueError('House Clerk district section parser did not find expected entries')
 if not matches:
  if re.search(r'\bno (?:current |reported )?vacancies\b',text,re.I):return []
  if re.fullmatch(r'\s*Session 1\s*',text):raise PublicationPending('First vacancy list not yet published')
  raise ValueError('Unrecognized House Clerk vacancy section')
 results=[]
 for i,match in enumerate(matches):
  segment=text[match.end():matches[i+1].start() if i+1<len(matches) else len(text)]
  # Only vacancies without a successor sworn in. An old vacancy page is
  # NOT evidence that an office remains vacant after a special election.
  if re.search(r'\bSucceeded\b|Oath of Office',segment,re.I):continue
  # Late-term resignations can have no special election scheduled. Require
  # a dated departure and one former member, never just an absent roster row.
  departure=re.search(r'\b(?:Resigned|Passed Away) ([A-Z][a-z]+ \d{1,2}, \d{4})\b',segment)
  if departure:
   left=datetime.strptime(departure[1],'%B %d, %Y').date()
   if as_of and left>as_of:continue
   if congress==119 and not date(2025,1,3)<=left<HANDOFF.date():continue
   if congress==120 and not HANDOFF.date()<=left<date(2029,1,3):continue
  elif 'Special Election' not in segment:continue
  if len(re.findall(r'\bRep\.\s+',segment))!=1:continue
  if re.search(r'\b(?:successor|sworn in|resignation effective|will resign)\b',segment,re.I):continue
  state=STATE_NAMES[match.group(1).title()]
  district=match.group(2).zfill(2)
  member=re.search(r'\bRep\.\s+([^\n]+?)(?=\s+(?:Special Election|Date TBD|Florida Secretary|Texas Secretary|Session [12])|$)',segment)
  previous=member.group(1).strip() if member and len(member.group(1))<=80 else None
  results.append({
   'layer':'house','state':state,'district':district,'status':'vacant',
   'title':f'{match.group(1)} Congressional District {int(district)} — vacant',
   'detail':f'The U.S. House Clerk lists this congressional seat as vacant.'+
       (f' Previously held by {previous}.' if previous else ''),
   'sourceName':'U.S. House Clerk',
   'sourceUrl':CLERK
  })
 return results

def parse_ca_assembly(html):
 text=html_text(html)
 if not re.search(r'District\s*:\s*0?3\b',text,re.I):
  raise ValueError('CA Assembly District 03 not confirmed on official district page')
 if re.search(r'Member\s+Vacant\b',text,re.I) and re.search(r'Party\s*:\s*Vacant\b',text,re.I):
  return {
   'layer':'stateHouse','state':'CA','district':'003','status':'vacant',
   'title':'California Assembly District 3 — vacant',
   'detail':'The California State Assembly lists Assembly District 3 as vacant.',
   'sourceName':'California State Assembly','sourceUrl':ASSEMBLY
  }
 # A non-vacant explicit party is evidence that this district needs its
 # incumbent roster rather than an obsolete vacancy flag.
 if re.search(r'Party\s*:\s*(?:Republican|Democrat(?:ic)?|Independent)\b',text,re.I):
  return None
 raise ValueError('California Assembly status could not be verified')

def fetch(url):
 request=Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; POLITICS-Atlas-Verified-Vacancy-Check/1.0)',
                              'Accept':'text/html'})
 with urlopen(request,timeout=35) as response:
  return response.read(2_000_000).decode('utf-8','replace')

def house_snapshot(html,now):
 now=now.astimezone(timezone.utc)
 congress=119 if now<HANDOFF else 120
 try:
  return parse_current_house(html,congress,now.date()),congress,'verified'
 except PublicationPending as exc:
  # Do not carry over old vacancies or claim the new House has no vacancies.
  # Allow a brief publication gap without blocking independent state updates.
  if not HANDOFF-timedelta(days=1)<=now<HANDOFF+timedelta(days=7):raise
  print('::warning::House vacancy publication pending:',exc)
  return [],congress,'pending'

def main():
 now=datetime.now(timezone.utc)
 federal,congress,status=house_snapshot(fetch(CLERK),now)
 ca=parse_ca_assembly(fetch(ASSEMBLY))
 rows=sorted(federal+([ca] if ca else []),key=lambda v:(v['layer'],v['state'],v['district']))
 if len(rows)!=len({(r['layer'],r['state'],r['district']) for r in rows}):
  raise ValueError('Duplicate verified vacancy records')
 today=now.date()
 snapshot={'houseCongress':congress,'houseStatus':status,'asOf':today.isoformat(),'reviewBy':(today+timedelta(days=7)).isoformat(),'records':rows}
 body=('/* Government-source-checked vacancy status snapshot. Never assume an '
       'unmatched roster is vacant. */\n'
       '(function(root){root.POLITICS_VERIFIED_VACANCIES=Object.freeze('+
       json.dumps(snapshot,ensure_ascii=False,separators=(',',':'))+
       ');})(typeof window!=="undefined"?window:globalThis);\n')
 if not OUTPUT.exists() or OUTPUT.read_text('utf-8')!=body:
  OUTPUT.write_text(body,'utf-8')
 print('U.S. House vacancies:',len(federal) if status=='verified' else 'pending','CA Assembly 03 vacant:',bool(ca),
       'source date:',snapshot['asOf'])
 return 0

if __name__=='__main__':
 raise SystemExit(main())
