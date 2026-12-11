"""Atlas Lab verification with Chromium. Prefer normal HTTP, use the offline
fixture only if local navigation is blocked. No external network/DNS queries.
Requires Python Playwright and local Chromium (development only).
"""
from pathlib import Path
import os, json, math, time
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/atlas-lab'; OUT.mkdir(exist_ok=True,parents=True)
PART=os.environ.get('ATLAS_VERIFY_PART','all')
URL=os.environ.get('ATLAS_VERIFY_URL','http://127.0.0.1:8083/')
WIDTHS=[int(x) for x in os.environ.get('ATLAS_VERIFY_WIDTHS','320,390,768,1024,1440').split(',')]
REPORT=OUT/('browser-'+PART+'.json')
report={'method':None,'browser':None,'http_attempt':None,'checks':[],'errors':[],'layouts':[],'screenshots':[]}
fixture=None

def flush():REPORT.write_text(json.dumps(report,indent=2)+'\n')
def check(condition,name,detail=None):
    report['checks'].append({'check':name,'status':'PASS' if condition else 'FAIL','detail':detail});flush()
    print('PASS' if condition else 'FAIL',name,flush=True)
    assert condition,name

def open_page(browser,width=1440,height=1000,**kwargs):
    p=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,**kwargs)
    p.on('pageerror',lambda err:report['errors'].append({'kind':'pageerror','message':str(err)}))
    p.on('console',lambda msg:report['errors'].append({'kind':'console','message':msg.text}) if msg.type=='error' else None)
    # Avoid external web fonts in deterministic verification, even when HTTP works.
    if report['method']=='HTTP browser modules':
        p.route('https://fonts.googleapis.com/**',lambda route:route.fulfill(status=200,content_type='text/css',body=''))
        p.route('https://fonts.gstatic.com/**',lambda route:route.abort())
        p.goto(URL,wait_until='load')
    else:p.set_content(fixture,wait_until='load')
    p.locator('#atlas-lab').wait_for(state='attached');return p

def nav(p,view):p.locator(f'[data-nav="{view}"]').click()
def lab(p):return p.locator('#atlas-lab')
def field(p,key):return p.locator(f'[data-ttl-{key}]').inner_text()
def state(p):return lab(p).get_attribute('data-cache-state')
def clock(p):return lab(p).get_attribute('data-clock')
def sampling(p):return lab(p).get_attribute('data-sampling')
def number(p,key):return float(field(p,key).replace(',','').replace(' s','').replace('%',''))
def query(p):p.locator('[data-ttl-query]').click()
def set_ttl(p,n):p.locator('#ttl-lab-initial').fill(str(n));p.locator('[data-ttl-config] button').click()
def advance(p,n):p.locator('#ttl-lab-step').fill(str(n));p.locator('[data-ttl-advance] button').click()
def reset(p):p.locator('[data-ttl-reset]').click()
def play(p):p.locator('[data-ttl-play]').click()
def save(p,name,selector='#atlas-lab'):
    p.wait_for_timeout(250);p.locator(selector).screenshot(path=str(OUT/name),animations='allow');report['screenshots'].append(name);flush()
def open_lab(p):nav(p,'learn');p.locator('.ttl-lab-jump').click();lab(p).wait_for(state='visible')
def lookup(p,domain='atlas.test'):
    nav(p,'lookup')
    if p.locator('#lookup-results').is_visible():p.locator('[data-action="new-lookup"]').click()
    p.locator('#domain-input').fill(domain);p.locator('.analyze-button').click();p.locator('.result-domain').wait_for()
