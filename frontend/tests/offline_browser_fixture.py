"""Offline fixture for local browser verification; not a runtime build. See VERIFICATION.md."""
from pathlib import Path
import re,base64,json
ROOT=Path(__file__).resolve().parents[1]
def asset(name):
    return 'data:image/svg+xml;base64,'+base64.b64encode((ROOT/name).read_bytes()).decode()
def build_fixture(mode='demo'):
    html=(ROOT/'index.html').read_text()
    # Local offline rendering fixture only: do not request external font URLs or navigate.
    html=re.sub(r'<link\b[^>]*(?:fonts\.googleapis|fonts\.gstatic|rel="icon")[^>]*>','',html)
    for name in ('style.css','learn.css','cinematic.css','constellation.css','ttl-lab.css','command-palette.css'):
        css=(ROOT/name).read_text()
        css=re.sub(r'url\("\./(assets/[^" ]+)"\)',lambda m:f'url("{asset(m[1])}")',css)
        html=html.replace(f'<link rel="stylesheet" href="./{name}">',f'<style>\n{css}\n</style>')
    html=html.replace('src="./assets/network-fallback.svg"',f'src="{asset("assets/network-fallback.svg")}"')
    html=html.replace('<script src="./config.js"></script>','<script>'+ (ROOT/'config.js').read_text()+'\nwindow.DNS_ATLAS_CONFIG=Object.freeze({...window.DNS_ATLAS_CONFIG,mode:'+json.dumps(mode)+'});</script>')
    html=html.replace('<script type="module" src="./script.js"></script>','')
    js=[]
    # Module scopes retained by IIFE. Static named imports point to the original module exports.
    for name in ('fixtures','record-utils','all-lookup','api','sphere','motion','lookup-motion','learn','constellation-model','constellation','ttl-model','ttl-lab','command-model','command-palette','script'):
        code=(ROOT/(name+'.js')).read_text()
        exports=[]
        def imports(m):
            return 'const {'+m[1]+'}=__modules['+json.dumps(m[2])+'];'
        code=re.sub(r'import\s*\{([\s\S]*?)\}\s*from\s*[\'"]\./([^\'"]+)\.js[\'"]\s*;',imports,code)
        def export_list(m):
            exports.extend(x.strip() for x in m[1].split(',') if x.strip()); return ''
        code=re.sub(r'export\s*\{([^}]+)\}\s*;',export_list,code)
        def export_def(m):
            exports.append(m[2]); return m[1]+' '+m[2]
        code=re.sub(r'export\s+(class|(?:async\s+)?function|const)\s+(\w+)',export_def,code)
        js.append('__modules['+json.dumps(name)+']=(()=>{\n"use strict";\n'+code+'\nreturn {'+','.join(exports)+'};\n})();')
    return html.replace('</body>','<script>\nconst __modules={};\n'+'\n'.join(js)+'\n</script></body>')
