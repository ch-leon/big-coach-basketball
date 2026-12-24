export const ART_LAB_CSS = `
html,body { overflow: auto; height: auto; min-height:100%; background:#101b28; }
#game-root,#ui-root { display:none; }
.art-lab { --gold:#f5cf59; --muted:#9baebb; max-width:1360px; margin:auto; padding:26px 28px 38px; color:#edf0e9; }
.art-lab * { box-sizing:border-box; }
.art-lab [hidden] { display:none !important; }
.art-lab .contact-controls { display:flex; flex-wrap:wrap; align-items:end; gap:8px; margin:10px 0 14px; }
.art-lab .contact-controls label { min-width:180px; flex:1; }
.art-lab .mode-switch { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; }
.art-lab.recognition .pitch { height:390px; }
.art-lab header { display:flex; align-items:center; justify-content:space-between; gap:20px; margin-bottom:24px; }
.art-lab .eyebrow { color:var(--gold); font:600 12px 'IBM Plex Mono',monospace; letter-spacing:2px; text-transform:uppercase; margin:0 0 7px; }
.art-lab h1 { font:600 42px/1 'Barlow Condensed',sans-serif; margin:0; text-transform:uppercase; letter-spacing:.5px; }
.art-lab .intro { color:var(--muted); font-size:13px; margin:9px 0 0; }
.art-lab a { color:#e5e9e4; text-decoration:none; border-bottom:1px solid #53616c; padding:8px 0; font-size:13px; }
.art-lab button,.art-lab select { font:500 13px 'IBM Plex Sans',sans-serif; min-height:42px; color:#e9eee7; background:#203141; border:1px solid #40515c; border-radius:5px; padding:8px 13px; cursor:pointer; }
.art-lab button:hover,.art-lab select:hover { border-color:var(--gold); }
.art-lab button:focus-visible,.art-lab select:focus-visible,.art-lab input:focus-visible,.art-lab a:focus-visible { outline:2px solid var(--gold); outline-offset:3px; }
.art-lab button[aria-pressed=true],.art-lab button.primary { background:var(--gold); border-color:var(--gold); color:#17212d; }
.art-lab .topline,.art-lab .transport { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.art-lab .topline { margin-bottom:12px; justify-content:space-between; }
.art-lab .toggle { display:flex; gap:6px; }
.art-lab .stage { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.art-lab .stage.solo { grid-template-columns:1fr; }
.art-lab .panel { position:relative; background:#203c33; border:1px solid #40554b; border-radius:8px; overflow:hidden; }
.art-lab .panel figcaption { position:absolute; top:13px; left:15px; z-index:1; font:600 12px 'IBM Plex Mono',monospace; letter-spacing:1px; background:#101b28df; border-radius:3px; padding:8px 10px; }
.art-lab .panel.new figcaption { color:var(--gold); }
.art-lab figure { margin:0; }
.art-lab canvas { display:block; width:100%; image-rendering:pixelated; }
.art-lab .pitch { height:310px; }
.art-lab .transport { margin:14px 0 0; padding-bottom:15px; border-bottom:1px solid #2b3d49; }
.art-lab .transport .phase { color:var(--gold); min-width:110px; font:600 15px 'Barlow Condensed',sans-serif; text-transform:uppercase; }
.art-lab input[type=range] { flex:1; min-width:100px; accent-color:var(--gold); }
.art-lab .beats { display:flex; gap:6px; flex-wrap:wrap; margin:12px 0 25px; }
.art-lab .beats button { font-size:12px; padding:5px 11px; min-height:36px; }
.art-lab .workbench { display:grid; grid-template-columns:minmax(250px, .8fr) minmax(300px, 1.2fr); gap:28px; }
.art-lab h2 { font:600 24px 'Barlow Condensed',sans-serif; margin:0 0 5px; text-transform:uppercase; }
.art-lab .note { font-size:12px; line-height:1.6; color:var(--muted); margin:4px 0 14px; }
.art-lab .fields { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.art-lab label { display:flex; flex-direction:column; gap:5px; font-size:12px; color:var(--muted); }
.art-lab select { width:100%; }
.art-lab .transport select { width:auto; }
.art-lab .check { flex-direction:row; align-items:center; min-height:42px; color:#edf0e9; }
.art-lab .check input { accent-color:var(--gold); width:18px; height:18px; }
.art-lab .lineup { height:144px; background:#192b36; border-radius:6px; border:1px solid #304551; }
.art-lab footer { color:var(--muted); margin-top:24px; font-size:12px; border-top:1px solid #2b3d49; padding-top:15px; }
@media (min-width:1100px) { .art-lab .pitch { height:370px; } }
@media (max-width:700px) { .art-lab { padding:16px 12px; } .art-lab h1 { font-size:32px; } .art-lab header { margin-bottom:16px; } .art-lab .stage { grid-template-columns:1fr; } .art-lab .pitch { height:220px; } .art-lab .workbench { grid-template-columns:1fr; gap:22px; } .art-lab .intro { max-width:250px; } }
@media (max-height:500px) and (min-width:701px) { .art-lab { padding:10px 16px 24px; } .art-lab header { margin-bottom:9px; } .art-lab h1 { font-size:28px; } .art-lab .eyebrow,.art-lab .intro { display:none; } .art-lab .topline { margin-bottom:7px; } .art-lab .pitch { height:205px; } .art-lab .transport { margin-top:8px; padding-bottom:7px; } .art-lab .beats { margin-bottom:16px; } }
@media (max-height:500px) and (min-width:701px) { .art-lab.recognition .pitch { height:340px; } }

/* Study 06. Only the fields reflow. Each player has the match's off-centre pivot. */
body:has(> .art-lab.chibi) { overflow:visible; }
.art-lab.chibi { --gold:#9ff6d8; --line:#33495b; font-family:Inter,'IBM Plex Sans',sans-serif; }
.chibi .eyebrow,.chibi .drawing-options span,.chibi figcaption span { font:600 11px 'JetBrains Mono','IBM Plex Mono',monospace; letter-spacing:1px; text-transform:uppercase; }
.chibi h1,.chibi figcaption { font:700 46px/1.1 Oswald,'Barlow Condensed',sans-serif; text-transform:uppercase; }
.chibi h1 { color:#fff9e9; }
.chibi header a { flex:none; }
.chibi button { font:600 14px Inter,'IBM Plex Sans',sans-serif; }
.chibi .mode-switch { padding-bottom:15px; border-bottom:1px solid var(--line); }
.chibi .drawing-options,.chibi .drawing-options div { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
.chibi .drawing-options { justify-content:space-between; margin:16px 0; gap:10px; }
.chibi .drawing-options span { color:var(--muted); margin-right:6px; }
.chibi .drawing-options button { min-width:50px; background:#162635; }
.chibi .drawing-options button[aria-pressed=true] { border-color:var(--gold); color:var(--gold); background:#1e3d41; }
.chibi .actual-size,.chibi .detail-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.chibi .busts { padding:12px; background:#1c2c3d; border:1px solid var(--line); border-radius:8px; }
.chibi .busts summary { cursor:pointer; color:var(--gold); font-weight:600; padding:8px; }
.chibi .busts p { font-size:14px; color:var(--muted); margin:8px; }
.chibi .look-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(104px,1fr)); gap:8px; }
.chibi .look-grid figure { margin:0; text-align:center; }
.chibi .look-grid canvas { width:80px; height:80px; image-rendering:pixelated; }
.chibi .look-grid figcaption { font-size:12px; color:var(--muted); }
.chibi .bust-grid > div { display:grid; grid-template-columns:minmax(135px,1fr) repeat(5,1fr); gap:4px; padding:12px 4px; border-top:1px solid var(--line); align-items:center; }
.chibi .bust-grid span { display:flex; align-items:center; flex-direction:column; justify-content:end; height:80px; gap:6px; font-size:11px; color:var(--muted); }
.chibi .bust-grid canvas { width:56px; height:54px; object-fit:contain; object-position:bottom; image-rendering:pixelated; }
.chibi .bust-grid span:nth-of-type(-n+2) canvas { width:28px; height:32px; image-rendering:auto; }
.chibi .bust-grid span:last-child canvas { width:44px; height:42px; background:var(--grass); }
@media (max-width:640px) {
  .chibi .bust-grid > div { grid-template-columns:repeat(5,minmax(0,1fr)); }
  .chibi .bust-grid strong { grid-column:1/-1; }
  .chibi .bust-grid span { font-size:10px; text-align:center; }
}
.chibi .actual-size { --scale:1; position:sticky; top:0; z-index:2; padding-bottom:12px; background:#101b28; }
.chibi figure { overflow:hidden; border:1px solid var(--line); border-radius:8px; background:#1c2c3d; }
.chibi figcaption { display:flex; justify-content:space-between; align-items:center; padding:10px 15px; font-size:21px; letter-spacing:.5px; }
.chibi figcaption span { color:var(--muted); }
.chibi .actual-size figure:last-child figcaption { color:var(--gold); }
.chibi .turf { display:flex; background:var(--grass) #578c52; padding:9px 0; image-rendering:pixelated; }
.chibi .detail-grid { --scale:var(--zoom); grid-template-columns:repeat(4,minmax(0,1fr)); }
.chibi .detail-grid .turf { background-size:384px 192px; padding:12px 0; margin-bottom:40px; }
.chibi .carrier { flex:1; position:relative; height:calc(var(--scale) * var(--frame-h)); }
.chibi .carrier::before { content:''; position:absolute; top:calc(var(--scale) * (var(--foot) - 2px)); left:50%; transform:translateX(-50%); border-radius:50%; background:#12333070; width:calc(24px * var(--scale)); height:calc(5px * var(--scale)); }
.chibi .carrier canvas { position:absolute; left:calc(50% - var(--scale) * var(--centre)); width:calc(var(--scale) * var(--frame-w)); height:100%; transform-origin:calc(var(--scale) * var(--centre)) calc(var(--scale) * var(--foot)); }
.chibi .face-left canvas { transform:scaleX(-1); }
.chibi .detail-grid .carrier::after { position:absolute; left:0; right:0; bottom:-40px; font-size:12px; font-weight:600; text-align:center; content:'Released'; }
.chibi .detail-grid [data-version=chibi]::after { color:var(--gold); content:'Chibi'; }
.chibi .magnified .detail-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
.chibi .note { margin:14px 0; }
@media (max-width:1060px) {
  .chibi .detail-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .chibi .magnified .detail-grid { grid-template-columns:1fr; }
}
@media (max-width:750px) {
  .chibi h1 { font-size:34px; }
  .chibi .mode-switch { gap:5px; }
  .chibi button { font-size:13px; padding:7px 9px; }
  .chibi .drawing-options span { display:none; }
  .chibi .drawing-options { justify-content:flex-start; gap:8px 14px; }
  .chibi .actual-size,.chibi .detail-grid { gap:6px; }
  .chibi figcaption { font-size:18px; padding:8px 10px; }
}
@media (max-width:515px) {
  .chibi h1 { font-size:clamp(26px,8vw,34px); }
  .chibi .mode-switch { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); }
  .chibi .mode-switch button { grid-column:span 2; padding-inline:3px; font:600 15px Oswald,'Barlow Condensed',sans-serif; }
  .chibi .mode-switch button:nth-child(-n+2) { grid-column:span 3; }
  .chibi .detail-grid { grid-template-columns:1fr; }
  .chibi .drawing-options div:first-child { width:100%; }
  .chibi .drawing-options div:first-child button { flex:1; }
  .chibi .drawing-options { justify-content:space-between; }
  .chibi .magnified .detail-grid .turf { flex-direction:column; gap:60px; margin:0; padding-bottom:48px; }
  .chibi .magnified .detail-grid .carrier { flex:none; }
  .chibi .magnified .detail-grid .carrier::after { bottom:-48px; line-height:36px; background:#1c2c3d; }
}
@media (max-height:500px) and (min-width:701px) {
  .chibi h1 { font-size:28px; }
  .chibi .mode-switch { padding-bottom:7px; margin-bottom:0; }
  .chibi .drawing-options { margin:7px 0; }
  .chibi figcaption { padding:5px 10px; font-size:16px; }
  .chibi .actual-size { padding-bottom:6px; }
}
`;
