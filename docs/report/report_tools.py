"""Tables, drawings and page style for the report. The text is in build_report.py."""
import html, json, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; A, B, GREY = "#2a78d6", "#d63d7c", "#8a94a3"
read = lambda n: json.load(open(ROOT / f"results/{n}.json", encoding="utf-8"))
m = json.load(open(ROOT / "web/data/metrics.json", encoding="utf-8")); c, low, full = m["comparison"], m["low_data"], m["full_test"]
a, b, xgb, sd = m["model_a"], m["model_b"], c["all_data"]["XGBoost alone"], c["small_data"]
pct = lambda v, d=1: f"{v * 100:.{d}f}%"
f3 = lambda v: f"{v:.3f}"


def table(caption, head, rows, cls=""):
    global n_table; n_table += 1
    return (f'<figure class="t {cls}"><figcaption><b>Table {n_table}.</b> {caption}</figcaption><table><thead><tr>{"".join(f"<th>{h}</th>" for h in head)}</tr></thead><tbody>'
            + "".join(f'<tr>{"".join(f"<{t}>{x}</{t}>" for t, x in zip(["th"] + ["td"] * len(r), r))}</tr>' for r in rows) + "</tbody></table></figure>")


def figure(svg, caption):
    global n_fig; n_fig += 1
    return f'<figure>{svg}<figcaption><b>Figure {n_fig}.</b> {caption}</figcaption></figure>'


n_table = n_fig = 0


def bars(groups, longest, show, height=13, label=150, width=640, legend=True):
    """Pairs of horizontal bars: groups = [(name, [(colour, value), ...])]."""
    out, y, room = [], (22 if legend else 4), width - label - 60
    if legend:
        out.append(f'<rect x="{label}" y="3" width="10" height="10" rx="2" fill="{A}"/><text x="{label + 15}" y="12">Model A</text><rect x="{label + 75}" y="3" width="10" height="10" rx="2" fill="{B}"/><text x="{label + 90}" y="12">Model B</text>')
    for name, vs in groups:
        out.append(f'<text x="{label - 10}" y="{y + len(vs) * (height + 2) / 2 + 3}" text-anchor="end">{html.escape(name)}</text>')
        for colour, v in vs:
            w = max(1.5, v / longest * room); r = min(3, w / 2)
            out.append(f'<path d="M{label} {y}h{w - r:.1f}a{r} {r} 0 0 1 {r} {r}v{height - 2 * r}a{r} {r} 0 0 1 -{r} {r}h-{w - r:.1f}z" fill="{colour}"/><text x="{label + w + 6:.1f}" y="{y + height - 3}" class="v">{show(v)}</text>')
            y += height + 2
        y += 9
    return f'<svg viewBox="0 0 {width} {y}" role="img"><line x1="{label}" x2="{label}" y1="{18 if legend else 0}" y2="{y - 6}" stroke="#c9d0da"/>{"".join(out)}</svg>'


def flow(boxes, colour, y=0):
    """A row of boxes joined by arrows: [(title, small text), ...]."""
    n, gap = len(boxes), 16; w = (660 - gap * (n - 1)) / n; s = ""
    for i, (t, sub) in enumerate(boxes):
        x = i * (w + gap); lines = sub.split("|")
        s += f'<rect x="{x:.1f}" y="{y}" width="{w:.1f}" height="56" rx="6" fill="{colour}" fill-opacity=".09" stroke="{colour}" stroke-width="1"/><text x="{x + w / 2:.1f}" y="{y + 17}" text-anchor="middle" class="b">{t}</text>'
        s += "".join(f'<text x="{x + w / 2:.1f}" y="{y + 31 + 11 * k}" text-anchor="middle" class="s">{l}</text>' for k, l in enumerate(lines))
        if i < n - 1:
            s += f'<path d="M{x + w + 2:.1f} {y + 28}h{gap - 5}m-4 -3.5l4 3.5l-4 3.5" fill="none" stroke="#5b6675" stroke-width="1.2"/>'
    return s


