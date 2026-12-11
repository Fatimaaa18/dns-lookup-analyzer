"""Offline Chromium acceptance checks for 3.1. No production requests or DNS I/O.
Uses actual source and embedded assets via the existing verification fixture.
Requires Python Playwright and local Chromium only for development verification.
"""
from pathlib import Path
import json, os, math
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/constellation'; OUT.mkdir(parents=True,exist_ok=True)
fixture=build_fixture()
PART=os.environ.get("ATLAS_VERIFY_PART","all")
WIDTHS=[int(w) for w in os.environ.get("ATLAS_VERIFY_WIDTHS","320,390,768,1024,1440").split(",")]
CAPTURE=os.environ.get("ATLAS_VERIFY_SCREENSHOTS","1")=="1"
REPORT_FILE="browser-verification.json" if PART=="all" else "browser-"+PART+("-"+"-".join(map(str,WIDTHS)) if PART=="responsive" else "")+".json"
report={'method':'offline Chromium fixture; real browser DOM, CSS, and source JS with embedded imports/assets; no real DNS or HTTP backend','checks':[], 'layouts':[], 'errors':[], 'screenshots':[]}

def require(condition, label, detail=None):
    report['checks'].append({'check':label,'status':'PASS' if condition else 'FAIL','detail':detail})
    print('PASS' if condition else 'FAIL',label,detail if detail is not None else '',flush=True)
    (OUT/REPORT_FILE).write_text(json.dumps(report,indent=2))
    if not condition: raise AssertionError(label)
def settle(page,ms=300): page.wait_for_timeout(ms)
def monitor(page):
    page.on('pageerror',lambda e:report['errors'].append({'kind':'pageerror','message':str(e)}))
    page.on('console',lambda m:report['errors'].append({'kind':'console','message':m.text}) if m.type=='error' else None)
def setup(browser,width=1440,height=900,**kwargs):
    page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,**kwargs)
    monitor(page); page.set_content(fixture,wait_until='load');settle(page,180);return page
def lookup(page,domain,record='ALL'):
    if page.locator('#lookup-results').is_visible():page.locator('[data-action="new-lookup"]').click()
    page.locator('#domain-input').fill(domain)
    page.locator(f'input[name="record_type"][value="{record}"]').check()
    page.locator('#lookup-form button[type="submit"]').click()
    page.locator('.result-domain').wait_for(state='visible')
    page.locator('#constellation-tab').click();page.locator('.constellation-shell').wait_for();settle(page)
def graph(page):return page.locator('.constellation-stage')
def node(page,key):return page.locator(f'[data-constellation-node="{key}"]')
def active(page):return page.evaluate('document.activeElement?.dataset?.constellationNode || document.activeElement?.id')
def fields(page):return page.locator('.constellation-fields').evaluate('(el)=>Object.fromEntries([...el.querySelectorAll("div")].map(d=>[d.querySelector("dt").textContent,d.querySelector("dd").textContent]))')
def save(page,name,element=None):
    if not CAPTURE:return
    if element:page.locator(element).screenshot(path=str(OUT/name),animations='allow')
    else:page.screenshot(path=str(OUT/name),full_page=True,animations='allow')
    report['screenshots'].append(name)
def geometry(page):
    return graph(page).evaluate('''(stage)=>{const b=stage.getBoundingClientRect(),ns=[...stage.querySelectorAll('[data-constellation-node]')].map(e=>{const r=e.getBoundingClientRect();return {key:e.dataset.constellationNode,x:r.x-b.x+r.width/2,y:r.y-b.y+r.height/2,w:r.width,h:r.height};});const overlaps=[];for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++){const a=ns[i],b=ns[j];if(Math.hypot(a.x-b.x,a.y-b.y)+.5<(a.w+b.w)/2)overlaps.push([a.key,b.key]);}return {width:b.width,height:b.height,layout:stage.dataset.layout,nodes:ns.length,edges:stage.querySelectorAll('.constellation-edge').length,minTarget:Math.min(...ns.map(n=>Math.min(n.w,n.h))),outside:ns.filter(n=>n.x-n.w/2<-.5||n.y-n.h/2<-.5||n.x+n.w/2>b.width+.5||n.y+n.h/2>b.height+.5).map(n=>n.key),overlaps,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,viewport:innerWidth};}''')
