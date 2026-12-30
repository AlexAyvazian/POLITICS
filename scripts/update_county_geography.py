#!/usr/bin/env python3
"""Patch the us-atlas projected map with current Census county equivalents.

Original unaffected polygons and state/nation arcs are preserved. Retired
county shapes remain separate for election records that used their FIPS.
The Census 2025 national county KML supplies official names and new boundaries.
"""
import argparse
import io
import json
import re
import subprocess
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
TOPO=ROOT/'assets/vendor/us-atlas-counties-albers-10m.js'
SOURCE='https://www2.census.gov/geo/tiger/GENZ2025/kml/cb_2025_us_county_5m.zip'
NS={'k':'http://www.opengis.net/kml/2.2'}
PROJECTION_JS="""
import fs from 'node:fs';import vm from 'node:vm';
const c=vm.createContext({});
vm.runInContext(fs.readFileSync('assets/vendor/d3.min.js','utf8'),c);
const project=c.d3.geoAlbersUsa().scale(1300).translate([487.5,305]);
const records=JSON.parse(fs.readFileSync(0,'utf8'));
for(const row of records)row.polygons=row.polygons.map(poly=>poly.map(ring=>ring.map(pt=>{
  const xy=project(pt);if(!xy||!xy.every(Number.isFinite))throw Error('Unprojectable '+row.id);
  return xy;
})));
process.stdout.write(JSON.stringify(records));
"""
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--archive',type=Path);args=parser.parse_args()
    raw=args.archive.read_bytes() if args.archive else urllib.request.urlopen(SOURCE,timeout=90).read()
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        files=[n for n in archive.namelist() if n.endswith('.kml')]
        if len(files)!=1:raise ValueError('Expected one Census county KML')
        root=ET.fromstring(archive.read(files[0]))
    text=TOPO.read_text();top=json.loads(text[text.index('{'):text.rindex('}')+1])
    states={str(g['id']).zfill(2) for g in top['objects']['states']['geometries']}
    current=top['objects']['counties']['geometries']
    old={str(g['id']).zfill(5):g for g in current}
    official={}
    for place in root.findall('.//k:Placemark',NS):
        d={el.get('name'):el.text for el in place.findall('.//k:SimpleData',NS)}
        gid=d.get('GEOID','')
        if not re.fullmatch(r'\d{5}',gid) or gid[:2] not in states:continue
        if gid in official:raise ValueError(f'Duplicate Census FIPS {gid}')
        official[gid]=(d,place)
    if len(official)!=3144:raise ValueError(f'Unexpected domestic county count {len(official)}; review new Census vintage')
    removed=set(old)-set(official);added=set(official)-set(old)
    expected_removed={'02261','09001','09003','09005','09007','09009','09011','09013','09015'}
    expected_added={'02063','02066','09110','09120','09130','09140','09150','09160','09170','09180','09190'}
    if (removed or added) and (removed!=expected_removed or added!=expected_added):
        raise ValueError(f'Unexpected boundary changes: removed={removed}, added={added}')
    legacy=top['objects'].get('legacyCounties',{'type':'GeometryCollection','geometries':[]})
    if removed:
        for gid in sorted(removed):
            geometry=old[gid]
            geometry['properties']['fullName']=geometry['properties']['name']+(' Census Area' if gid=='02261' else ' County')
            legacy['geometries'].append(geometry)
    top['objects']['legacyCounties']=legacy
    new=[]
    for gid,(d,place) in sorted(official.items()):
        if gid in old:
            old[gid]['properties']['fullName']=d['NAMELSAD']
            continue
        polygons=[]
        for polygon in place.findall('.//k:Polygon',NS):
            rings=[]
            for boundary_type in ['outerBoundaryIs','innerBoundaryIs']:
                for ring in polygon.findall('k:'+boundary_type+'/k:LinearRing/k:coordinates',NS):
                    points=[list(map(float,p.split(',')[:2])) for p in ring.text.split()]
                    if len(points)<4 or points[0]!=points[-1]:raise ValueError(f'Invalid ring in {gid}')
                    rings.append(points)
            if rings:polygons.append(rings)
        if not polygons:raise ValueError(f'Missing Census geometry {gid}')
        new.append({'id':gid,'name':d['NAME'],'fullName':d['NAMELSAD'],'polygons':polygons})
    if new:
        projected=json.loads(subprocess.run(['node','--input-type=module','-e',PROJECTION_JS],cwd=ROOT,input=json.dumps(new),text=True,capture_output=True,check=True).stdout)
        scale,translate=top['transform']['scale'],top['transform']['translate']
        for row in projected:
            polygons=[]
            for polygon in row['polygons']:
                rings=[]
                for ring in polygon:
                    pts=[tuple(round((p[i]-translate[i])/scale[i]) for i in range(2)) for p in ring]
                    pts=[p for i,p in enumerate(pts) if i==0 or p!=pts[i-1]]
                    if len(pts)<4 or pts[0]!=pts[-1]:continue
                    arc=[];previous=(0,0)
                    for pt in pts:
                        arc.append([pt[0]-previous[0],pt[1]-previous[1]]);previous=pt
                    rings.append([len(top['arcs'])]);top['arcs'].append(arc)
                if rings:polygons.append(rings)
            if not polygons:raise ValueError(f'No projected polygon for {row["id"]}')
            old[row['id']]={'type':'Polygon' if len(polygons)==1 else 'MultiPolygon','arcs':polygons[0] if len(polygons)==1 else polygons,'id':row['id'],'properties':{'name':row['name'],'fullName':row['fullName']}}
    top['objects']['counties']['geometries']=[old[gid] for gid in old if gid in official]
    if len(top['objects']['counties']['geometries'])!=3144:raise ValueError('Incomplete final topology')
    TOPO.write_text('/* us-atlas@3.0.1 counties-albers-10m (ISC licence, Mike Bostock); revised CT/AK county equivalents and official names: 2025 U.S. Census cartographic boundary files, '+SOURCE+' */\nwindow.US_ATLAS='+json.dumps(top,separators=(',',':'),ensure_ascii=False)+';\n')
    print(f'Current counties: 3144; legacy county polygons: {len(legacy["geometries"])}; replaced {len(removed)} with {len(added)}')
if __name__=='__main__':main()
