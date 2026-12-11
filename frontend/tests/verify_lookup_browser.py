"""Phase 03 browser acceptance. Chromium renders actual source via offline fixture.
The fetch doubles below model network settlement, not live DNS. Test-only delay
and timeout settings are not included in the runtime or static build.
"""
from pathlib import Path
import json, os, time
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/cinematic-search'; OUT.mkdir(parents=True,exist_ok=True)
PART=os.getenv('ATLAS_VERIFY_PART','core')
WIDTHS=[int(w) for w in os.getenv('ATLAS_VERIFY_WIDTHS','320,390,768,1024,1440').split(',')]
report={'method':'offline Chromium fixture with actual HTML/CSS/JS/assets; controlled fetch doubles only','part':PART,'checks':[],'errors':[],'layouts':[],'screenshots':[]}
fixture=build_fixture()

def check(ok,label,details=None):
    report['checks'].append({'check':label,'status':'PASS' if ok else 'FAIL','details':details})
    print('PASS' if ok else 'FAIL',label, details if details is not None else '',flush=True)
    if not ok: raise AssertionError(label)

def setup(browser,width=1440,height=900,reduced='no-preference'):
    page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,reduced_motion=reduced)
    page.on('pageerror',lambda e:report['errors'].append({'kind':'pageerror','message':str(e)}))
    page.on('console',lambda m:report['errors'].append({'kind':'console','message':m.text}) if m.type=='error' else None)
    page.set_content(fixture,wait_until='load');page.wait_for_timeout(180 if reduced=='reduce' else 1150)
    return page

def state(p):return p.locator('#lookup-home').get_attribute('data-lookup-state')
def outcome(p):return p.locator('#lookup-home').get_attribute('data-lookup-outcome')
def busy(p):return p.locator('#lookup-form').get_attribute('aria-busy')=='true'
def energy(p):return float(p.locator('#network-sphere').get_attribute('data-lookup-energy') or 0)
def ready(p):return p.locator('#domain-input').is_enabled() and not busy(p) and state(p)=='idle' and p.locator('#lookup-pending-caption').is_hidden()
def fill(p,domain):p.locator('#domain-input').fill(domain)
def submit(p,domain,keyboard=False):
    fill(p,domain)
    if keyboard:p.locator('#domain-input').press('Enter')
    else:p.locator('#lookup-form button[type="submit"]').click()
def wait_result(p):p.locator('#lookup-results h1').wait_for(state='visible')
def new(p):p.locator('[data-action="new-lookup"]').click()
def mode(p,live=True):
    p.locator('#environment-button').click();p.locator('input[name="environment"][value="'+('live' if live else 'demo')+'"]').check();p.locator('#environment-form button[type="submit"]').click()
def save(p,name,element=None):
    if element: p.locator(element).screenshot(path=str(OUT/name),animations='allow')
    else: p.screenshot(path=str(OUT/name),animations='allow')
    report['screenshots'].append(name)
def spinner_fits(p):
    return p.locator('.analyze-button').evaluate('''b=>{const a=b.getBoundingClientRect(),s=b.querySelector('.button-spinner').getBoundingClientRect(),l=b.querySelector('.submit-label').getBoundingClientRect();return s.width>=11&&s.left>=a.left&&s.right<=a.right+.5&&l.left>=a.left&&l.right<=a.right+.5}''')
def overflow(p):return p.evaluate('document.documentElement.scrollWidth<=innerWidth && document.body.scrollWidth<=innerWidth')
def result_payload(domain='fixture.test'):
    return {'domain':domain,'record_type':'ALL','status':'success','records':[{'type':'A','name':domain,'value':'192.0.2.42','ttl':300},{'type':'TXT','name':domain,'value':'v=spf1 -all','ttl':60}],'resolver':{'name':'Browser test fixture'},'duration_ms':12}
def install_fetch(p):
    p.evaluate('''()=>{window.mockRequests=[]; window.mockIgnoreAbort=false; window.fetch=(url,options)=>new Promise((resolve,reject)=>{
      const entry={url,body:JSON.parse(options.body||'{}'),signal:options.signal,resolve,reject,aborted:false}; window.mockRequests.push(entry);
      options.signal?.addEventListener('abort',()=>{entry.aborted=true;if(!window.mockIgnoreAbort)reject(new DOMException('Cancelled','AbortError'));},{once:true});
    });}''')
