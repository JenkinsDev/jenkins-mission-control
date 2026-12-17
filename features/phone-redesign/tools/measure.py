#!/usr/bin/env python3
"""Print the computed styles and boxes of elements in a phone mock.

Usage:
  python3 features/phone-redesign/tools/measure.py SELECTOR [SELECTOR ...]
      [--mock design/phone-ui-r29.html] [--phone 0] [--page 0|1|2]
      [--setup "js run first"] [--all]

Selectors are searched inside one phone (default the first). --page scrolls
that phone to Home (0), Environments (1) or Kanban (2) first. --setup runs
extra JavaScript after the page loads, with `ph` set to the phone element,
for example to open a sheet: --setup "ph.querySelector('[data-plus]').click()".
Without --all only the first match of each selector is printed.

Boxes are in CSS px relative to the phone's top-left corner. One CSS px in
the mock is one dp in the app. The phone is 390 wide.
"""
import argparse, json, os, re, subprocess, sys, tempfile

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
HERE = os.path.dirname(os.path.abspath(__file__))
PROPS = ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "color",
         "background-color", "background-image", "opacity", "padding", "margin", "gap",
         "border-radius", "border-top", "border-bottom", "border-left", "box-shadow",
         "display", "flex-direction", "align-items", "justify-content", "text-align",
         "white-space", "text-overflow", "-webkit-line-clamp", "transform"]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("selectors", nargs="+")
    ap.add_argument("--mock", default=os.path.join(HERE, "..", "design", "phone-ui-r29.html"))
    ap.add_argument("--phone", type=int, default=0)
    ap.add_argument("--page", type=int)
    ap.add_argument("--setup", default="")
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args()
    mock = os.path.abspath(a.mock)
    src = open(mock).read()
    js = """
;(()=>{ setTimeout(()=>{ const out = []; try {
  document.querySelectorAll('*').forEach(e => { e.style.transition = 'none'; });
  const ph = document.querySelectorAll('.phone')[%(phone)d];
  %(page)s
  %(setup)s
  const pr = ph.getBoundingClientRect();
  for (const sel of %(sels)s) {
    const els = [...ph.querySelectorAll(sel)].slice(0, %(n)s);
    if (!els.length) { out.push({ selector: sel, found: 0 }); continue; }
    els.forEach((e, i) => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); const st = {};
      %(props)s.forEach(p => { const v = cs.getPropertyValue(p); if (v && v !== 'none' && v !== 'normal' && v !== '0px' && v !== 'auto') st[p] = v; });
      out.push({ selector: sel, index: i, text: (e.innerText || '').trim().slice(0, 60),
        box: { x: Math.round((r.left - pr.left) * 10) / 10, y: Math.round((r.top - pr.top) * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }, style: st }); });
  } } catch (err) { out.push({ error: String(err) }); }
  document.body.setAttribute('data-measure', JSON.stringify(out)); }, 400); })();
""" % {"phone": a.phone,
       "page": "" if a.page is None else "const pg = ph.querySelector('.pages'); pg.style.scrollSnapType = 'none'; pg.scrollLeft = %d * pg.clientWidth; pg.dispatchEvent(new Event('scroll'));" % a.page,
       "setup": a.setup, "sels": json.dumps(a.selectors), "n": "Infinity" if a.all else "1", "props": json.dumps(PROPS)}
    i = src.rindex("</script>")
    fd, tmp = tempfile.mkstemp(suffix=".html", dir=os.path.dirname(mock))
    with os.fdopen(fd, "w") as f:
        f.write(src[:i] + js + src[i:])
    try:
        dom = subprocess.run([CHROME, "--headless=new", "--allow-file-access-from-files", "--window-size=1400,1200",
                              "--virtual-time-budget=3000", "--dump-dom", "file://" + tmp],
                             capture_output=True, text=True, timeout=60).stdout
    finally:
        os.remove(tmp)
    m = re.search(r'data-measure="([^"]*)"', dom)
    if not m:
        sys.exit("No measurement came back. Check the selector and the --setup script.")
    data = json.loads(m.group(1).replace("&quot;", '"').replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">"))
    print(json.dumps(data, indent=1, ensure_ascii=False))

if __name__ == "__main__":
    main()
