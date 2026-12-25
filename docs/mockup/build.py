"""Writes index.html. Code lines and tick counts are generated so they stay exact."""
ICON = {
 "search":'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
 "files":'<path d="M15 2H9a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7z"/><path d="M15 2v5h5M7 7H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3"/>',
 "branch":'<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="7" r="2.5"/><path d="M6 7.5v9M18 9.5c0 4-5 4-12 5.5"/>',
 "play":'<path d="M7 4.5v15l12-7.5z"/>',
 "blocks":'<path d="M3 10h11v11H5a2 2 0 0 1-2-2zM8.500 10v11M3 15.500h11"/><rect x="14.500" y="3" width="6.500" height="6.500" rx="1"/>',
 "halo":'<ellipse cx="12" cy="5" rx="7" ry="2.500"/><path d="M5 11.500h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM9.500 15v1.500M14.500 15v1.500"/>',
 "user":'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-6.500 8-6.500s8 2.500 8 6.500"/>',
 "gear":'<circle cx="12" cy="12" r="3"/><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>',
 "x":'<path d="m6 6 12 12M18 6 6 18"/>', "min":'<path d="M5 12h14"/>', "max":'<rect x="5" y="5" width="14" height="14" rx="1"/>',
 "right":'<path d="m9 5 7 7-7 7"/>', "down":'<path d="m6 9 6 6 6-6"/>',
 "flask":'<path d="M9 3h6M10 3v6.500L4.700 18.300A1.800 1.800 0 0 0 6.300 21h11.400a1.800 1.800 0 0 0 1.600-2.700L14 9.500V3M7.500 15h9"/>',
 "mic":'<rect x="9" y="2.500" width="6" height="12" rx="3"/><path d="M5 11.500a7 7 0 0 0 14 0M12 18.500V22"/>',
}
def ic(n, c=""): return f'<svg class="i {c}" viewBox="0 0 24 24" aria-hidden="true">{ICON[n]}</svg>'
def wave(hs, h, step):
    return f'<svg class="wave" viewBox="0 0 {len(hs)*step} {h}">' + "".join(
        f'<rect x="{i*step}" y="{(h-v)/2}" width="{step/2}" height="{v}" rx="{step/4}"/>' for i,v in enumerate(hs)) + '</svg>'
K=lambda s:f'<span class="k">{s}</span>'; F=lambda s:f'<span class="f">{s}</span>'; S=lambda s:f'<span class="s">{s}</span>'
T=lambda s:f'<span class="t">{s}</span>'; C=lambda s:f'<span class="c">{s}</span>'
code=[
 f'{K("import")} {{ db }} {K("from")} {S(chr(34)+"../lib/db"+chr(34))};',
 f'{K("import type")} {{ {T("OrderRow")} }} {K("from")} {S(chr(34)+"../types"+chr(34))};',
 '',
 C('// Latest orders, each with its customer name'),
 f'{K("export async function")} {F("getRecentOrders")}(limit = {T("100")}) {{',
 f'  {K("const")} orders = {K("await")} db.order.{F("findMany")}({{',
 '    take: limit,',
 f'    orderBy: {{ createdAt: {S(chr(34)+"desc"+chr(34))} }},',
 '  });','',
 f'  {K("const")} rows: {T("OrderRow")}[] = [];','',
 f'  {K("for")} ({K("const")} order {K("of")} orders) {{',
 f'    {K("const")} customer = <span class="q">{K("await")} db.customer.{F("findUnique")}</span>({{',
 '      where: { id: order.customerId },','    });',
 f'    rows.{F("push")}({{ ...order, customer: customer?.name }});',
 '  }','',f'  {K("return")} rows;','}']
notes={6:'runs once',14:'runs for every order'}
lines="".join(f'<div class="l {"hot" if n==14 else "loop" if 13<=n<=18 else ""}" data-n="{n}"><span>{t}</span>'
  +(f'<span class="note">{notes[n]}</span>' if n in notes else '')+'</div>' for n,t in enumerate(code,1))
