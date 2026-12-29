"""Regenerate standalone index.html + race.html from src/game/main.js.
Run after editing main.js:  python3 scripts/make-standalone.py

The page uses an importmap: bare specifiers 'three' and 'three/addons/...'
resolve to jsdelivr (three@0.170.0). This is REQUIRED because the addon
modules themselves import from bare 'three' internally — without the
importmap the browser throws "Failed to resolve module specifier three".
"""
import re

IMPORTMAP = """<script type="importmap">
{"imports":{
"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
"three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
}}
</script>
"""

html = open('index.html').read()
js = open('src/game/main.js').read()
assert "from 'three'" in js and "three/addons/" in js, 'expected bare import specifiers in main.js'
js = js.replace('</script>', '<\\/script>')

# importmap must exist before any module loads -> put it in <head>
html = re.sub(r'<script type="importmap">.*?</script>\n?', '', html, flags=re.S)
html = html.replace('</head>', IMPORTMAP + '  </head>', 1)
assert html.count('type="importmap"') == 1

# strip any previous module script (src-tag or inline block) before </body>
html = re.sub(r'<script type="module" src="/src/game/main.js"></script>\n?', '', html)
html = re.sub(r'<script type="module">.*?</script>\s*(?=</body>)', '', html, flags=re.S)

html = html.replace('</body>', '<script type="module">\n' + js + '\n</script>\n</body>')
open('index.html', 'w').write(html)
open('race.html', 'w').write(html)
print('index.html + race.html regenerated:', len(html), 'bytes | importmap OK')
