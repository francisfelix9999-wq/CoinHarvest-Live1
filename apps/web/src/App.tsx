import { useCallback, useEffect, useRef, useState } from "react";

const API = "https://coinharvest-live1-1.onrender.com/v1/airdrop";
const tg = () => (window as any).Telegram?.WebApp;

const CSS = `
body{margin:0;background:radial-gradient(circle at top,#14213d,#05070d 70%) fixed;color:#f5f1e6;font-family:system-ui,sans-serif}
.app{max-width:440px;margin:0 auto;padding:16px 16px 100px;text-align:center}
.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,200,80,.22);border-radius:16px;padding:12px;margin:10px 0;backdrop-filter:blur(12px)}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left}
button{background:linear-gradient(#ffd66b,#d99a1c);color:#1a1200;border:0;border-radius:12px;padding:9px 12px;font-weight:700}
button:disabled{opacity:.4}
button:active{transform:scale(.95)}
.coin{width:210px;height:210px;border-radius:50%;font-size:64px;margin:14px;box-shadow:0 0 50px #e9a91f;touch-action:manipulation}
.coin.fever{box-shadow:0 0 90px #ff7a18}
.bar{height:10px;background:#1b2438;border-radius:9px;overflow:hidden;margin:8px 0}
.bar i{display:block;height:100%;background:#ffc94d}
nav{position:fixed;left:12px;right:12px;bottom:12px;display:flex;gap:6px;justify-content:center;background:rgba(10,14,26,.92);border-radius:18px;padding:8px}
nav button{flex:1;background:none;color:#aaa}
nav button.on{background:#ffc94d;color:#1a1200}
.tag{font-size:11px;border:1px solid #ffc94d;color:#ffc94d;border-radius:6px;padding:1px 5px;margin-right:6px}
`;

