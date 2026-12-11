"""Actual-source Chromium verification, with explicit test-only backend response doubles.
Does not run Flask or external DNS. The browser's localhost navigation is tested first.
"""
from pathlib import Path
import json, os, threading, functools, http.server
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots'/'live-all'; OUT.mkdir(parents=True,exist_ok=True)
report={'method':'offline actual-source Chromium; contract-shaped fetch doubles','checks':[],'errors':[],'screenshots':[],'http_browser_probe':None}

def check(label,ok):
    report['checks'].append({'check':label,'status':'PASS' if ok else 'FAIL'}); print(('PASS' if ok else 'FAIL')+' '+label,flush=True); assert ok,label

def save(p,name,selector=None):
    p.locator('#toast').wait_for(state='hidden',timeout=5000)
    p.wait_for_timeout(100)
    (p.locator(selector) if selector else p).screenshot(path=str(OUT/name));report['screenshots'].append(name)

def mode(p,m):
    p.locator('#environment-button').click();p.locator(f'input[name="environment"][value="{m}"]').check();p.locator('#environment-form button[type="submit"]').click()

def open_page(b,width=1440,height=900):
    p=b.new_page(viewport={'width':width,'height':height},device_scale_factor=1,reduced_motion='reduce');p.set_default_timeout(4500)
    p.on('pageerror',lambda e:report['errors'].append({'kind':'pageerror','message':str(e)}));p.on('console',lambda m:report['errors'].append({'kind':'console','message':m.text}) if m.type=='error' else None)
    p.set_content(build_fixture(mode='live'),wait_until='load');p.locator('#atlas-lab').wait_for(state='attached');return p

def lookup(p,domain,typ=None):
    if p.locator('#lookup-results').is_visible():p.locator('[data-action="new-lookup"]').click()
    if typ:p.locator(f'#lookup-form input[value="{typ}"]').check()
    p.locator('#domain-input').fill(domain);p.locator('.analyze-button').click();p.locator('.result-domain').wait_for()

def nav(p,view):p.locator(f'[data-nav="{view}"]').click()

def fit(p):return p.evaluate('document.documentElement.scrollWidth<=innerWidth && document.body.scrollWidth<=innerWidth')

def geometry(p):
    return p.locator('.constellation-stage').evaluate('''s=>{const r=s.getBoundingClientRect(),ns=[...s.querySelectorAll('.constellation-node')].map(n=>{let b=n.getBoundingClientRect();return {x:b.x-r.x+b.width/2,y:b.y-r.y+b.height/2,rad:b.width/2,w:b.width,h:b.height}});return ns.every((a,i)=>a.w>=44&&a.h>=44&&a.x-a.rad>=-.6&&a.x+a.rad<=r.width+.6&&a.y-a.rad>=-.6&&a.y+a.rad<=r.height+.6&&ns.slice(i+1).every(b=>Math.hypot(a.x-b.x,a.y-b.y)+.6>=a.rad+b.rad))}''')

