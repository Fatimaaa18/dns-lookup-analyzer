"""Optional offline Chromium acceptance checks. Requires Python Playwright only for verification."""
from pathlib import Path
import os,json
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'screenshots/copper'; OUT.mkdir(parents=True,exist_ok=True)
fixture=build_fixture(); results={'checks':[], 'layouts':[], 'errors':[], 'contrast':{}, 'sphere':{}}
def passed(label, details=None):
    results['checks'].append({'check':label,'status':'PASS','detail':details}); print('PASS',label,details or '',flush=True)
def require(condition,label,details=None):
    if not condition: raise AssertionError(f'{label}: {details}')
    passed(label,details)
def save(page,name,full=False):
    page.screenshot(path=str(OUT/name),full_page=full,animations='allow')
def select_view(page,name):
    page.locator(f'[data-nav="{name}"]').click(); page.locator(f'#{name}-view').wait_for(state='visible')
def lookup(page,domain):
    if page.locator('#lookup-results').is_visible(): page.locator('[data-action="new-lookup"]').click()
    page.locator('#domain-input').fill(domain);page.locator('#lookup-form button[type="submit"]').click();page.locator('#lookup-results .result-domain').wait_for()
def compare(page,domain='atlas.test',record='ALL'):
    select_view(page,'compare');page.locator('#compare-domain').fill(domain);page.locator('#compare-type').select_option(record);page.locator('#compare-form button[type="submit"]').click();page.locator('.comparison-row').first.wait_for()
def overflow(page):
    return page.evaluate('({viewport:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth})')
def monitor(page):
    page.on('pageerror',lambda e:results['errors'].append({'kind':'pageerror','message':str(e)}))
    page.on('console',lambda m:results['errors'].append({'kind':'console','message':m.text}) if m.type=='error' else None)
