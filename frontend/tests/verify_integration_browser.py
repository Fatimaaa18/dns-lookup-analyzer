"""Actual-source Chromium verification, with explicit test-only backend response doubles.
Does not run Flask or external DNS. The browser's localhost navigation is tested first.
"""
from pathlib import Path
import json, os, threading, functools, http.server
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots'/'live-all'/'previous-regression'; OUT.mkdir(parents=True,exist_ok=True)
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
 window.requests=[];window.caseName='success';window.hold=false;window.waiting=[];window.__injected=false;
 const values={A:'192.0.2.10',AAAA:'2001:db8::1',MX:'10 mail.example.com',NS:'ns1.example.com',CNAME:'target.example.com',TXT:'<img src=x onerror="window.__injected=true">',SOA:'ns1.example.com hostmaster.example.com (serial=2026010101, refresh=3600, retry=600, expire=86400, minimum=300)'};
 const query=(domain,type)=>({domain,record_type:type,resolver:'192.0.2.53',resolver_source:'system',nameservers:['192.0.2.53'],timeout:5});
 const raw=(domain,type)=>({status:'success',query:query(domain,type),response_time_ms:18.2,ttl:300,record_count:1,records:[{type,value:values[type],ttl:300}],analysis:{status:'success',summary:'Resolver analysis for '+type,notes:['Returned metadata'],ttl_category:'standard',latency_category:'fast'},history_id:42});
 const send=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'Content-Type':'application/json'}});
 window.fetch=async(url,o={})=>{
   let path=String(url),body=JSON.parse(o.body||'{}');requests.push({path,body});
   if(path.endsWith('/api/health'))return send({status:'ok',service:'dns-lookup-analyzer'});
   if(path.endsWith('/api/history'))return send({status:'success',count:1,items:[{id:42,domain:'example.com',record_type:'MX',resolver:'192.0.2.53',response_time_ms:18.2,created_at:'2026-01-01T00:00:00+00:00'}]});
   if(path.endsWith('/api/history/42')){let x=raw('example.com','MX');return send({status:'success',item:{id:42,domain:'example.com',record_type:'MX',resolver:'192.0.2.53',status:'success',records:x.records,record_count:1,response_time_ms:18.2,analysis:x.analysis,error:null,created_at:'2026-01-01T00:00:00+00:00'}})}
   if(path.endsWith('/api/compare')){let fail=caseName==='allfail',partial=caseName==='partial',results=[['Google','8.8.8.8'],['Cloudflare','1.1.1.1'],['Quad9','9.9.9.9']].map(([name,resolver],i)=>{let bad=fail||partial&&i===1;return {name,resolver,status:bad?'error':'success',response_time_ms:bad?1:i===2?null:12+i*3,records:bad?[]:raw(body.domain,body.record_type).records,error:bad?{code:'NO_ANSWER',message:'No answer'}:null,record_count:bad?0:1,ttl:bad?null:300}});let n=results.filter(r=>r.status==='success').length;return send({status:n?'success':'error',query:{domain:body.domain,record_type:body.record_type,resolvers:results.map(r=>r.resolver),timeout:5},results,summary:{total_resolvers:3,successful_resolvers:n,failed_resolvers:3-n,consistent_answers:n===3,fastest_resolver:n?'8.8.8.8':null}})}
   let outcome=raw(body.domain,body.record_type);if(hold)return await new Promise(resolve=>waiting.push(()=>resolve(send(outcome))));
   const codes={NXDOMAIN:404,NO_ANSWER:422,TIMEOUT:504,NO_NAMESERVERS:502,DNS_ERROR:502};if(codes[caseName])return send({status:'error',query:outcome.query,response_time_ms:15,records:[],error:{code:caseName,message:caseName+' test outcome'},message:caseName+' test outcome',analysis:{status:'error',notes:['Test outcome']},history_id:43},codes[caseName]);
   if(caseName==='database')return send({status:'error',message:'Failed to save DNS lookup history.'},500);return send(outcome);
 };
}'''
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=b.version
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();probe=b.new_page()
    try:response=probe.goto(f'http://127.0.0.1:{server.server_port}/',timeout=4000);report['http_browser_probe']=str(response.status)
    except Exception as e:report['http_browser_probe']=str(e)
    finally:probe.close();server.shutdown();server.server_close()
    p=open_page(b);p.evaluate(mock)
    check('live default A, lookup ALL enabled, comparison ALL disabled',p.locator('#environment-label').inner_text()=='Live API mode' and p.locator('#lookup-form input:checked').get_attribute('value')=='A' and p.locator('#lookup-form input[value=ALL]').is_enabled() and p.locator('#compare-type option[value=ALL]').is_disabled())
    save(p,'01-desktop-live-home.png')
    p.locator('#environment-button').click();p.locator('#test-connection').click();p.locator('#connection-status').filter(has_text='reachable').wait_for();check('mocked health reachability',p.locator('#connection-status').is_visible());p.locator('#close-environment').click()
    for typ in ['A','AAAA','MX','NS','TXT','CNAME','SOA']:
      lookup(p,'example.com',typ);check('contract-shaped lookup '+typ,p.locator('.records-table tr.reveal-row').count()==1 and p.locator('.data-source-tag').inner_text()=='LIVE API RESPONSE' and p.evaluate('requests.at(-1).body.record_type')==typ and p.locator('#lookup-form input[value=ALL]').is_enabled())
      if typ=='TXT':check('untrusted TXT rendered as text',p.locator('.record-value').inner_text().startswith('<img') and p.locator('.record-value img').count()==0 and not p.evaluate('__injected'))
      if typ=='MX':p.locator('[data-expand-record]').click();check('MX preference appears once and owner not reported','10 mail.example.com' in p.locator('.record-value').inner_text() and '10 10' not in p.locator('.record-value').inner_text() and 'Not reported' in p.locator('.record-detail').inner_text());save(p,'02-mocked-mx.png')
      if typ=='SOA':p.locator('[data-expand-record]').click();check('SOA fields rendered',all(s.lower() in p.locator('.record-detail').inner_text().lower() for s in ['Serial','2026010101','Refresh (s)','Retry (s)','Expire (s)','Minimum (s)']));save(p,'03-mocked-soa.png', '#lookup-results');p.locator('#analysis-tab').click();check('SOA availability, TTL and backend analysis', 'SOA' in p.locator('#analysis-panel').inner_text() and 'Resolver analysis for SOA' in p.locator('#analysis-panel').inner_text())
    for code,expected in [('NXDOMAIN','This domain was not found.'),('NO_ANSWER','No records returned.'),('TIMEOUT','The resolver timed out.'),('NO_NAMESERVERS','The query could not be completed.'),('DNS_ERROR','The query could not be completed.')]:
      p.evaluate('(x)=>caseName=x',code);lookup(p,'example.com','A');check('structured mocked '+code,expected in p.locator('#records-panel').inner_text() and code in p.locator('#lookup-results').inner_text());
      if code=='NO_ANSWER':save(p,'04-mocked-no-answer.png')
    p.evaluate("caseName='database'");p.locator('[data-action=new-lookup]').click();p.locator('#domain-input').fill('example.com');p.locator('.analyze-button').click();p.locator('#lookup-error').wait_for();check('HTTP 500 stays transport error and live mode','Failed to save' in p.locator('#lookup-error').inner_text() and p.locator('#lookup-results').is_hidden() and p.locator('#environment-label').inner_text()=='Live API mode')
    nav(p,'compare');p.locator('#compare-domain').fill('example.com');p.locator('#compare-type').select_option('MX')
    for name in ['success','partial','allfail']:
      p.evaluate('(x)=>caseName=x',name);p.locator('#compare-form button[type=submit]').click();p.locator('.comparison-summary').wait_for();winners=p.locator('.comparison-row.is-fastest');check('comparison '+name,winners.count()==(0 if name=='allfail' else 1) and (name=='allfail' or 'Google' in winners.inner_text()) and ('Consistency not confirmed' in p.locator('.comparison-summary').inner_text() if name!='success' else 'consistent answer' in p.locator('.comparison-summary').inner_text()));
      if name=='partial':save(p,'05-mocked-partial-compare.png')
    nav(p,'history');p.locator('.history-table').wait_for();check('history summary unknown, no invented count','Not reported' in p.locator('.history-table').inner_text() and '—' in p.locator('.history-table').inner_text());save(p,'06-mocked-history.png');p.locator('#history-status').select_option('success');check('unknown entries do not match success',p.locator('.history-table').count()==0);p.locator('#history-status').select_option('unknown');p.locator('[data-history-index]').click();p.locator('.result-domain').wait_for();check('saved detail correctly unwrapped','10 mail.example.com' in p.locator('.record-value').inner_text())
    p.locator('[data-action=new-lookup]').click();p.evaluate("caseName='success';hold=true");p.locator('#domain-input').fill('example.com');p.locator('.analyze-button').click();p.locator('#lookup-form[aria-busy=true]').wait_for();nav(p,'learn');p.evaluate('waiting[0]()');p.wait_for_timeout(150);check('cancelled lookup cannot overwrite navigation',p.locator('#learn-view').is_visible() and p.locator('#lookup-results').is_hidden());p.evaluate('hold=false');p.locator('[data-learn-stage="4"]').click();check('learn stage retained',p.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true');p.locator('.ttl-lab-jump').click();p.locator('[data-ttl-query]').click();p.locator('[data-ttl-query]').click();check('Atlas Lab cache hit and miss retained',p.locator('[data-ttl-hits]').inner_text()=='1' and p.locator('[data-ttl-misses]').inner_text()=='1')
    p.keyboard.press('Control+k');p.locator('#command-search').fill('focus domain');p.keyboard.press('Enter');check('command palette navigation retained',p.locator('#lookup-home').is_visible() and p.locator('#domain-input').evaluate('(e)=>e===document.activeElement'))
    mode(p,'demo');check('demo restores ALL and makes no lookup automatically',p.locator('#lookup-form input:checked').get_attribute('value')=='ALL' and p.locator('#lookup-form input[value=ALL]').is_enabled());req=p.evaluate('requests.length');lookup(p,'seven.atlas.test','ALL');check('demo seven types and no API request',p.locator('.records-table tr.reveal-row').count()==12 and p.evaluate('requests.length')==req and p.locator('.data-source-tag').inner_text()=='DEMONSTRATION DATA');p.locator('#constellation-tab').click();p.locator('.constellation-stage').wait_for();check('seven desktop constellation hubs',p.locator('.constellation-group').count()==7 and geometry(p));save(p,'07-desktop-demo-seven-constellation.png','#lookup-results');p.locator('[data-constellation-node="g-SOA"]').click();p.locator('[data-constellation-node="r-11"]').click();check('SOA inspector data', 'serial' in p.locator('.constellation-record-detail').inner_text().lower());mode(p,'live');check('switch back resets live A',p.locator('#lookup-form input:checked').get_attribute('value')=='A' and p.locator('#lookup-form input[value=ALL]').is_enabled());p.close()
    for w in (320,390,768,1024,1440):
      q=open_page(b,w,768 if w==1024 else 844 if w<700 else 900);check(f'{w}px live home fit',fit(q));
      if w==390:save(q,'08-mobile-live-home.png')
      mode(q,'demo');lookup(q,'seven.atlas.test','ALL');check(f'{w}px demo results fit',fit(q));q.locator('#constellation-tab').click();q.locator('.constellation-stage').wait_for();check(f'{w}px seven-group constellation geometry',geometry(q) and fit(q) and q.locator('.constellation-group').count()==7)
      if w==390:save(q,'09-mobile-demo-seven-constellation.png','#lookup-results')
      q.close()
    b.close()
    check('no console errors or page exceptions',not report['errors'])
finally:
    (OUT/'browser-verification.json').write_text(json.dumps(report,indent=2)+'\n')