html=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Halo in VS Code</title><link rel="stylesheet" href="style.css"></head><body>
<header class="title"><div class="menu"><span>File</span><span>Edit</span><span>Selection</span><span>View</span><span>Go</span><span>Run</span><span>Terminal</span></div>
<div class="search">{ic("search")}chai-store</div><div class="win">{ic("min")}{ic("max")}{ic("x")}</div></header>
<aside class="activity">{ic("files")}{ic("search")}{ic("branch")}{ic("play")}{ic("blocks")}{ic("halo","on")}{ic("user","push")}{ic("gear")}</aside>
<main class="editor"><div class="tabs"><div class="tab on"><span class="ts">TS</span>orders.ts {ic("x")}</div><div class="tab"><span class="ts">TS</span>db.ts</div></div>
<div class="crumbs">src {ic("right")} services {ic("right")} orders.ts {ic("right")} getRecentOrders</div>
<div class="code">{lines}</div>
<section class="term"><nav><span>Problems</span><span>Output</span><span class="on">Terminal</span></nav><div class="log"><div><i>GET /orders</i></div><div>SELECT * FROM "Order" ORDER BY "createdAt" DESC LIMIT 100<b>× 1</b></div><div>SELECT * FROM "Customer" WHERE "id" = $1<b class="y">× 100</b></div></div></section></main>
<section class="halo"><div class="head"><strong>Halo</strong><span class="lang">Hinglish {ic("down")}</span>{ic("x")}</div>
<div class="ask"><img src="../../media/mascot.png" alt="Halo mascot"><h1>100 orders load karne par kitni queries chalengi?</h1></div>
<div class="reply"><div class="who">You {wave([4,8,13,7,15,10,5,12,16,9,5,11,7,4],16,5.6)} 0:06</div><p>पहले एक, फिर हर order के लिए एक और। तो 101?</p></div>
<p class="answer">Bilkul sahi. Loop mein <em>findUnique</em> har order ke liye ek alag query chalata hai. Ise N+1 problem kehte hain.</p>
<div class="count"><div><div class="row"><span>Line 6, orders</span><span>1</span></div><div class="ticks one"><i></i></div>
<div class="row y" id="target"><span>Line 14, customers</span><span>100</span></div><div class="ticks">{"<i></i>"*100}</div></div>
<div class="total"><span>queries</span><b>101</b></div></div>
<div class="try"><h2>Ab tum try karo: 101 ko 2 bana do.</h2><p>Sandbox tumhare project ki safe copy hai. Asli code nahi badlega.</p>
<div class="act"><button class="cta">{ic("flask")}Try a fix in sandbox</button><span class="goal"><i></i><i></i>Goal: 2 queries</span></div></div>
<div class="dock"><button class="mic" aria-label="Stop listening">{ic("mic")}</button>{wave([6,12,20,10,26,16,8,22,28,14,9,18,24,11,6,15,8,5],28,6.6)}<span>Sun raha hoon…</span><kbd>Voice by Sarvam</kbd></div></section>
<footer class="status"><span>{ic("branch")}main</span><span>Halo: sandbox ready</span><span class="push">Ln 14, Col 22</span><span>Spaces: 2</span><span>UTF-8</span><span>TypeScript</span></footer>
<svg id="link"></svg><script>
// Ties the highlighted line to the tick block it produces.
// Waits for fonts: swapping them shifts the layout.
document.fonts.ready.then(()=>{{
const a=document.querySelector(".hot").getBoundingClientRect(),b=document.querySelector("#target").getBoundingClientRect();
const y=a.top+a.height/2,t=b.top+b.height/2-1,x=a.right,m=x+16,r=Math.min(8,Math.abs(t-y)/2),d=Math.sign(t-y);
const p=Math.abs(t-y)<2?`M${{x}} ${{y}}H${{b.left-9}}`:`M${{x}} ${{y}}H${{m-r}}Q${{m}} ${{y}} ${{m}} ${{y+d*r}}V${{t-d*r}}Q${{m}} ${{t}} ${{m+r}} ${{t}}H${{b.left-9}}`;
document.querySelector("#link").innerHTML=`<path d="${{p}}" fill="none" stroke="#f6d277" stroke-width="2"/><circle cx="${{b.left-9}}" cy="${{t}}" r="3.5" fill="#f6d277"/>`;
}});
</script></body></html>'''
open("index.html","w").write(html)
