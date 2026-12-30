import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../assets/js/map.js',import.meta.url),'utf8');
test('switching FRED series ignores late responses from earlier clicks',async()=>{
 const requests=[],result={isConnected:true,innerHTML:''};
 const buttons=['UNRATE','CPIAUCSL'].map(series=>({dataset:{fredSeries:series},textContent:series,addEventListener:(name,fn)=>buttons.find(b=>b.dataset.fredSeries===series).click=fn}));
 const section={querySelector:()=>result,querySelectorAll:()=>buttons};
 const c=vm.createContext({document:{querySelector:()=>section},esc:String,
  fetchLiveEnvironment:path=>new Promise(resolve=>requests.push({path,resolve})),
  renderFredEconomicLive:(payload,series)=>series});
 vm.runInContext(code.slice(code.indexOf('function wireFredEconomicContext()'),code.indexOf('function renderEpaCountyAirQuality(')),c);
 c.wireFredEconomicContext();
 const a=buttons[0].click(),b=buttons[1].click();
 requests[1].resolve({});await b;requests[0].resolve({});await a;
 assert.equal(result.innerHTML,'CPIAUCSL');
});
test('unrelated snapshot notifications preserve the existing live-source section for unchanged tab and geography',()=>{
 const body=code.slice(code.indexOf('function renderCard()'),code.indexOf('function selectState('));
 assert.match(body,/previousLive/);
 assert.match(body,/replaceWith\(previousLive\)/);
 assert.match(body,/!selectionChanged/);
 assert.match(body,/lastRenderedTab/);
});