def settle(page,t=600): page.wait_for_timeout(t)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    results['browser']=browser.version
    page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
    monitor(page);page.set_content(fixture,wait_until='load');settle(page,1650)
    require(page.locator('#environment-label').inner_text()=='Demo mode','default demo mode visible')
    require(page.locator('#lookup-hint').is_visible(),'explicit sample disclosure visible')
    require(page.locator('#network-sphere').get_attribute('data-ready')=='true','Canvas renderer initialized')
    require(page.locator('.hero-title .title-word').first.evaluate('(e)=>getComputedStyle(e).transform') in ('matrix(1, 0, 0, 1, 0, 0)','none'),'masked typography entrance settled')
    save(page,'01-desktop-home.png')
    # Observe pixel changes, pause/resume and no render count advance while paused.
    canvas=page.locator('#network-sphere');box=canvas.bounding_box(); before=canvas.evaluate('(c)=>c.toDataURL()'); count=int(canvas.get_attribute('data-render-count')); page.mouse.move(box['x']+box['width']*.82,box['y']+box['height']*.30);settle(page,1150);after=canvas.evaluate('(c)=>c.toDataURL()');
    require(before!=after and int(canvas.get_attribute('data-render-count'))>count,'running sphere repaints while pointer moves (rotation not isolated)')
    results['sphere']['desktop_diagnostics']=canvas.evaluate('(c)=>({...c.dataset})');page.locator('#sphere-motion').click();settle(page,150);paused=canvas.evaluate('(c)=>c.toDataURL()');settle(page,400)
    require(canvas.get_attribute('data-motion-state')=='paused' and paused==canvas.evaluate('(c)=>c.toDataURL()'),'sphere pause freezes pixels');page.locator('#sphere-motion').click();settle(page,300);require(canvas.get_attribute('data-motion-state')=='running','sphere resumes')
    # Keyboard flow and invalid inputs.
    page.locator('#domain-input').focus();require(page.evaluate('document.activeElement.id')=='domain-input','keyboard focus input')
    page.keyboard.press('Tab');require(page.evaluate('document.activeElement.matches(".analyze-button")'),'Tab reaches Analyze')
    require(page.locator('.analyze-button').evaluate('(e)=>getComputedStyle(e).outlineStyle')!='none','visible keyboard focus on Analyze')
    page.keyboard.press('Enter');require(page.locator('#lookup-error').is_visible(),'empty domain validation')
    page.locator('#domain-input').fill('https://example.com');page.keyboard.press('Enter');require(page.locator('#lookup-error').is_visible() and page.locator('#domain-input').get_attribute('aria-invalid')=='true','URL rejected as domain')
    page.locator('#domain-input').fill('EXAMPLE.COM.');page.keyboard.press('Enter');page.locator('.result-domain').wait_for();require(page.locator('.result-domain').inner_text()=='example.com' and page.locator('.records-table tbody tr.reveal-row').count()==9,'normalization and example.com all-record response')
    require(page.locator('.data-source-tag').inner_text()=='DEMONSTRATION DATA','result demo label')
    require(page.evaluate('document.activeElement.matches(".result-domain")'),'focus transfers to result heading')
    settle(page,200);require(canvas.get_attribute('data-motion-state')=='offscreen','sphere offscreen stops on results')
    page.locator('[data-record-filter="CNAME"]').click();require('No records returned' in page.locator('#records-panel').inner_text(),'missing type distinct from failed query')
    page.locator('[data-record-filter="ALL"]').click();page.locator('[data-expand-record]').first.click();require(page.locator('[data-expand-record]').first.get_attribute('aria-expanded')=='true','record expands');settle(page,400);require(page.locator('.record-detail').first.is_visible(),'expanded record detail visible');page.locator('[data-expand-record]').first.click();settle(page,400);require(not page.locator('.record-detail').first.is_visible(),'record collapses')
    lookup(page,'atlas.test');require(page.locator('.records-table tbody tr.reveal-row').count()==11,'atlas.test all records including long TXT');settle(page,700);save(page,'02-desktop-results.png',True)
    page.locator('#records-tab').focus();page.keyboard.press('ArrowRight');require(page.locator('#analysis-panel').is_visible() and page.locator('#analysis-tab').get_attribute('aria-selected')=='true','keyboard tab switch to TTL analysis');settle(page,650);save(page,'03-desktop-analysis.png',True)
    require(page.locator('.ttl-chart .chart-fill').count()>0,'TTL bars rendered from returned records')
    compare(page);require(page.locator('.comparison-row').count()==3 and 'Cloudflare' in page.locator('.comparison-row.is-fastest').inner_text(),'three resolver responses and computed fastest')
    require('different answer sets' in page.locator('.comparison-summary').inner_text(),'sample answer difference retained');settle(page,700);save(page,'04-desktop-compare.png',True)
    compare(page,'failure.test','A');require(page.locator('.comparison-row.is-fastest').count()==0,'failed comparison has no fastest label')
    select_view(page,'history');page.locator('.history-table').wait_for();require('SAMPLE DATA & SESSION MEMORY' in page.locator('.history-total').inner_text(),'history clearly session/sample only');settle(page,650);save(page,'05-desktop-history.png',True)
    page.locator('#history-search').fill('example.org');require(page.locator('.history-table tbody tr').count()==1,'history domain filter');page.locator('[data-history-index]').first.click();page.locator('.result-domain').wait_for();require(page.locator('.result-domain').inner_text()=='example.org','history retrieval')
    select_view(page,'learn');require(page.locator('[data-learn-stage]').count()==5,'five lesson stage controls');page.locator('[data-learn-stage="4"]').click();require(page.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true','authoritative stage selectable');settle(page,350);save(page,'06-desktop-learn.png',True)
    page.locator('[data-learn-reset]').click();page.locator('[data-learn-play]').click();settle(page,1500);require(page.locator('[data-learn-play]').get_attribute('aria-pressed')=='true','educational playback starts');p1=page.locator('.learn-packet').get_attribute('transform');settle(page,500);p2=page.locator('.learn-packet').get_attribute('transform');require(p1!=p2,'educational packet travels');page.locator('[data-learn-play]').click();require(page.locator('[data-learn-play]').get_attribute('aria-pressed')=='false','educational playback pauses')
    select_view(page,'lookup');
    for domain,msg in [('empty.test','No records returned.'),('missing.test','This domain was not found.'),('timeout.test','The resolver timed out.'),('failure.test','The query could not be completed.')]:
        lookup(page,domain);require(msg in page.locator('#records-panel').inner_text(),domain+' distinct demo result')
    page.locator('[data-action="new-lookup"]').click()
    # A controlled fetch rejection exercises genuine adapter/controller loading without a backend.
    page.evaluate('() => {window.fetch = () => new Promise((_, reject) => setTimeout(() => reject(new TypeError("Offline fixture: simulated network failure")), 850));}')
    page.locator('#environment-button').click();page.locator('input[name="environment"][value="live"]').check();page.locator('#environment-form button[type="submit"]').click();page.locator('#domain-input').fill('example.com');page.locator('.analyze-button').click();
    require(page.locator('#lookup-form').get_attribute('aria-busy')=='true' and page.locator('.analyze-button').is_disabled(),'live simulated request loading and disabled submit');save(page,'09-loading-fixture.png');page.locator('#lookup-error').wait_for();require('No sample response was substituted' in page.locator('#lookup-error').inner_text() and page.locator('#environment-label').inner_text()=='Live API mode','live simulated network failure remains live');page.close()
    # Independently instantiate each actual viewport; exercise the same modules at each width.
    for width in (320,390,768,1024,1440):
        height=768 if width==1024 else (844 if width<700 else 900)
        page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1);monitor(page);page.set_content(fixture,wait_until='load');settle(page,1500)
        report={'width':width,'height':height,'views':{}}
        report['views']['home']=overflow(page);report['form_bottom']=round(page.locator('#lookup-form').bounding_box()['y']+page.locator('#lookup-form').bounding_box()['height'],1)
        title=page.locator('.hero-title .title-word').last
        report['headline']=title.evaluate('(el)=>({scroll:el.scrollWidth,client:el.clientWidth})')
        if width==390:save(page,'07-mobile-home.png',True)
        if width==1024:require(report['form_bottom']<=height,'1024x768 complete lookup form visible',report['form_bottom'])
        lookup(page,'atlas.test');settle(page,600);report['views']['results']=overflow(page)
        if width==390:save(page,'08-mobile-results.png',True)
        page.locator('#analysis-tab').click();settle(page,350);report['views']['analysis']=overflow(page)
        compare(page);settle(page,500);report['views']['compare']=overflow(page)
        if width==390:save(page,'10-mobile-compare.png',True)
        select_view(page,'history');page.locator('.history-table').wait_for();settle(page,300);report['views']['history']=overflow(page)
        select_view(page,'learn');page.locator('[data-learn-stage="4"]').click();settle(page,350);report['views']['learn']=overflow(page);report['stage5_visible']=page.locator('[data-learn-stage="4"]').is_visible()
        if width==390:save(page,'11-mobile-learn.png',True)
        results['layouts'].append(report)
        require(all(v['scroll']<=width and v['body']<=width for v in report['views'].values()) and report['stage5_visible'],f'{width}px all six views no horizontal page overflow',report)
        require(report['headline']['scroll']<=report['headline']['client']+1,f'{width}px second title line not clipped',report['headline']);page.close()
    # Real browser preference emulation, not just unit mocks.
    page=browser.new_page(viewport={'width':1024,'height':768},device_scale_factor=2,reduced_motion='reduce');monitor(page);page.set_content(fixture,wait_until='load');settle(page,300);canvas=page.locator('#network-sphere');pic=canvas.evaluate('(c)=>c.toDataURL()');settle(page,500)
    require(page.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches') and canvas.get_attribute('data-motion-state')=='reduced' and pic==canvas.evaluate('(c)=>c.toDataURL()'),'browser reduced-motion preference freezes sphere')
    require(canvas.get_attribute('data-dpr')=='1.75','browser DPR capped at 1.75')
    page.locator('.analyze-button').hover();require(page.locator('.analyze-button .button-arrow').evaluate('(e)=>getComputedStyle(e).transform')=='none','reduced-motion hover arrow remains still')
    require(page.locator('.hero-title .title-word').first.evaluate('(e)=>getComputedStyle(e).animationName')=='none','reduced-motion entrance disabled')
    select_view(page,'learn');page.locator('[data-learn-stage="4"]').click();require(page.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true','lesson stage navigation in reduced motion');page.close();browser.close()
require(not results['errors'],'zero application console errors and page exceptions in offline fixture',results['errors'])
(OUT/'browser-verification.json').write_text(json.dumps(results,indent=2))
print('TOTAL',len(results['checks']),'checks')
