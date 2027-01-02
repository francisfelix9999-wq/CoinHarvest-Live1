export const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#0b0f1a;color:#f6f1e3;font-family:system-ui,sans-serif}
.app{max-width:520px;margin:0 auto;padding:0 14px 96px}
header{display:flex;align-items:center;gap:8px;padding:12px 0;font-weight:800;font-size:19px}
header b{margin-left:auto}
.pill{background:#1a2133;border-radius:99px;padding:6px 12px;font-size:14px}
h2{font-size:28px;margin:14px 0}
h3{margin:20px 0 10px}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
button:active{transform:scale(.96)}
button:disabled{opacity:.45}
.card{background:rgba(255,255,255,.05);border:1px solid rgba(255,200,90,.18);border-radius:20px;padding:16px;margin:12px 0}
.hero{position:relative;overflow:hidden;background:linear-gradient(135deg,#a86b00,#f2b632);color:#1c1200;border-radius:22px;padding:20px}
.hero h1{margin:0 0 4px;font-size:30px}
.hero span{position:absolute;right:16px;top:22px;font-size:76px}
.gold{background:linear-gradient(#ffd66b,#dc9d1c);color:#1c1200;border-radius:99px;padding:10px 20px;font-weight:800}
.hero .gold{background:#fff;margin-top:14px}
.grid{display:grid;gap:10px}
.two{grid-template-columns:1fr 1fr}
.three{grid-template-columns:repeat(3,1fr)}
.game{border-radius:18px;padding:14px 10px;text-align:left;color:#14100a;min-height:110px}
.game i{display:block;font-style:normal;font-size:34px;text-align:right}
.tile{background:#1a2133;border-radius:16px;padding:14px;text-align:left}
.tile small,.subj small{display:block;color:#8d96ab;margin-top:4px}
.subj{background:#1a2133;border-radius:16px;padding:12px;text-align:left}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.chip{background:#1a2133;border-radius:99px;padding:6px 12px;font-size:13px}
.chip.on{background:#ffc94d;color:#1c1200;font-weight:800}
input{width:100%;background:#1a2133;color:#f6f1e3;border:1px solid #2a3350;border-radius:12px;padding:10px 12px;font:inherit}
.opt{display:block;width:100%;text-align:left;background:#1a2133;border-radius:14px;padding:12px 14px;margin:8px 0}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:11px 0;border-bottom:1px solid #ffffff12}
.me{color:#ffc94d;font-weight:800}
.tag{font-size:11px;color:#ffc94d;border:1px solid #ffc94d;border-radius:6px;padding:1px 5px;margin-right:6px}
.center{text-align:center}
.bar{height:10px;background:#1a2133;border-radius:9px;overflow:hidden;margin:8px 0}
.bar s{display:block;height:100%;background:#ffc94d}
.coin{width:220px;height:220px;border-radius:50%;font-size:80px;margin:16px;background:radial-gradient(#ffe08a,#c98a10);box-shadow:0 0 55px #e9a91f;touch-action:manipulation}
nav{position:fixed;bottom:0;left:0;right:0;display:grid;grid-template-columns:repeat(4,1fr);background:#121827f2;padding:8px 0 calc(8px + env(safe-area-inset-bottom));font-size:12px;color:#8d96ab}
nav button{font-size:12px}
nav i{display:block;font-style:normal;font-size:22px}
nav .on{color:#ffc94d;font-weight:800}
`;