def council():
    """Model A: five voters around one accident, then the coordinator."""
    rows = [("Decision trees (XGBoost)", "all 37 inputs", "3.0"), ("Environment agent", "weather, light, visibility", "1.5"), ("Infrastructure agent", "road type, what is nearby", "1.2"), ("Spatial agent", "latitude, longitude", "1.0"), ("Temporal agent", "day, month, hour", "1.0")]
    s = f'<rect x="0" y="62" width="104" height="56" rx="6" fill="#fff" stroke="#5b6675"/><text x="52" y="87" text-anchor="middle" class="b">One accident</text><text x="52" y="101" text-anchor="middle" class="s">facts as text</text>'
    for i, (t, sub, w) in enumerate(rows):
        y = i * 36 + 3
        s += f'<path d="M104 90C130 90 126 {y + 15} 150 {y + 15}" fill="none" stroke="#9aa5b4"/><rect x="150" y="{y}" width="270" height="30" rx="6" fill="{A}" fill-opacity="{.2 if i == 0 else .08}" stroke="{A}"/><text x="162" y="{y + 19}" class="b">{t}</text><text x="410" y="{y + 19}" text-anchor="end" class="s">{sub}</text>'
        s += f'<path d="M420 {y + 15}C462 {y + 15} 462 90 500 90" fill="none" stroke="{A}" stroke-width="{float(w) * 1.1:.1f}" stroke-opacity=".55"/><text x="428" y="{y + (11 if i < 3 else 28)}" class="v">{w}</text>'
    return s + f'<rect x="500" y="52" width="160" height="76" rx="6" fill="{A}" fill-opacity=".09" stroke="{A}"/><text x="580" y="73" text-anchor="middle" class="b">Coordinator (rules)</text><text x="580" y="89" text-anchor="middle" class="s">weight x confidence x</text><text x="580" y="100" text-anchor="middle" class="s">1.2 for severity 1 and 4,</text><text x="580" y="111" text-anchor="middle" class="s">highest score wins</text>'


CSS = """@page{size:A4;margin:18mm 19mm 17mm;@bottom-center{content:counter(page);font:9pt Calibri,Arial,sans-serif;color:#4b5665}}*{box-sizing:border-box}body{font:10.4pt/1.46 Cambria,Georgia,serif;color:#1c232d;margin:0}h1{font-size:17.5pt;line-height:1.2;margin:0 0 5pt;text-wrap:balance}
h2{font-size:13pt;margin:15pt 0 4pt;break-after:avoid}h3{font-size:10.8pt;margin:9pt 0 2pt;break-after:avoid}p{margin:0 0 6pt;orphans:3;widows:3}ul,ol{margin:0 0 6pt;padding-left:15pt}li{margin-bottom:2.5pt}
.by{color:#4b5665;margin-bottom:10pt}.abs{border:1px solid #d5dbe4;border-radius:5pt;padding:8pt 11pt;margin:0 0 8pt}.abs p{margin:0}figure{margin:8pt 0 10pt;break-inside:avoid}figcaption{font-size:9pt;color:#3d4756;margin:3pt 0;line-height:1.35}
table{border-collapse:collapse;width:100%;font:8.7pt/1.33 Calibri,Arial,sans-serif}th,td{text-align:left;vertical-align:top;padding:3pt 6pt 3pt 0;border-bottom:.6pt solid #d5dbe4}thead th{border-bottom:1pt solid #6b7685}tbody th{font-weight:600}
.n td{font-variant-numeric:tabular-nums}.n td,.n thead th:not(:first-child){text-align:right;padding-right:4pt}svg{width:100%;height:auto;display:block;font:10.5px Calibri,Arial,sans-serif}svg text{fill:#1c232d}svg .v{font-size:9.8px;fill:#3d4756}svg .s{font-size:9.6px;fill:#3d4756}svg .b{font-weight:600}
img{width:100%;border-radius:4pt;display:block}.refs{font-size:9pt;line-height:1.36;padding-left:17pt}.refs li{margin-bottom:2pt}.help{font-size:9pt;line-height:1.36;margin-top:6pt}code{font:9pt Consolas,monospace}a{color:inherit;text-decoration:none}"""


def make_pdf(title, parts):
    (HERE / "report.html").write_text(f'<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>{title}</title><style>{CSS}</style><body>{"".join(parts)}</body></html>', encoding="utf-8")
    chrome = next(p for p in ("C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe") if Path(p).exists())
    subprocess.run([chrome, "--headless", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files", f"--print-to-pdf={HERE / 'report.pdf'}", (HERE / "report.html").as_uri()], check=True, capture_output=True, timeout=90)
    print("wrote", HERE / "report.pdf")
