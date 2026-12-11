"""Sample real Chromium frames for a short command palette demonstration.
Uses the development offline fixture; this is not a performance benchmark.
Requires Python Playwright, Chromium and ffmpeg (verification only).
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import os, subprocess
from playwright.sync_api import sync_playwright
from offline_browser_fixture import build_fixture

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'screenshots/command-palette/command-palette-demo.mp4'
with TemporaryDirectory() as temp, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1024,'height':768},device_scale_factor=1)
    page.set_content(build_fixture(),wait_until='load');page.wait_for_timeout(1000)
    frames=0
    def capture(n):
        global frames
        for _ in range(n):
            page.screenshot(path=str(Path(temp)/f'frame-{frames:03d}.jpg'),type='jpeg',quality=86,animations='allow')
            frames+=1;page.wait_for_timeout(85)
    page.locator('#domain-input').focus();capture(5)
    page.keyboard.press('Control+k');capture(9)
    page.keyboard.press('ArrowDown');capture(5)
    page.keyboard.press('ArrowDown');capture(5)
    page.locator('#command-search').fill('ttl cache');capture(10)
    page.keyboard.press('Enter');capture(10)
    page.keyboard.press('Control+k');capture(7)
    page.locator('#command-search').fill('focus domain');capture(7)
    page.keyboard.press('Enter');capture(8)
    browser.close()
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-framerate','8','-i',str(Path(temp)/'frame-%03d.jpg'),'-c:v','libx264','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT)],check=True)
    print(f'{frames} actual browser frames; {frames/8:.2f} seconds at 8 fps; {OUT}')