def overflow(p):return p.evaluate('''()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth})''')
def geometry(p):return lab(p).evaluate('''el=>{const section=el.getBoundingClientRect();const controls=[...el.querySelectorAll('button,input')].map(n=>{let b=n.getBoundingClientRect();return {label:n.textContent.trim()||n.id,w:b.width,h:b.height,l:b.left,r:b.right};});const bad=controls.filter(x=>x.h<44-.5||x.l<section.left-.5||x.r>section.right+.5);return {width:section.width,bad,viewport:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,forms:[...el.querySelectorAll('.ttl-lab-form-row')].map(n=>({scroll:n.scrollWidth,width:n.clientWidth})),dial:el.querySelector('.ttl-lab-dial').getBoundingClientRect().width};}''')
def geometry_ok(g):return not g['bad'] and g['scroll']<=g['viewport'] and g['body']<=g['viewport'] and all(r['scroll']<=r['width']+1 for r in g['forms'])

try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=browser.version
    probe=browser.new_page();probe.route('https://fonts.googleapis.com/**',lambda route:route.fulfill(status=200,content_type='text/css',body=''))
    try:
        response=probe.goto(URL,wait_until='domcontentloaded',timeout=8000);probe.locator('#atlas-lab').wait_for(state='attached',timeout=3000)
        report['method']='HTTP browser modules';report['http_attempt']=f'HTTP {response.status}, native module loading confirmed'
    except Exception as err:
        report['method']='Offline Chromium fixture (actual source embedded, original module scopes retained)';report['http_attempt']=str(err);fixture=build_fixture()
    probe.close();flush();print(report['method'],flush=True)
    if PART in ('all','core'):
        p=open_page(browser);open_lab(p)
        check(p.locator('#ttl-lab-title').evaluate('(e)=>e===document.activeElement'),'Learn shortcut focuses the Atlas Lab heading')
        check(p.locator('[data-nav]').count()==4 and p.locator('[data-learn-stage]').count()==5,'main navigation and original resolution lesson unchanged')
        check(state(p)=='empty' and clock(p)=='paused' and sampling(p)=='inactive' and number(p,'remaining-visual')==0 and field(p,'empty-log').startswith('No events'),'initial cold-cache state is paused, empty and labeled')
        check('Educational simulation' in lab(p).inner_text() and 'not an actual DNS lookup' in lab(p).inner_text(),'simulation and real-resolver limitations clearly disclosed')
        # No DNS/API calls or storage from the laboratory.
        p.evaluate('''()=>{window.__labFetches=0;const f=window.fetch;window.fetch=(...args)=>{window.__labFetches++;return f(...args)}}''')
        query(p);check(state(p)=='valid' and number(p,'misses')==1 and number(p,'hits')==0 and number(p,'remaining-visual')==60 and field(p,'percent-visual')=='100%','cold miss initializes cache with 60-second TTL')
        check(lab(p).get_attribute('data-flow')=='miss' and 'fresh answer' in field(p,'flow-note'),'miss shows upstream resolution path')
        save(p,'01-desktop-cache-miss.png')
        advance(p,20);query(p)
        check(number(p,'remaining-visual')==40 and number(p,'hits')==1 and number(p,'misses')==1 and field(p,'percent-visual')=='66.7%','hit reuses remaining 40 seconds and does not reset TTL')
        check(lab(p).get_attribute('data-flow')=='hit' and 'no fresh upstream resolution' in field(p,'flow-note'),'hit uses only client-resolver path')
        check('no refresh' in p.locator('[data-ttl-events] li').first.inner_text(),'hit timeline preserves remaining lifetime')
        save(p,'02-desktop-cache-hit.png')
        set_ttl(p,15);check(number(p,'stored')==60 and number(p,'configured')==15 and number(p,'remaining-visual')==40,'config change leaves existing cached lifetime intact')
        advance(p,40);check(state(p)=='expired' and number(p,'remaining-visual')==0 and field(p,'percent-visual')=='0%' and 'T+60.0 s' in p.locator('[data-ttl-events] li').first.inner_text(),'exact expiration is recorded at actual simulated deadline')
        save(p,'03-desktop-cache-expired.png')
        query(p);check(number(p,'remaining-visual')==15 and number(p,'misses')==2 and number(p,'hits')==1,'next miss initializes newly configured TTL')
        set_ttl(p,0);advance(p,15);query(p);query(p)
        check(state(p)=='zero' and number(p,'stored')==0 and number(p,'remaining-visual')==0 and number(p,'hits')==1 and number(p,'misses')==4,'two zero-TTL queries both miss')
        save(p,'04-desktop-zero-ttl.png')
        check(p.evaluate('window.__labFetches')==0,'all simulated queries perform no fetch requests')
        reset(p);check(state(p)=='empty' and number(p,'hits')==0 and number(p,'misses')==0 and number(p,'configured')==0 and p.locator('[data-ttl-events] li').count()==0,'reset clears experiment and retains selected TTL')
        # Native numeric input validation, not just JS tests.
        p.locator('#ttl-lab-initial').fill('-1');p.locator('[data-ttl-config] button').click();check(not p.locator('#ttl-lab-initial').evaluate('(e)=>e.validity.valid') and number(p,'configured')==0,'negative TTL rejected by native validity')
        p.locator('#ttl-lab-step').fill('1.5');p.locator('[data-ttl-advance] button').click();check(not p.locator('#ttl-lab-step').evaluate('(e)=>e.validity.valid') and number(p,'elapsed')==0,'fractional time adjustment rejected')
        set_ttl(p,10);query(p);play(p);p.wait_for_timeout(1280)
        check(clock(p)=='running' and sampling(p)=='active' and 1<=number(p,'elapsed')<=2.2 and number(p,'remaining-visual')<=9,'real elapsed clock updates and countdown decreases')
        play(p);paused=number(p,'elapsed');p.wait_for_timeout(1100)
        check(clock(p)=='paused' and sampling(p)=='inactive' and number(p,'elapsed')==paused,'pause stops time and display timer')
        advance(p,2);check(abs(number(p,'elapsed')-(paused+2))<.15,'manual time advances while paused')
        play(p);p.wait_for_timeout(350);nav(p,'compare');check(sampling(p)=='inactive' and clock(p)=='running','navigation stops sampling, keeps logical clock running')
        p.wait_for_timeout(1250);nav(p,'learn');check(sampling(p)=='active' and number(p,'elapsed')>=paused+3,'return reconciles elapsed time across navigation')
        # Emulate page lifecycle events (not OS/background-tab performance).
        p.evaluate('window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}))');check(sampling(p)=='inactive','pagehide cancels display timer')
        p.wait_for_timeout(350);p.evaluate('window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}))');check(sampling(p)=='active','pageshow resumes one display timer')
        # Explicit hidden-document event fixture, no real browser tab suspension claim.
        p.evaluate('''()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))}''');check(sampling(p)=='inactive','hidden document event suspends display timer')
        hidden_elapsed=number(p,'elapsed');p.wait_for_timeout(1000);p.evaluate('''()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}''');check(sampling(p)=='active' and number(p,'elapsed')>=hidden_elapsed+.8,'visibility restoration reconciles skipped elapsed time')
        reset(p);check(sampling(p)=='inactive' and clock(p)=='paused','reset cancels running clock')
        # Keyboard path: native Tab, Enter, Space, focus remains usable.
        p.locator('#ttl-lab-initial').focus();p.keyboard.press('Tab');check(p.locator('[data-ttl-config] button').evaluate('(e)=>e===document.activeElement') and p.locator('[data-ttl-config] button').evaluate('(e)=>getComputedStyle(e).outlineStyle')!='none','keyboard Tab reaches Apply TTL with visible focus')
        p.keyboard.press('Enter');p.locator('[data-ttl-query]').focus();p.keyboard.press('Space');check(number(p,'misses')==1 and p.locator('[data-ttl-query]').evaluate('(e)=>e===document.activeElement'),'Space triggers query without stealing focus')
        # Bounded event log and counters.
        for _ in range(43):p.locator('[data-ttl-query]').press('Enter')
        check(p.locator('[data-ttl-events] li').count()==40 and number(p,'hits')==43 and number(p,'misses')==1,'event log bounded to 40, counters preserve all queries')
        check(field(p,'announcement').startswith('Query 44. Cache hit.'),'repeated identical hits produce distinct accessible announcements')
        p.close()
    if PART in ('all','responsive'):
        for width in WIDTHS:
            p=open_page(browser,width,844 if width<700 else 768 if width==1024 else 1000);open_lab(p)
            g=geometry(p);report['layouts'].append({'width':width,'state':'cold','geometry':g});check(geometry_ok(g),f'{width}px cold cache: controls >=44px high, no overflow',g)
            query(p);advance(p,20);query(p);g=geometry(p);report['layouts'].append({'width':width,'state':'hit','geometry':g});check(geometry_ok(g) and state(p)=='valid' and number(p,'remaining-visual')==40,f'{width}px populated hit: controls and timeline fit',g)
            if width==390:save(p,'05-mobile-cache-hit.png');save(p,'06-mobile-instrument.png','.ttl-lab-instrument')
            advance(p,40);g=geometry(p);report['layouts'].append({'width':width,'state':'expired','geometry':g});check(geometry_ok(g) and state(p)=='expired',f'{width}px expired: no overflow, state readable',g)
            if width==390:save(p,'07-mobile-cache-expired.png');query(p);save(p,'08-mobile-cache-miss.png')
            set_ttl(p,86400);reset(p);query(p);g=geometry(p);check(geometry_ok(g) and number(p,'remaining-visual')==86400,f'{width}px maximum TTL remains readable',g)
            p.close()
    if PART in ('all','reduced-regression'):
        p=open_page(browser,390,844,reduced_motion='reduce');open_lab(p);query(p);advance(p,10);query(p)
        check(p.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches') and p.locator('.ttl-lab-dial-arc').evaluate('(e)=>getComputedStyle(e).transitionDuration')=='0s' and p.locator('.ttl-lab-flow-pulse').first.evaluate('(e)=>getComputedStyle(e).opacity')=='0' and p.locator('#atlas-lab').evaluate('(e)=>e.getAnimations({subtree:true}).length')==0,'reduced motion disables decorative transitions and packet pulses')
        play(p);p.wait_for_timeout(1250);check(number(p,'elapsed')>=11 and sampling(p)=='active','reduced motion retains functional countdown');play(p)
        lookup(p);check(p.locator('.records-table .reveal-row').count()==11 and 'DEMONSTRATION DATA' in p.locator('.data-source-tag').first.inner_text(),'original demo record lookup remains intact')
        p.locator('#constellation-tab').click();p.locator('[data-constellation-node="g-A"]').click();p.locator('[data-constellation-node="r-0"]').click();check('192.0.2.10' in p.locator('.constellation-fields').inner_text(),'mobile constellation record selection unchanged')
        nav(p,'learn');check(number(p,'hits')==1 and number(p,'misses')==1,'real lookup/demo result does not mutate simulation state')
        p.locator('[data-learn-stage="4"]').click();check(p.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true','original educational stage controls work')
        nav(p,'compare');p.locator('#compare-domain').fill('atlas.test');p.locator('#compare-form button[type=submit]').click();p.locator('.comparison-row').first.wait_for();check(p.locator('.comparison-row').count()==3 and p.locator('.comparison-row.is-fastest').count()==1,'resolver comparison remains data-driven')
        nav(p,'history');p.locator('.history-table').wait_for();check('SAMPLE DATA & SESSION MEMORY' in p.locator('.history-total').inner_text(),'history retains original demo-mode labeling')
        check(not p.locator('.history-table').inner_text().lower().count('ttl lab'),'simulator does not create DNS history rows')
        p.close()
    check(not report['errors'],'no application console errors or exceptions',report['errors']);browser.close()
finally:
 flush()
 print('Total assertions:',len(report['checks']),'Passed:',sum(x['status']=='PASS' for x in report['checks']),'Errors:',len(report['errors']),flush=True)
