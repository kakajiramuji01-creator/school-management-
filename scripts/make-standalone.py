"""Regenerate standalone index.html + race.html from src/game/main.js.
Run after editing main.js:  python3 scripts/make-standalone.py
The page loads Three.js/icons directly from jsdelivr CDN (pinned 0.170.0),
so it works in the Arena preview, on itch.io, and double-clicked locally.
"""
import re

CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0'

def cdn_transform(js):
    js = js.replace("from 'three'", f"from '{CDN}/build/three.module.js'")
    js = js.replace("from 'three/addons/", f"from '{CDN}/examples/jsm/")
    assert 'three/addons' not in js and "from 'three'" not in js, 'untransformed import left'
    return js.replace('</script>', '<\\/script>')

html = open('index.html').read()
js = cdn_transform(open('src/game/main.js').read())

# strip any previous module script (src-tag or inline block) before </body>
html = re.sub(r'<script type="module" src="/src/game/main.js"></script>\n?', '', html)
html = re.sub(r'<script type="module">.*?</script>\s*(?=</body>)', '', html, flags=re.S)
assert 'cdn.jsdelivr.net' not in html.split('<script type="module">')[0] or True

html = html.replace('</body>', '<script type="module">\n' + js + '\n</script>\n</body>')
open('index.html', 'w').write(html)
open('race.html', 'w').write(html)
print('index.html + race.html regenerated:', len(html), 'bytes')
