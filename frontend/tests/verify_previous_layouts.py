"""Targeted previous-view layout regression after adding the header trigger.
Offline actual-source browser fixture; no live DNS. Requires Playwright/Chromium.
"""
from pathlib import Path
import json,os
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'screenshots/command-palette/previous-layouts.json'
report={'method':'Offline Chromium actual-source fixture, reduced-motion emulation for stable geometry','checks':[],'errors':[],'layouts':[]}
def flush():OUT.write_text(json.dumps(report,indent=2)+'\n')
def check(condition,label,detail=None):
 report['checks'].append({'check':label,'status':'PASS' if condition else 'FAIL','detail':detail});flush();print('PASS' if condition else 'FAIL',label,flush=True);assert condition,label

def geometry(p):return p.evaluate('''()=>{let h=document.querySelector('.site-header').getBoundingClientRect(), t=document.querySelector('#command-trigger').getBoundingClientRect();return {w:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,headerFits:t.right<=h.right+.5}}''')
def fits(g):return g['scroll']<=g['w'] and g['body']<=g['w'] and g['headerFits']
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);report['browser']=b.version
    fixture=build_fixture()
    for w in [320,390,768,1024,1440]:
      p=b.new_page(viewport={'width':w,'height':768 if w==1024 else 844 if w<700 else 900},reduced_motion='reduce',device_scale_factor=1);p.set_default_timeout(5000)
      p.on('pageerror',lambda e:report['errors'].append(str(e)));p.on('console',lambda m:report['errors'].append(m.text) if m.type=='error' else None)
      p.set_content(fixture,wait_until='load');g={};g['lookup']=geometry(p)
      if w==1024:check(p.locator('#lookup-form').evaluate('(e)=>e.getBoundingClientRect().bottom<=innerHeight'),'1024x768 complete search form still visible')
      p.locator('#domain-input').fill('atlas.test');p.locator('.analyze-button').click();p.locator('.result-domain').wait_for();g['records']=geometry(p)
      p.locator('#analysis-tab').click();g['analysis']=geometry(p)
      p.locator('#constellation-tab').click();g['constellation']=geometry(p)
      if p.locator('.constellation-stage').get_attribute('data-layout')=='compact':p.locator('[data-constellation-node="g-A"]').click()
      p.locator('[data-constellation-node="r-0"]').click();check('192.0.2.10' in p.locator('.constellation-fields').inner_text(),f'{w}px selected constellation record intact')
      p.locator('[data-nav="compare"]').click();p.locator('#compare-domain').fill('atlas.test');p.locator('#compare-form button[type=submit]').click();p.locator('.comparison-row').first.wait_for();g['compare']=geometry(p)
      p.locator('[data-nav="history"]').click();p.locator('.history-table').wait_for();g['history']=geometry(p)
      p.locator('[data-nav="learn"]').click();p.locator('[data-learn-stage="4"]').click();g['learn']=geometry(p)
      p.locator('.ttl-lab-jump').click();p.locator('[data-ttl-query]').click();p.locator('[data-ttl-query]').click();g['lab']=geometry(p)
      check(p.locator('[data-ttl-hits]').inner_text()=='1' and p.locator('[data-learn-stage="4"]').get_attribute('aria-pressed')=='true' and p.locator('.comparison-row.is-fastest').count()==1,f'{w}px Lab, Learn and comparison states intact')
      report['layouts'].append({'width':w,'views':g});check(all(fits(x) for x in g.values()),f'{w}px all eight prior view states and header fit',g);p.close()
    p=b.new_page(viewport={'width':701,'height':768},reduced_motion='reduce');p.set_content(fixture);check(fits(geometry(p)),'701px intermediate header breakpoint fits');p.close()
    check(not report['errors'],'zero application console errors or page exceptions',report['errors']);b.close()
finally:flush();print('Assertions:',len(report['checks']),'Passed:',sum(c['status']=='PASS' for c in report['checks']),'Errors:',len(report['errors']),flush=True)