def count(p):return p.evaluate('mockRequests.length')
def resolve(p,i,data=None):p.evaluate('''([i,data])=>mockRequests[i].resolve(new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}}))''',[i,data or result_payload()])
def reject(p,i):p.evaluate('(i)=>mockRequests[i].reject(new TypeError("Simulated offline network"))',i)
def geometry(p):
    return p.locator('.constellation-stage').evaluate('''s=>{let b=s.getBoundingClientRect(),ns=[...s.querySelectorAll('.constellation-node')].map(e=>{let r=e.getBoundingClientRect();return{x:r.x-b.x+r.width/2,y:r.y-b.y+r.height/2,r:r.width/2,w:r.width,h:r.height}});let overlaps=0,outside=0;for(let i=0;i<ns.length;i++){let a=ns[i];if(a.x-a.r<-.5||a.y-a.r<-.5||a.x+a.r>b.width+.5||a.y+a.r>b.height+.5||a.w<44||a.h<44)outside++;for(let j=i+1;j<ns.length;j++){let z=ns[j];if(Math.hypot(a.x-z.x,a.y-z.y)+.5<a.r+z.r)overlaps++}}return{width:b.width,height:b.height,layout:s.dataset.layout,nodes:ns.length,overlaps,outside}}''')

def graph_test(p,width):
    p.locator('#constellation-tab').click(); p.locator('.constellation-stage').wait_for();p.wait_for_timeout(150)
    g=geometry(p);check(not g['overlaps'] and not g['outside'] and overflow(p),f'{width}px constellation overview: no overlap, clipping or overflow',g)
    if g['layout']=='compact':p.locator('[data-constellation-node="g-TXT"]').click()
    p.locator('[data-constellation-node="r-10"]').click();g2=geometry(p)
    expected=p.evaluate("__modules.fixtures.demoLookup('atlas.test','ALL').records[10].value")
    inspector=p.locator('.constellation-record-detail').inner_text()
    check(expected in inspector and not g2['overlaps'] and not g2['outside'] and overflow(p),f'{width}px selected TXT: exact returned value and usable geometry',g2)
    return g,g2