export function App() {
  const [tab, setTab] = useState("Tap");
  const [data, setData] = useState<any>(null);
  const [board, setBoard] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [combo, setCombo] = useState(0);
  const [hideAd, setHideAd] = useState(false);
  const pending = useRef(0);
  const sending = useRef(false);

  const call = useCallback(async (path: string, body?: unknown, method = "POST") => {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `tma ${tg()?.initData ?? ""}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Request failed");
    return json;
  }, []);

  const load = useCallback(
    () => call("/me", undefined, "GET").then(setData).catch((e) => setMsg(e.message)),
    [call],
  );

  const flush = useCallback(async () => {
    if (sending.current || !pending.current) return;
    sending.current = true;
    const taps = Math.min(pending.current, 50);
    pending.current -= taps;
    try {
      const r = await call("/tap", { taps });
      setData((d: any) => {
        const extra = pending.current * d.user.multitap_level;
        return { ...d, user: { ...d.user, points: r.points + extra, energy: Math.max(0, r.energy - extra) } };
      });
    } catch {
      pending.current = 0;
      await load();
    }
    sending.current = false;
  }, [call, load]);

  useEffect(() => {
    const s = document.createElement("script");
    s.src = "https://telegram.org/js/telegram-web-app.js";
    s.onload = () => {
      tg()?.ready();
      tg()?.expand();
      load();
    };
    document.head.appendChild(s);
  }, [load]);

  useEffect(() => {
    const send = setInterval(flush, 2000);
    const tick = setInterval(() => {
      setCombo((c) => Math.max(0, c - 10));
      setData((d: any) => d && {
        ...d,
        user: { ...d.user, energy: Math.min(d.user.energy_level * 500, d.user.energy + 1) },
      });
    }, 1000);
    return () => {
      clearInterval(send);
      clearInterval(tick);
    };
  }, [flush]);

  useEffect(() => {
    setMsg("");
    if (tab === "Top") call("/leaderboard", undefined, "GET").then(setBoard).catch((e) => setMsg(e.message));
    else if (tg()?.initData) load();
  }, [tab, call, load]);

  if (!data) {
    return (
      <div className="app">
        <style>{CSS}</style>
        <p>{msg || "Loading… (first load can take a minute)"}</p>
      </div>
    );
  }

  const u = data.user;
  const link = `https://t.me/${data.botUsername}?start=${data.userId}`;
  const pitch = `Join me on CoinHarvest and earn points! ${link}`;
  const buzz = () => tg()?.HapticFeedback?.impactOccurred("light");

  const tap = () => {
    if (u.energy < 1) return;
    buzz();
    pending.current += 1;
    setCombo((c) => Math.min(100, c + 4));
    const gain = Math.min(u.multitap_level, u.energy);
    setData({ ...data, user: { ...u, points: u.points + gain, energy: u.energy - gain } });
  };

  const act = async (path: string, body?: unknown) => {
    buzz();
    try {
      await flush();
      const r = await call(path, body);
      const words: any = { ok: "Reward added!", already: "Already claimed", not_ready: "Complete the task first", unavailable: "Task ended" };
      setMsg(r.error ?? (r.prize ? `You won ${r.prize}!` : words[r.result] ?? "Done!"));
      await load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const open = (t: any) => {
    call(`/tasks/${t.id}/open`).catch((e) => setMsg(e.message));
    if (t.url.startsWith("https://t.me/")) tg()?.openTelegramLink(t.url);
    else tg()?.openLink(t.url);
  };

  const taskList = (kind: string, title: string) => {
    const list = data.tasks.filter((t: any) => t.kind === kind);
    return (
      <>
        <h3>{title}</h3>
        {!list.length && <div className="card">Nothing here yet</div>}
        {list.map((t: any) => (
          <div className="card row" key={t.id}>
            <div>
              {kind === "sponsor" && <span className="tag">Sponsored</span>}
              {t.partner && <span className="tag">{t.partner}</span>}
              {t.title}
              <div>+{t.reward}</div>
            </div>
            <div>
              {t.url && !t.done && <button onClick={() => open(t)}>Open</button>}{" "}
              <button
                disabled={t.done || (kind === "referral" && u.referrals < t.referrals_needed)}
                onClick={() => act(`/tasks/${t.id}/claim`)}
              >
                {t.done ? "✓" : "Claim"}
              </button>
            </div>
          </div>
        ))}
      </>
    );
  };

  const spinReady = !u.last_spin_at || Date.now() - Date.parse(u.last_spin_at) >= 86400000;
  const ad = data.tasks.find((t: any) => t.kind === "sponsor" && !t.done);

  return (
    <div className="app">
      <style>{CSS}</style>
      <h1>🪙 {u.points}</h1>
      {msg && <div className="card">{msg}</div>}

      {tab === "Tap" && (
        <>
          <button className={combo >= 80 ? "coin fever" : "coin"} onClick={tap}>🌾</button>
          <div>{combo >= 80 ? "🔥 TAP FEVER!" : "Combo"}</div>
          <div className="bar"><i style={{ width: `${combo}%` }} /></div>
          <div>⚡ {u.energy} / {u.energy_level * 500}</div>
          <div className="card row">
            <button disabled={u.multitap_level >= 10 || u.points < 500 * u.multitap_level} onClick={() => act("/upgrade", { type: "multitap" })}>
              Multitap Lv{u.multitap_level}<br />{500 * u.multitap_level}
            </button>
            <button disabled={u.energy_level >= 10 || u.points < 500 * u.energy_level} onClick={() => act("/upgrade", { type: "energy" })}>
              Energy Lv{u.energy_level}<br />{500 * u.energy_level}
            </button>
          </div>
          <div className="card row">
            <button disabled={u.checked_in} onClick={() => act("/checkin")}>
              {u.checked_in ? `Day ${u.streak}/7 ✓` : "Daily check-in"}
            </button>
            <button disabled={!spinReady} onClick={() => act("/spin")}>
              {spinReady ? "🎡 Lucky spin" : "Spin used"}
            </button>
          </div>
          {ad && !hideAd && (
            <div className="card row">
              <span><span className="tag">Sponsored</span>{ad.title}</span>
              <span>
                <button onClick={() => setTab("Tasks")}>View</button>{" "}
                <button onClick={() => setHideAd(true)}>✕</button>
              </span>
            </div>
          )}
        </>
      )}

      {tab === "Tasks" && (
        <>
          {taskList("channel", "Telegram")}
          {taskList("social", "Social")}
          {taskList("referral", "Referrals")}
          {taskList("sponsor", "Partners")}
        </>
      )}

      {tab === "Friends" && (
        <>
          <div className="card">
            <h2>🌾 CoinHarvest</h2>
            <p>Tap, spin and climb the leaderboard.</p>
            <p>Friends invited: {u.referrals} (+50 each)</p>
          </div>
          <button onClick={() => tg()?.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Join me on CoinHarvest!")}`)}>
            Share on Telegram
          </button>{" "}
          <button onClick={() => navigator.clipboard.writeText(pitch).then(() => setMsg("Invite copied"), () => setMsg(pitch))}>
            Copy invite
          </button>
        </>
      )}

      {tab === "Top" && board && (
        <>
          <h3>🏆 Your rank: #{board.rank}</h3>
          {board.top.map((p: any, i: number) => (
            <div className="card row" key={i}>
              <span>{i + 1}. {p.name}{p.me ? " (you)" : ""}</span>
              <b>{p.points}</b>
            </div>
          ))}
        </>
      )}

      <nav>
        {["Tap", "Tasks", "Friends", "Top"].map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>
    </div>
  );
}

export default App;
