"""Phase 05 browser acceptance. HTTP preferred; real-source offline fixture if blocked.
No live DNS calls. Python Playwright and Chromium are development-only tools.
"""
from pathlib import Path
import os, json, time
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/command-palette';OUT.mkdir(parents=True,exist_ok=True)
PART=os.getenv('ATLAS_VERIFY_PART','all')
URL=os.getenv('ATLAS_VERIFY_URL','http://127.0.0.1:8084/')
WIDTHS=[int(x) for x in os.getenv('ATLAS_VERIFY_WIDTHS','320,390,768,1024,1440').split(',')]
report={'method':None,'browser':None,'http_attempt':None,'checks':[],'errors':[],'layouts':[],'screenshots':[]}
REPORT=OUT/('browser-'+PART+'.json')
fixture=None

def flush():REPORT.write_text(json.dumps(report,indent=2)+'\n')
def check(condition,label,detail=None):
    report['checks'].append({'check':label,'status':'PASS' if condition else 'FAIL','detail':detail});flush();print('PASS' if condition else 'FAIL',label,flush=True)
    assert condition,label

def setup(browser,width=1440,height=900,reduced='no-preference'):
    p=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,reduced_motion=reduced)
    p.set_default_timeout(6000);p.on('pageerror',lambda e:report['errors'].append({'kind':'pageerror','message':str(e)}))
    p.on('console',lambda m:report['errors'].append({'kind':'console','message':m.text}) if m.type=='error' else None)
    if fixture is None:
        p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''));p.route('https://fonts.gstatic.com/**',lambda r:r.abort());p.goto(URL,wait_until='load')
    else:p.set_content(fixture,wait_until='load')
    p.locator('#atlas-lab').wait_for(state='attached');p.wait_for_timeout(210);return p

def opened(p):return p.locator('#command-dialog').evaluate('(d)=>d.open')
def active(p):return p.evaluate('document.activeElement.id')
def selected(p):return p.locator('#command-search').get_attribute('aria-activedescendant')
def search(p,text):p.locator('#command-search').fill(text)
def row(p,key):return p.locator(f'[data-command-id="{key}"]')
def disabled(p,key):return row(p,key).get_attribute('aria-disabled')=='true'
def popup(p):p.locator('#command-trigger').click();p.locator('#command-search').wait_for(state='visible');p.wait_for_timeout(200)
def close(p):p.keyboard.press('Escape');p.wait_for_timeout(200)
def command(p,query):
    popup(p);search(p,query);p.keyboard.press('Enter');p.wait_for_timeout(220)

def lookup(p,domain='atlas.test'):
    if p.locator('#lookup-results').is_visible():p.locator('[data-action="new-lookup"]').click()
    p.locator('#domain-input').fill(domain);p.locator('.analyze-button').click();p.locator('.result-domain').wait_for(state='visible')

def save(p,name):
    p.wait_for_timeout(220);p.screenshot(path=str(OUT/name),animations='allow');report['screenshots'].append(name);flush()

def geo(p):
    return p.evaluate('''()=>{let d=document.querySelector('#command-dialog'),r=d.getBoundingClientRect(),t=document.querySelector('#command-trigger').getBoundingClientRect(),h=document.querySelector('.site-header').getBoundingClientRect(),brand=document.querySelector('.brand').getBoundingClientRect(),list=document.querySelector('#command-list');return {w:innerWidth,h:innerHeight,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,dialog:[r.left,r.top,r.right,r.bottom],trigger:[t.left,t.top,t.right,t.bottom,t.width,t.height],header:[h.left,h.right,h.height],brandTop:brand.top,triggerTop:t.top,listHeight:list.clientHeight,listScroll:list.scrollHeight,rows:[...list.children].map(e=>e.getBoundingClientRect().height)}}''')

def geo_ok(g):
    d,t,h=g['dialog'],g['trigger'],g['header'];return g['scroll']<=g['w'] and g['body']<=g['w'] and d[0]>=0 and d[1]>=0 and d[2]<=g['w']+.5 and d[3]<=g['h']+.5 and t[0]>=h[0] and t[2]<=h[1]+.5 and t[4]>=44 and t[5]>=44 and all(x>=44 for x in g['rows']) and (not g['rows'] or g['listHeight']>0) and abs(g['brandTop']-g['triggerTop'])<20

def live(p):
    p.locator('#environment-button').click();p.locator('input[name="environment"][value="live"]').check();p.locator('#environment-form button[type="submit"]').click()