try:
  with sync_playwright() as playwright:
    browser=playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=browser.version
    if PART=='core':
      p=setup(browser);save(p,'01-desktop-idle.png')
      check(state(p)=='idle' and energy(p)==0 and p.locator('#network-sphere').get_attribute('data-motion-state')=='running','idle preserves sphere loop without lookup energy')
      # Validation and fast sample. Do not wait for decorative animation before results.
      submit(p,'not a domain',True);check(p.locator('#lookup-error').is_visible() and state(p)=='idle' and not busy(p),'invalid keyboard submission does not start motion')
      submit(p,'atlas.test',True);wait_result(p)
      check(p.locator('.result-domain').inner_text()=='atlas.test' and outcome(p)=='response' and state(p)=='idle' and energy(p)==0,'fast demo response settles without a forced loading duration')
      check(p.locator('.records-table .reveal-row').count()==11 and p.locator('#lookup-results .data-source-tag').inner_text()=='DEMONSTRATION DATA','demo result count and label retained')
      check(p.evaluate('document.activeElement.classList.contains("result-domain")'),'keyboard focus moves to result heading')
      p.wait_for_timeout(320);save(p,'03-desktop-demo-results.png');graph_test(p,1440);save(p,'04-desktop-constellation.png','.constellation-layout')
      p.locator('[data-constellation-action="table"]').click();check(p.locator('#records-panel').is_visible() and p.locator('.records-table .reveal-row').count()==11,'table alternative returns all original records')
      for domain in ['empty.test','missing.test','timeout.test','failure.test']:
        new(p);submit(p,domain);wait_result(p)
        expected='response' if domain=='empty.test' else 'failed'
        check(outcome(p)==expected and state(p)=='idle' and energy(p)==0 and p.locator('#records-panel .empty-state').is_visible(),f'{domain} distinct returned status, no pending motion')
      new(p);mode(p);p.locator('#toast').wait_for(state='hidden');install_fetch(p);submit(p,'fixture.test')
      p.wait_for_function('window.mockRequests.length===1');check(state(p)=='pending' and busy(p) and p.locator('#lookup-pending-caption').inner_text()=='Awaiting API response…','slow request shows true pending state and clear label')
      check(p.locator('#lookup-form button[type=submit]').is_disabled(),'pending submit disabled')
      p.evaluate('document.querySelector("#lookup-form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))')
      check(count(p)==1,'repeated synthetic submission does not send a second request')
      p.wait_for_function('Number(document.querySelector("#network-sphere").dataset.lookupEnergy)>.35',timeout=6000)
      check(p.locator('#network-sphere').get_attribute('data-motion-state')=='running','slow request ramps existing sphere loop',energy(p));save(p,'02-desktop-pending-simulated.png')
      resolve(p,0);wait_result(p);check(state(p)=='idle' and energy(p)==0 and outcome(p)=='response' and p.locator('.record-value').first.inner_text()=='192.0.2.42','simulated live response settles and shows exact API data')
      check(p.locator('#lookup-results .data-source-tag').inner_text()=='LIVE API RESPONSE','live response never replaced by sample data')
      new(p);submit(p,'fixture.test');reject(p,1);p.locator('#lookup-error').wait_for(state='visible')
      check(ready(p) and outcome(p)=='failed' and 'could not be reached' in p.locator('#lookup-error').inner_text(),'network rejection clears motion and leaves retry enabled');save(p,'05-desktop-network-error-simulated.png')
      check(p.locator('#environment-label').inner_text()=='Live API mode' and p.locator('#lookup-results').is_hidden(),'network failure does not substitute sample results')
      # The real ApiService timeout uses the configured value, overridden only in this fixture.
      p.evaluate('window.DNS_ATLAS_CONFIG={...window.DNS_ATLAS_CONFIG,requestTimeoutMs:220}')
      submit(p,'fixture.test');p.wait_for_function('mockRequests.length===3');p.locator('#lookup-error').wait_for(state='visible')
      check(ready(p) and outcome(p)=='failed' and 'did not respond in time' in p.locator('#lookup-error').inner_text() and p.evaluate('mockRequests[2].aborted'),'actual adapter timeout aborts fetch and clears pending motion')
      p.evaluate('window.DNS_ATLAS_CONFIG={...window.DNS_ATLAS_CONFIG,requestTimeoutMs:10000};window.mockIgnoreAbort=true')
      submit(p,'old.test');p.wait_for_function('mockRequests.length===4');p.locator('[data-nav="learn"]').click()
      check(p.locator('#learn-view').is_visible() and ready(p) and outcome(p)=='cancelled' and p.evaluate('mockRequests[3].aborted'),'navigation cancels pending and unlocks hidden form synchronously')
      p.locator('[data-nav="lookup"]').click();submit(p,'new.test');p.wait_for_function('mockRequests.length===5');resolve(p,3,result_payload('old.test'));p.wait_for_timeout(100)
      check(state(p)=='pending' and busy(p) and p.locator('#lookup-results').is_hidden(),'late aborted response cannot render or unlock the newer request')
      resolve(p,4,result_payload('new.test'));wait_result(p);check(p.locator('.result-domain').inner_text()=='new.test' and state(p)=='idle','newer request alone owns result transition')
      new(p);submit(p,'cancel.test');p.wait_for_function('mockRequests.length===6');mode(p,False)
      check(ready(p) and outcome(p)=='cancelled' and p.evaluate('mockRequests[5].aborted'),'changing API mode cancels pending and restores controls')
      resolve(p,5,result_payload('cancel.test'));p.wait_for_timeout(80);check(p.locator('#lookup-results').is_hidden() and state(p)=='idle','late completion after mode change ignored')
      submit(p,'atlas.test');wait_result(p);check(p.locator('.result-domain').inner_text()=='atlas.test' and p.locator('#lookup-results .data-source-tag').inner_text()=='DEMONSTRATION DATA','retry after cancellation works in demo mode')
      p.close()
    elif PART=='responsive':
      for width in WIDTHS:
        height=768 if width==1024 else 844 if width<700 else 900
        p=setup(browser,width,height);check(overflow(p),f'{width}px homepage: no horizontal overflow')
        if width==1024:check(p.locator('#lookup-form').evaluate('(e)=>e.getBoundingClientRect().bottom<=innerHeight'), '1024x768 lookup form fully visible')
        mode(p);
        if width==390:p.locator('#toast').wait_for(state='hidden')
        install_fetch(p);submit(p,'fixture.test');p.wait_for_function('mockRequests.length===1')
        check(busy(p) and overflow(p) and p.locator('#lookup-pending-caption').is_visible() and spinner_fits(p),f'{width}px pending state: spinner, label, controls and caption fit')
        if width==390:save(p,'06-mobile-pending-simulated.png')
        reject(p,0);p.locator('#lookup-error').wait_for(state='visible');check(ready(p) and overflow(p),f'{width}px failure: retry usable, no overflow')
        mode(p,False);submit(p,'atlas.test');wait_result(p);check(overflow(p) and p.locator('.records-table .reveal-row').count()==11,f'{width}px demo results: all records fit')
        p.wait_for_timeout(250);g,g2=graph_test(p,width)
        if width==390:
            p.locator('#toast').wait_for(state='hidden');save(p,'07-mobile-selected-constellation.png','.constellation-layout')
        report['layouts'].append({'width':width,'viewport_height':height,'overview':g,'selected':g2})
        p.close()
    elif PART=='motion':
      p=setup(browser,1024,768,'reduce');mode(p);install_fetch(p);submit(p,'fixture.test',True);p.wait_for_function('mockRequests.length===1')
      check(state(p)=='pending' and busy(p) and energy(p)==0 and p.locator('#network-sphere').get_attribute('data-motion-state')=='reduced','reduced-motion emulation keeps canvas static but loading state active')
      check(p.locator('.lookup-core').evaluate('(e)=>getComputedStyle(e,"::after").animationName')=='none' and p.locator('.sphere-stage').evaluate('(e)=>getComputedStyle(e,"::after").animationName')=='none' and p.locator('#lookup-form .button-spinner').evaluate('(e)=>getComputedStyle(e).animationName')=='none','reduced motion disables sweep, atmospheric pulse and spinner rotation');save(p,'08-reduced-motion-pending.png')
      resolve(p,0);wait_result(p);check(p.locator('#lookup-results').evaluate('(e)=>e.getAnimations({subtree:true}).length')==0 and p.evaluate('document.activeElement.classList.contains("result-domain")'),'reduced-motion results arrive without entrance animation and retain focus')
      new(p);p.emulate_media(reduced_motion='no-preference');p.wait_for_function('document.querySelector("#network-sphere").dataset.motionState==="running"');submit(p,'fixture.test');p.wait_for_function('mockRequests.length===2');p.wait_for_function('Number(document.querySelector("#network-sphere").dataset.lookupEnergy)>.35',timeout=6000)
      p.locator('#sphere-motion').click();check(p.locator('#network-sphere').get_attribute('data-motion-state')=='paused' and energy(p)==0,'manual pause interrupts pending convergence')
      p.locator('#sphere-motion').click();p.wait_for_function('document.querySelector("#network-sphere").dataset.motionState==="running"');p.emulate_media(reduced_motion='reduce');p.wait_for_function('document.querySelector("#network-sphere").dataset.motionState==="reduced"',timeout=3000);check(p.locator('#network-sphere').get_attribute('data-motion-state')=='reduced' and energy(p)==0 and busy(p),'preference change interrupts animation but not network request (awaited media change event)')
      reject(p,1);p.locator('#lookup-error').wait_for(state='visible');check(ready(p),'pending reduced-motion failure restores form');p.close()
    browser.close()
    check(not report['errors'],'zero application console errors or page exceptions',report['errors'])
finally:
  name='browser-'+PART+('-'+'-'.join(map(str,WIDTHS)) if PART=='responsive' else '')+'.json'
  (OUT/name).write_text(json.dumps(report,indent=2)); print('TOTAL',len(report['checks']),'checks;',sum(x['status']=='PASS' for x in report['checks']),'passed',flush=True)