def geometry_ok(g):return g['minTarget']>=44 and not g['outside'] and not g['overlaps'] and g['scroll']<=g['viewport'] and g['body']<=g['viewport'] and g['edges']==g['nodes']-1

def simulated_live(page, records, status='success', record_status=None):
    # Exercise the real API adapter and controller using an intercepted fetch.
    response={'domain':'fixture.test','record_type':'ALL','status':status,'records':records,'resolver':{'name':'Verification fixture'},'record_status':record_status or {}}
    page.evaluate('(response)=>{window.fetch=async()=>new Response(JSON.stringify(response),{status:200,headers:{"Content-Type":"application/json"}})}',response)
    if page.locator('#environment-label').inner_text()!='Live API mode':
        page.locator('#environment-button').click();page.locator('input[name="environment"][value="live"]').check();page.locator('#environment-form button[type="submit"]').click()
    lookup(page,'fixture.test')

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=browser.version
        if PART in ("all","core"):
            page=setup(browser)
            lookup(page,'atlas.test')
            require(graph(page).get_attribute('data-layout')=='wide','wide radial overview')
            require(page.locator('.constellation-node').count()==18 and page.locator('.constellation-edge').count()==17,'11 returned answers, six type groups, one queried-domain node and 17 membership edges')
            require(page.locator('#constellation-panel .data-source-tag').inner_text()=='DEMONSTRATION DATA' and 'not physical connections' in page.locator('.constellation-disclaimer').inner_text(),'demo source and non-topology disclosure')
            require(page.locator('.constellation-availability li').count()==6,'six type availability rows')
            require(geometry_ok(geometry(page)),'wide overview bounds and target sizes',geometry(page))
            settle(page,350);save(page,'01-desktop-overview.png');save(page,'02-desktop-graph.png','.constellation-layout')
            # Keyboard navigation: real native buttons, retained focus, data inspector.
            node(page,'domain').focus();page.keyboard.press('ArrowRight');require(active(page)=='g-A','arrow key moves focus to A group')
            page.keyboard.press('Enter');require(node(page,'g-A').get_attribute('aria-pressed')=='true' and active(page)=='g-A','Enter selects group and retains focus')
            page.keyboard.press('ArrowRight');require(active(page)=='r-0','arrow key moves to first A answer')
            page.keyboard.press('Space');require(node(page,'r-0').get_attribute('aria-pressed')=='true' and active(page)=='r-0','Space selects returned record and keeps focus')
            require(fields(page)=={'Owner name':'edge.atlas.test','Returned value':'192.0.2.10','Time to live':'300 s'},'selected fields equal original A response',fields(page))
            require(page.locator('.constellation-edge.is-active').count()==2,'selected path highlights exactly two membership edges')
            page.keyboard.press('Tab');require(active(page)=='r-1','native Tab reaches next graph record')
            page.keyboard.press('Home');require(active(page)=='domain','Home moves to queried-domain node')
            page.keyboard.press('End');require(active(page)=='r-10','End moves to final graph record')
            # Preserve node DOM while selecting another record on the same projection.
            page.evaluate('window.testOrbit = document.querySelector(".constellation-orbit")');node(page,'r-3').click()
            require(fields(page)=={'Owner name':'edge.atlas.test','Returned value':'mx1.example.net.','Time to live':'3600 s','Mail priority':'10'},'MX inspector preserves priority and owner',fields(page))
            require(page.evaluate('window.testOrbit===document.querySelector(".constellation-orbit")'),'selection updates stable projection without restarting orbit')
            settle(page,300);save(page,'03-desktop-mx-inspector.png');save(page,'04-desktop-mx-graph.png','.constellation-layout')
            node(page,'r-10').click();expected=page.evaluate('''()=>__modules.fixtures.demoLookup('atlas.test','ALL').records[10].value''');require(fields(page)['Returned value']==expected,'long TXT value is complete and exact')
            require(fields(page)['Owner name']=='_verification.edge.atlas.test','different record owner retained')
            require(page.locator('.constellation-record-detail').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),'long TXT wraps in inspector');save(page,'05-desktop-txt.png','.constellation-layout')
            # Actual orbit CSS state and control.
            graph(page).scroll_into_view_if_needed();settle(page,350)
            require(graph(page).get_attribute('data-motion-state')=='running' and page.locator('.constellation-orbit').evaluate('(e)=>getComputedStyle(e).animationPlayState')=='running','orbit runs when visible')
            before=page.locator('.constellation-orbit').evaluate('(e)=>getComputedStyle(e).transform');settle(page,450);after=page.locator('.constellation-orbit').evaluate('(e)=>getComputedStyle(e).transform');require(before!=after,'orbit advances over time')
            page.locator('[data-constellation-action="motion"]').click();require(graph(page).get_attribute('data-motion-state')=='paused' and page.locator('.constellation-orbit').evaluate('(e)=>getComputedStyle(e).animationPlayState')=='paused','manual orbit pause')
            page.locator('[data-constellation-action="motion"]').click();settle(page,200);require(graph(page).get_attribute('data-motion-state')=='running','manual orbit resume')
            page.locator('#analysis-tab').click();require(graph(page).get_attribute('data-motion-state')=='offscreen' and not graph(page).is_visible(),'motion suspended when another result tab is selected')
            page.locator('#constellation-tab').click();require(node(page,'r-10').get_attribute('aria-pressed')=='true','selection persists across result tabs')
            page.locator('[data-constellation-action="table"]').click();require(page.locator('#records-panel').is_visible() and page.evaluate('document.activeElement.id')=='records-tab' and page.locator('.records-table tbody tr.reveal-row').count()==11,'table alternative preserves all returned records and focuses table tab')
            page.locator('#analysis-tab').focus();page.keyboard.press('ArrowRight');require(page.locator('#constellation-panel').is_visible() and page.evaluate('document.activeElement.id')=='constellation-tab','result tablist keyboard includes constellation')
            page.locator('[data-nav="learn"]').click();require(graph(page).get_attribute('data-motion-state')=='offscreen','navigation suspends constellation')
            page.locator('[data-nav="lookup"]').click();require(node(page,'r-10').get_attribute('aria-pressed')=='true','selection persists after returning to lookup')
            # Missing records, single-scope queries, all distinct error outcomes.
            lookup(page,'example.com');require(page.locator('.constellation-group').count()==5 and node(page,'g-CNAME').count()==0 and 'No records' in page.locator('.constellation-availability li').filter(has_text='CNAME').inner_text(),'missing CNAME has status row but no graph node')
            lookup(page,'example.com','A');require(page.locator('.constellation-group').count()==1 and page.locator('.constellation-record').count()==2 and 'Not queried' in page.locator('.constellation-availability li').filter(has_text='AAAA').inner_text(),'single-type response does not synthesize groups')
            for domain,text in [('empty.test','No records to map.'),('missing.test','Domain not found.'),('timeout.test','The resolver timed out.'),('failure.test','Query failed.')]:
                lookup(page,domain);require(page.locator('.constellation-empty h3').inner_text()==text and page.locator('.constellation-node').count()==0 and page.locator('.constellation-availability li').count()==6,f'{domain}: distinct empty/failure state, no invented nodes')
                if domain=='timeout.test':save(page,'09-empty-timeout.png','.constellation-shell')
            # Controlled live response with duplicate ids, zero and missing TTL, many records, literal markup.
            payload=[{'id':'same','type':'TXT','name':'fixture.test','value':f'value {i} <img src=x onerror="window.constellationInjected=1"> & literal','ttl':0 if i==0 else None if i==1 else 60} for i in range(8)]
            simulated_live(page,payload,'success',{'A':'timeout','AAAA':'no_records'})
            require(page.locator('#constellation-panel .data-source-tag').inner_text()=='LIVE API RESPONSE' and 'Partial response' in page.locator('.constellation-response-note').inner_text(),'intercepted API response keeps live provenance and partial status')
            require(page.locator('.constellation-node').count()==5 and page.locator('.constellation-record').count()==3,'large group bounded to three displayed record nodes')
            node(page,'r-0').click();require(fields(page)['Returned value']==payload[0]['value'] and fields(page)['Time to live']=='0 s' and page.locator('#constellation-panel img').count()==0 and page.evaluate('!window.constellationInjected'),'untrusted TXT rendered as literal text, no HTML execution; zero TTL retained')
            node(page,'r-1').click();require(fields(page)['Time to live']=='Not reported','missing TTL is not replaced by zero or a guessed lifetime')
            next_button=page.locator('[data-detail-key="next"]');next_button.click();require(node(page,'r-3').count()==1 and node(page,'r-0').count()==0 and page.locator('.constellation-page-count').inner_text()=='4–6 of 8','second group page maps actual original indexes')
            next_button.click();require(node(page,'r-7').count()==1 and page.locator('[data-detail-key="next"]').is_disabled(),'last page remains bounded and disables Next')
            node(page,'r-7').click();require(fields(page)['Returned value']==payload[7]['value'],'last record is selectable even with duplicate record IDs')
            # Browser clipboard write intercepted: verifies controller passes exact existing RDATA.
            page.evaluate('''()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.capturedCopy=text;}}});Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});}''')
            page.locator('.constellation-record-detail [data-copy-record]').click();require(page.evaluate('window.capturedCopy')==payload[7]['value'],'copy action sends exact selected record value to existing clipboard controller (stubbed clipboard)')
            page.close()
        if PART in ("all","responsive"):
            # Responsive layouts: actual graph DOM, pixel sizes, overflow and selection.
            for width in WIDTHS:
                height=768 if width==1024 else 844 if width<700 else 900
                page=setup(browser,width,height);lookup(page,'atlas.test');g=geometry(page);expected=page.evaluate("()=>__modules.fixtures.demoLookup('atlas.test','ALL').records[10].value")
                require(geometry_ok(g),f'{width}px overview: no overlap, clipping or page overflow; native targets >=44px',g)
                if width==390:save(page,'06-mobile-overview.png');save(page,'07-mobile-graph.png','.constellation-layout')
                if g['layout']=='compact':
                    require(page.locator('.constellation-group').count()==6 and page.locator('.constellation-record').count()==0,f'{width}px compact overview retains all available type hubs')
                    node(page,'g-TXT').click();require(graph(page).get_attribute('data-layout')=='focused' and page.locator('.constellation-record').count()==3,f'{width}px focused TXT group exposes all three record nodes')
                node(page,'r-10').click();g2=geometry(page);require(geometry_ok(g2) and page.locator('.constellation-record-detail').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),f'{width}px selected long TXT: no clipping or overflow',g2)
                require(fields(page)['Returned value']==expected and node(page,'r-10').get_attribute('aria-pressed')=='true',f'{width}px exact long TXT selection')
                if width==390:save(page,'08-mobile-txt-inspector.png');save(page,'10-mobile-focused-graph.png','.constellation-layout')
                report['layouts'].append({'width':width,'height':height,'overview':g,'selected':g2})
                if g['layout']=='compact':
                    page.locator('[data-constellation-action="overview"]').click();require(graph(page).get_attribute('data-layout')=='compact' and node(page,'domain').get_attribute('aria-pressed')=='true',f'{width}px return to overview')
                page.close()
        if PART in ("all","motion"):
            # Browser preference emulation, not just model-level unit tests.
            page=setup(browser,390,844,reduced_motion='reduce');lookup(page,'atlas.test');graph(page).scroll_into_view_if_needed();settle(page)
            require(page.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches') and graph(page).get_attribute('data-motion-state')=='reduced' and page.locator('.constellation-orbit').evaluate('(e)=>getComputedStyle(e).animationName')=='none','reduced motion disables decorative orbit in real browser')
            require(page.locator('[data-constellation-action="motion"]').is_disabled(),'system reduced-motion preference cannot be overridden by graph control')
            node(page,'g-TXT').focus();page.keyboard.press('Enter');require(active(page)=='g-TXT' and graph(page).get_attribute('data-layout')=='focused','compact keyboard group selection retains focus under reduced motion')
            page.keyboard.press('ArrowRight');page.keyboard.press('Space');require(node(page,'r-7').get_attribute('aria-pressed')=='true' and fields(page)['Returned value'].startswith('v=spf1'),'record selection remains functional with reduced motion')
            require(node(page,'r-7').evaluate('(e)=>getComputedStyle(e).transitionDuration')=='0s','node transitions disabled under reduced motion')
            page.emulate_media(reduced_motion='no-preference');graph(page).scroll_into_view_if_needed();settle(page,350);require(graph(page).get_attribute('data-motion-state')=='running','live preference change resumes visible orbit');page.close()
        browser.close()
    require(not report['errors'],'zero console errors and page exceptions',report['errors'])
finally:
    (OUT/REPORT_FILE).write_text(json.dumps(report,indent=2))
    print('TOTAL',len(report['checks']),'checks;',sum(x['status']=='PASS' for x in report['checks']),'passed',flush=True)