mock='''()=>{
 window.requests=[];window.caseName='success';window.hold=false;window.waiting=[];window.__injected=false;window.active=0;window.peak=0;
 const values={A:'192.0.2.10',AAAA:'2001:db8::1',MX:'10 mail.example.com',NS:'ns1.example.com',CNAME:'target.example.com',TXT:'<img src=x onerror="window.__injected=true">',SOA:'ns1.example.com hostmaster.example.com (serial=2026010101, refresh=3600, retry=600, expire=86400, minimum=300)'};
 const query=(domain,type)=>({domain,record_type:type,resolver:'192.0.2.53',resolver_source:'system',nameservers:['192.0.2.53'],timeout:5});
 const raw=(domain,type)=>({status:'success',query:query(domain,type),response_time_ms:18.2,ttl:300,record_count:1,records:[{type,value:values[type],ttl:300}],analysis:{status:'success',summary:'Resolver analysis for '+type,notes:['Returned metadata'],ttl_category:'standard',latency_category:'fast'},history_id:100+['A','AAAA','MX','NS','CNAME','TXT','SOA'].indexOf(type)});
 const send=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'Content-Type':'application/json'}});
 window.fetch=async(url,o={})=>{
   let path=String(url),body=JSON.parse(o.body||'{}');requests.push({path,body,signal:o.signal});
   if(path.endsWith('/api/health'))return send({status:'ok',service:'dns-lookup-analyzer'});
   if(path.endsWith('/api/history'))return send({status:'success',count:1,items:[{id:42,domain:'example.com',record_type:'MX',resolver:'192.0.2.53',response_time_ms:18.2,created_at:'2026-01-01T00:00:00+00:00'}]});
   if(path.endsWith('/api/history/42')){let x=raw('example.com','MX');return send({status:'success',item:{id:42,domain:'example.com',record_type:'MX',resolver:'192.0.2.53',status:'success',records:x.records,record_count:1,response_time_ms:18.2,analysis:x.analysis,error:null,created_at:'2026-01-01T00:00:00+00:00'}})}
   if(path.endsWith('/api/compare')){let fail=caseName==='allfail',partial=caseName==='partial',results=[['Google','8.8.8.8'],['Cloudflare','1.1.1.1'],['Quad9','9.9.9.9']].map(([name,resolver],i)=>{let bad=fail||partial&&i===1;return {name,resolver,status:bad?'error':'success',response_time_ms:bad?1:i===2?null:12+i*3,records:bad?[]:raw(body.domain,body.record_type).records,error:bad?{code:'NO_ANSWER',message:'No answer'}:null,record_count:bad?0:1,ttl:bad?null:300}});let n=results.filter(r=>r.status==='success').length;return send({status:n?'success':'error',query:{domain:body.domain,record_type:body.record_type,resolvers:results.map(r=>r.resolver),timeout:5},results,summary:{total_resolvers:3,successful_resolvers:n,failed_resolvers:3-n,consistent_answers:n===3,fastest_resolver:n?'8.8.8.8':null}})}
   let outcome=raw(body.domain,body.record_type);active++;peak=Math.max(peak,active);try { if(hold)return await new Promise(resolve=>waiting.push(()=>resolve(send(outcome)))); await new Promise(r=>setTimeout(r,25)); const mixed={AAAA:'NO_ANSWER',NS:'NXDOMAIN',CNAME:'DNS_ERROR',TXT:'TIMEOUT'};const current=caseName==='mixed'?mixed[body.record_type]:caseName;if(caseName==='network'||caseName==='mixed'&&body.record_type==='SOA')throw new TypeError('offline');
   const codes={NXDOMAIN:404,NO_ANSWER:422,TIMEOUT:504,NO_NAMESERVERS:502,DNS_ERROR:502};if(codes[current])return send({status:'error',query:outcome.query,response_time_ms:15,records:[],error:{code:current,message:current+' test outcome'},message:current+' test outcome',analysis:{status:'error',notes:['Test outcome']},history_id:outcome.history_id},codes[current]);
   if(caseName==='database')return send({status:'error',message:'Failed to save DNS lookup history.'},500);return send(outcome); } finally { active--; }
 };
}'''
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=b.version
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();probe=b.new_page()
    try: report['http_browser_probe']=str(probe.goto(f'http://127.0.0.1:{server.server_port}/',timeout=4000).status)
    except Exception as e:report['http_browser_probe']=str(e)
    finally:probe.close();server.shutdown();server.server_close()
    p=open_page(b);p.evaluate(mock)
    check('live A default, lookup ALL enabled, comparison ALL disabled',p.locator('#lookup-form input:checked').get_attribute('value')=='A' and p.locator('#lookup-form input[value=ALL]').is_enabled() and p.locator('#compare-type option[value=ALL]').is_disabled())
    lookup(p,'example.com','ALL');check('seven single-type requests, max three',p.evaluate('requests.length===7 && new Set(requests.map(r=>r.body.record_type)).size===7 && peak===3 && active===0 && !requests.some(r=>["ALL","ANY"].includes(r.body.record_type))'))
    check('seven returned records and overall elapsed metric',p.locator('.records-table tr.reveal-row').count()==7 and 'OVERALL ELAPSED TIME' in p.locator('.query-metrics').inner_text() and p.locator('.data-source-tag').inner_text()=='LIVE API LOOKUP')
    check('individual durations and no combined history ID',p.locator('.aggregate-outcome').count()==7 and 'No combined history ID exists' in p.locator('.aggregate-summary').inner_text() and all(' ms' in text for text in p.locator('.aggregate-outcome > summary').all_inner_texts()))
    p.locator('.aggregate-outcome > summary').first.click();check('actual per-type history ID and resolver shown','100' in p.locator('.aggregate-outcome').first.inner_text() and '192.0.2.53' in p.locator('.aggregate-outcome').first.inner_text());p.locator('.aggregate-analysis summary').first.click();check('returned analysis shown', 'Resolver analysis for A' in p.locator('.aggregate-analysis pre').first.inner_text());p.locator('.aggregate-outcome > summary').first.click()
    check('untrusted TXT literal and safe',p.locator('.record-value img').count()==0 and not p.evaluate('__injected') and any('<img' in t for t in p.locator('.record-value').all_inner_texts()));save(p,'01-desktop-mocked-all-results.png','#lookup-results')
    p.locator('#analysis-tab').click();check('analysis all seven types and browser elapsed',p.locator('#analysis-panel .availability-row').count()==7 and 'Overall browser elapsed time' in p.locator('#analysis-panel').inner_text());save(p,'02-desktop-mocked-all-analysis.png','#analysis-panel')
    p.locator('#constellation-tab').click();p.locator('.constellation-stage').wait_for();check('combined graph seven groups',p.locator('.constellation-group').count()==7 and geometry(p));save(p,'03-desktop-mocked-all-constellation.png','#constellation-panel')
    p.locator('[data-action=compare-domain]').click();check('compare opens single-type form without request',p.locator('#compare-view').is_visible() and p.locator('#compare-type').input_value()=='A' and p.evaluate('requests.length')==7)
    nav(p,'lookup');p.evaluate("caseName='mixed'");lookup(p,'example.com','ALL');check('partial response retains only two successful records',p.locator('.records-table tr.reveal-row').count()==2 and 'Partial response' in p.locator('.result-subtitle').inner_text());check('partial counts', '2 with records' in p.locator('.aggregate-heading').inner_text() and '1 empty' in p.locator('.aggregate-heading').inner_text() and '4 failed' in p.locator('.aggregate-heading').inner_text());p.locator('.aggregate-outcome > summary').last.click();check('request failure distinguished with missing history','API request failure' in p.locator('.aggregate-outcome').last.inner_text() and 'Not reported' in p.locator('.aggregate-outcome').last.inner_text());p.locator('.aggregate-outcome > summary').last.click()
    p.locator('[data-record-filter=AAAA]').click();check('empty type has no-record state','No records returned.' in p.locator('#records-panel').inner_text());p.locator('[data-record-filter=TXT]').click();check('timeout type preserves message','TIMEOUT test outcome' in p.locator('#records-panel').inner_text());p.locator('[data-record-filter=ALL]').click();save(p,'04-desktop-mocked-partial.png','#lookup-results');p.locator('#constellation-tab').click();check('partial graph has only populated groups',p.locator('.constellation-group').count()==2)
    for case,statusname,expected in [('NO_ANSWER','No records','No records returned.'),('NXDOMAIN','Domain not found','This domain was not found.'),('TIMEOUT','Timed out','The resolver timed out.'),('network','Query failed','The query could not be completed.')]:
      p.evaluate('(x)=>caseName=x',case);lookup(p,'example.com','ALL');check('aggregate '+case+' no fabricated answers or demo fallback',statusname in p.locator('.result-subtitle').inner_text() and expected in p.locator('#records-panel').inner_text() and p.locator('.records-table tr.reveal-row').count()==0 and p.locator('#environment-label').inner_text()=='Live API mode')
    p.locator('[data-action=new-lookup]').click();p.evaluate("caseName='success';hold=true;requests=[];waiting=[];peak=0");p.locator('#lookup-form input[value=ALL]').check();p.locator('#domain-input').fill('example.com');p.locator('.analyze-button').click();p.wait_for_function('waiting.length===3');check('pending motion and busy form',p.locator('#lookup-home').get_attribute('data-lookup-state')=='pending' and p.locator('#lookup-form').get_attribute('aria-busy')=='true');p.locator('#lookup-form').evaluate("f=>f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))");check('repeat submit blocked',p.evaluate('requests.length')==3)
    nav(p,'learn');check('navigation clears motion and aborts active children',p.locator('#lookup-home').get_attribute('data-lookup-state')=='idle' and p.locator('#learn-view').is_visible() and p.evaluate('requests.every(r=>r.signal.aborted)'));p.evaluate('waiting.forEach(f=>f());hold=false');p.wait_for_timeout(100);check('late response cannot dispatch queued types or overwrite view',p.evaluate('requests.length')==3 and p.locator('#lookup-results').is_hidden() and p.locator('#learn-view').is_visible());nav(p,'lookup');lookup(p,'example.com','A');check('single retry after cancellation',p.locator('.records-table tr.reveal-row').count()==1 and p.locator('.aggregate-summary').count()==0)
    mode(p,'demo');req=p.evaluate('requests.length');lookup(p,'seven.atlas.test','ALL');check('demo ALL remains offline',p.locator('.data-source-tag').inner_text()=='DEMONSTRATION DATA' and p.locator('.records-table tr.reveal-row').count()==12 and p.evaluate('requests.length')==req);p.close()
    for w in (320,390,768,1024,1440):
      q=open_page(b,w,768 if w==1024 else 844 if w<700 else 900);q.evaluate(mock);check(f'{w}px home fits',fit(q));lookup(q,'example.com','ALL');check(f'{w}px live ALL results fit',fit(q) and q.locator('.aggregate-outcome').count()==7);q.locator('.aggregate-outcome > summary').first.click();q.locator('.aggregate-analysis summary').first.click();check(f'{w}px expanded metadata fits',fit(q));q.locator('.aggregate-outcome > summary').first.click()
      if w==390:save(q,'05-mobile-mocked-all-results.png','#lookup-results')
      q.locator('#constellation-tab').click();q.locator('.constellation-stage').wait_for();check(f'{w}px seven-group geometry and fit',geometry(q) and fit(q) and q.locator('.constellation-group').count()==7)
      if w==390:save(q,'06-mobile-mocked-all-constellation.png','#constellation-panel')
      q.close()
    b.close();check('no console errors or page exceptions',not report['errors'])
finally:
    (OUT/'browser-verification.json').write_text(json.dumps(report,indent=2)+'\n')
