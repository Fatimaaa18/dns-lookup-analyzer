"""Capture a short sampled Chromium recording, with test-only controlled demo timing.
The browser uses the same offline source fixture as the acceptance tests. No
runtime delay is installed; only this recording holds the existing sample
lookup promise until release. FFmpeg encodes actual browser screenshots.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import json, os, subprocess, time
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/cinematic-search'; OUT.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory() as tmp, sync_playwright() as p:
    tmp=Path(tmp)
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1024,'height':768},device_scale_factor=1)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.set_content(build_fixture(),wait_until='load');page.wait_for_timeout(1450)
    # Hold the original demo method for the recording only. The result is the
    # existing atlas.test sample; all labeling and UI logic are unmodified.
    page.evaluate('''()=>{const a=__modules.api.api;const original=a.lookup.bind(a);a.lookup=(...args)=>new Promise((resolve,reject)=>{window.releaseRecording=()=>original(...args).then(resolve,reject);});}''')
    page.locator('#domain-input').fill('atlas.test');frames=[];timeline=[];start=time.monotonic()
    def mark(label):timeline.append({'state':label,'seconds':round(time.monotonic()-start,3)})
    def capture(seconds):
        end=time.monotonic()+seconds
        while time.monotonic()<end:
            t=time.monotonic()-start
            name=f'frame-{len(frames):04}.jpg';page.screenshot(path=str(tmp/name),type='jpeg',quality=86,animations='allow')
            frames.append((name,t));time.sleep(max(0,.095-(time.monotonic()-start-t)))
    mark('idle');capture(.75)
    page.locator('#domain-input').press('Enter');page.wait_for_function('typeof window.releaseRecording==="function"');mark('pending (controlled sample promise)');capture(1.9)
    page.evaluate('window.releaseRecording()');page.locator('#lookup-results h1').wait_for(state='visible');mark('sample results');capture(1.5)
    page.locator('#constellation-tab').click();page.locator('.constellation-stage').scroll_into_view_if_needed();mark('constellation');capture(1.1)
    end=time.monotonic()-start
    assert page.locator('#lookup-results .results-topline .data-source-tag').inner_text()=='DEMONSTRATION DATA'
    assert not errors,errors
    browser.close()
    concat=[]
    for i,(name,t) in enumerate(frames):
        duration=(frames[i+1][1] if i+1<len(frames) else end)-t
        concat.extend([f"file '{name}'",f'duration {max(.04,duration):.5f}'])
    concat.append(f"file '{frames[-1][0]}'")
    (tmp/'frames.txt').write_text('\n'.join(concat)+'\n')
    video=OUT/'lookup-motion-demo.mp4'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(tmp/'frames.txt'),'-vf','fps=24,format=yuv420p','-c:v','libx264','-crf','21','-movflags','+faststart',str(video)],check=True)
    (OUT/'recording-evidence.json').write_text(json.dumps({'method':'Timestamped screenshots of actual Chromium rendering, encoded at 24fps; source sampling is variable cadence, not a 24fps performance measurement.','sample':'atlas.test (existing demonstration data)','timing':'The demonstration promise is held only in the test recording to make pending state visible. Runtime has no minimum duration.','captured_frames':len(frames),'captured_seconds':round(end,3),'timeline':timeline,'errors':errors,'file':video.name},indent=2))
    print(f'{len(frames)} browser frames captured over {end:.2f}s; {video.name}')