def mock(p):
    p.evaluate('''()=>{window.mockRequests=[];window.fetch=(url,options)=>new Promise((resolve,reject)=>{let entry={url,body:JSON.parse(options.body||'{}'),signal:options.signal,resolve,reject,aborted:false};mockRequests.push(entry);options.signal?.addEventListener('abort',()=>{entry.aborted=true;},{once:true});})}''')

def resolve(p,i,domain):
    p.evaluate('''([i,domain])=>mockRequests[i].resolve(new Response(JSON.stringify({domain,record_type:'ALL',status:'success',records:[{type:'A',name:domain,value:'192.0.2.42',ttl:300}],resolver:{name:'Browser fixture'},duration_ms:12}),{status:200,headers:{'Content-Type':'application/json'}}))''',[i,domain])

def start(p,domain):p.locator('#domain-input').fill(domain);p.locator('.analyze-button').click();p.locator('#lookup-form[aria-busy="true"]').wait_for(state='attached')

try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=b.version
    probe=b.new_page();probe.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''))
    try:
        r=probe.goto(URL,timeout=6000);probe.locator('#atlas-lab').wait_for(state='attached',timeout=2000);report['method']='HTTP browser modules';report['http_attempt']=f'HTTP {r.status}'
    except Exception as e:
        report['method']='Offline Chromium fixture (actual source and embedded module scopes)';report['http_attempt']=str(e);fixture=build_fixture()
    probe.close();print(report['method'],flush=True);flush()
    if PART in ('all','core'):
        p=setup(b);p.locator('#domain-input').focus();p.locator('#domain-input').fill('atlas.test');p.keyboard.press('Control+k');p.wait_for_timeout(200)
        check(opened(p) and active(p)=='command-search' and p.locator('#lookup-home').is_visible(),'Ctrl+K opens without submitting lookup, focuses combobox')
        check(p.locator('#command-dialog').get_attribute('aria-labelledby')=='command-title' and p.locator('#command-search').get_attribute('aria-controls')=='command-list','dialog and combobox accessible labels and relationship')
        check(p.locator('#command-trigger').get_attribute('aria-expanded')=='true' and p.locator('[role=option]').count()==8,'all eight commands discoverable')
        check(disabled(p,'results') and disabled(p,'constellation') and 'lookup first' in row(p,'results').inner_text(),'results commands disabled with explanation')
        check(selected(p)=='command-option-new-lookup','first available command selected')
        p.keyboard.press('ArrowDown');check(selected(p)=='command-option-compare','Down navigates to comparison')
        p.keyboard.press('ArrowDown');p.keyboard.press('ArrowDown');check(selected(p)=='command-option-learn','arrows skip disabled results')
        p.keyboard.press('ArrowUp');check(selected(p)=='command-option-history','Up navigates in reverse')
        search(p,'ttl');search(p,'');p.keyboard.press('ArrowUp');check(selected(p)=='command-option-focus-search','Up wraps to last available command')
        p.keyboard.press('ArrowDown');check(selected(p)=='command-option-new-lookup','Down wraps to first')
        p.keyboard.press('Tab');check(active(p)=='command-close','Tab reaches close button')
        p.keyboard.press('Tab');check(active(p)=='command-search','Tab wraps within modal')
        p.keyboard.press('Shift+Tab');check(active(p)=='command-close','Shift+Tab stays in dialog')
        p.keyboard.press('Shift+Tab');p.locator('#domain-input').evaluate('(e)=>e.focus()');check(active(p)=='command-search','native modal prevents programmatic background focus')
        # Body click through is prevented: clicking outside closes but does not activate underlying form.
        save(p,'01-desktop-command-palette.png')
        search(p,'constellation');check(p.locator('[role=option]').count()==1 and disabled(p,'constellation') and selected(p) is None,'all-disabled search has no executable active option')
        p.keyboard.press('Enter');check(opened(p) and p.locator('#lookup-home').is_visible(),'Enter cannot execute unavailable command')
        row(p,'constellation').click(force=True);check(opened(p),'click cannot execute unavailable command')
        search(p,'zz-no-such-command');check(p.locator('#command-empty').is_visible() and p.locator('[role=option]').count()==0 and selected(p) is None,'meaningful no-match feedback and no stale active option')
        save(p,'02-desktop-no-match.png');p.keyboard.press('Enter');check(opened(p),'Enter on empty result is harmless')
        search(p,'TTL CACHE');check(p.locator('[role=option]').count()==1 and selected(p)=='command-option-lab','case-insensitive aliases and token filtering')
        close(p);check(not opened(p) and active(p)=='domain-input' and p.locator('#domain-input').input_value()=='atlas.test','Escape restores opener and original form value')
        p.keyboard.press('Meta+k');p.wait_for_timeout(200);check(opened(p),'Meta+K opens');p.keyboard.press('Meta+k');p.wait_for_timeout(200);check(not opened(p) and active(p)=='domain-input','same shortcut toggles closed and restores focus')
        p.keyboard.press('Control+Shift+k');check(not opened(p),'modified shortcut not intercepted')
        popup(p);p.mouse.click(10,10);p.wait_for_timeout(220);check(not opened(p) and active(p)=='command-trigger','backdrop dismissal restores mouse trigger')
        popup(p);target=p.locator('[data-nav=compare]').bounding_box();p.mouse.click(target['x']+target['width']/2,target['y']+target['height']/2);p.wait_for_timeout(220);check(not opened(p) and p.locator('#lookup-home').is_visible(),'backdrop click over background navigation cannot activate it')
        popup(p);p.locator('#command-close').click();p.wait_for_timeout(220);check(not opened(p) and active(p)=='command-trigger','close button restores trigger')
        p.locator('#environment-button').click();p.keyboard.press('Control+k');check(not opened(p) and p.locator('#environment-dialog').evaluate('(d)=>d.open'),'shortcut never stacks over environment modal');p.locator('#cancel-environment').click()
        command(p,'resolver compare');check(p.locator('#compare-view').is_visible() and p.locator('.resolver-placeholder').is_visible() and active(p)=='compare-title','Compare navigates without submitting')
        command(p,'history');p.locator('.history-table').wait_for();check(p.locator('#history-view').is_visible() and 'SAMPLE DATA' in p.locator('.history-total').inner_text(),'History uses existing labeled history view')
        command(p,'focus domain');check(p.locator('#lookup-home').is_visible() and active(p)=='domain-input','Focus domain navigates and focuses existing input')
        lookup(p);check(p.locator('.records-table .reveal-row').count()==11 and 'DEMONSTRATION DATA' in p.locator('.data-source-tag').inner_text(),'existing demo lookup and result label retained')
        popup(p);search(p,'records');check(not disabled(p,'results') and not disabled(p,'constellation'),'record commands enabled after populated response');save(p,'03-desktop-results-commands.png');close(p)
        command(p,'constellation');check(p.locator('#constellation-panel').is_visible() and active(p)=='constellation-tab','constellation command reuses tab selection and focuses destination')
        p.locator('[data-constellation-node="r-0"]').click();check('192.0.2.10' in p.locator('.constellation-fields').inner_text(),'constellation inspector uses returned value')
        command(p,'ttl cache');check(p.locator('#learn-view').is_visible() and active(p)=='ttl-lab-title','Atlas Lab command uses existing jump handler and heading focus')
        p.locator('[data-ttl-query]').click();p.locator('[data-ttl-query]').click();check(p.locator('[data-ttl-hits]').inner_text()=='1' and p.locator('[data-ttl-misses]').inner_text()=='1','TTL simulator hit/miss unaffected')
        command(p,'view dns results');check(p.locator('#records-panel').is_visible() and active(p)=='records-tab' and p.locator('.records-table .reveal-row').count()==11,'last current results accessible from another view')
        command(p,'explore dns resolution');check(p.locator('#learn-view').is_visible() and p.evaluate('document.activeElement.classList.contains("learn-title")'),'Learn command focuses original lesson heading')
        p.locator('[data-learn-stage="4"]').click();check(p.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true','original lesson stage controls retained')
        command(p,'ttl cache');check(p.locator('[data-ttl-hits]').inner_text()=='1','Lab state survives command navigation')
        command(p,'new dns lookup');check(p.locator('#lookup-home').is_visible() and active(p)=='domain-input','new lookup uses original action and focuses field')
        popup(p);check(disabled(p,'results'),'new lookup invalidates previous visible response availability');close(p)
        lookup(p,'empty.test');popup(p);check(not disabled(p,'results') and disabled(p,'constellation') and 'no records' in row(p,'constellation').inner_text(),'successful empty response enables results only');close(p)
        command(p,'new dns lookup');lookup(p,'missing.test');popup(p);check(disabled(p,'results') and disabled(p,'constellation'),'failed lookup cannot enable result-dependent commands');close(p)
        p.close()
    if PART in ('all','pending'):
        p=setup(b);live(p);mock(p);start(p,'first.test')
        popup(p);check(disabled(p,'focus-search') and 'pending' in row(p,'focus-search').inner_text(),'pending lookup disables focus command but remains cancellable')
        check(p.evaluate('mockRequests.length')==1 and p.locator('#lookup-form').get_attribute('aria-busy')=='true','opening palette does not cancel or duplicate a pending request')
        close(p);check(p.locator('#lookup-form').get_attribute('aria-busy')=='true','Escape does not cancel pending lookup')
        command(p,'resolver compare');check(p.locator('#compare-view').is_visible() and p.evaluate('mockRequests[0].aborted') and p.locator('#lookup-form').get_attribute('aria-busy')=='false','command navigation aborts prior lookup through controller')
        check(p.evaluate('mockRequests.length')==1,'comparison command initiates no extra request')
        resolve(p,0,'first.test');p.wait_for_timeout(150);check(p.locator('#compare-view').is_visible() and p.locator('#lookup-results').is_hidden(),'late aborted result cannot overwrite current view')
        command(p,'focus domain');start(p,'second.test');popup(p);search(p,'constellation');check(disabled(p,'constellation'),'pending response unavailable before settlement')
        resolve(p,1,'second.test');p.locator('.result-domain').wait_for(state='visible');p.wait_for_timeout(100);check(opened(p) and not disabled(p,'constellation') and selected(p)=='command-option-constellation' and active(p)=='command-search','settlement refreshes availability without stealing modal focus')
        p.keyboard.press('Enter');p.wait_for_timeout(230);check(p.locator('#constellation-panel').is_visible() and p.locator('.result-domain').inner_text()=='second.test','newly enabled command opens returned constellation')
        command(p,'new dns lookup');start(p,'third.test');command(p,'new dns lookup');check(p.evaluate('mockRequests[2].aborted') and p.locator('#domain-input').is_enabled() and active(p)=='domain-input','new lookup command cancels same-view pending request and restores field')
        resolve(p,2,'third.test');p.wait_for_timeout(150);check(p.locator('#lookup-results').is_hidden(),'same-view cancelled late response ignored')
        start(p,'fourth.test');popup(p);search(p,'history');p.keyboard.press('Enter');p.wait_for_timeout(100);check(p.evaluate('mockRequests[3].aborted') and p.locator('#history-view').is_visible(),'history command cancels lookup before existing history request')
        check(p.evaluate('mockRequests.length')==5,'history navigation requests only its required API history endpoint');p.close()
    if PART in ('all','responsive'):
        for w in WIDTHS:
            p=setup(b,w,720 if w==320 else 844 if w<700 else 768 if w==1024 else 900)
            popup(p);g=geo(p);report['layouts'].append({'width':w,'state':'all commands','geometry':g});check(geo_ok(g),f'{w}px dialog, header, command targets fit',g)
            if w==390:save(p,'04-mobile-command-palette.png')
            if w==320:
                p.keyboard.press('ArrowUp');check(selected(p)=='command-option-focus-search' and p.locator('#command-list').evaluate('(e)=>e.scrollTop>0'),'320px keyboard wraps to last option and scrolls it into view')
                save(p,'06-small-phone-keyboard-scroll.png')
            search(p,'cache');g=geo(p);check(geo_ok(g) and selected(p)=='command-option-lab',f'{w}px filtered palette fits and remains actionable',g)
            if w==390:save(p,'05-mobile-ttl-filter.png')
            row(p,'lab').click();p.wait_for_timeout(220);check(not opened(p) and active(p)=='ttl-lab-title' and p.locator('#atlas-lab').is_visible(),f'{w}px pointer command opens Lab and focuses heading')
            popup(p);search(p,'impossible search');check(p.locator('#command-empty').is_visible() and geo_ok(geo(p)),f'{w}px empty search remains within viewport');close(p)
            p.close()
    if PART in ('all','reduced'):
        p=setup(b,390,844,'reduce');popup(p)
        check(p.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches') and p.locator('#command-dialog').evaluate('(e)=>getComputedStyle(e).transitionDuration')=='0s' and p.locator('#command-dialog').evaluate('(e)=>e.getAnimations({subtree:true}).length')==0,'reduced-motion emulation disables modal transitions')
        search(p,'focus domain');p.keyboard.press('Enter');check(not opened(p) and active(p)=='domain-input','reduced motion retains keyboard command execution')
        check(p.locator('#network-sphere').get_attribute('data-motion-state')=='reduced','existing sphere reduced-motion state retained')
        p.close()
    check(not report['errors'],'no application console errors or page exceptions',report['errors']);b.close()
finally:
    flush();print('Assertions:',len(report['checks']),'Passed:',sum(c['status']=='PASS' for c in report['checks']),'Errors:',len(report['errors']),flush=True)
