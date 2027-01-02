import { useCallback, useEffect, useRef, useState } from "react";
import { QuizRound } from "./QuizRound";
import { DailyCode } from "./DailyCode";

const ORIGIN = "https://coinharvest-live1-1.onrender.com";
const AIRDROP = ORIGIN + "/v1/airdrop";
const tg = (): any => (window as any).Telegram?.WebApp;

type QuizOpts = {
  subject?: string | undefined;
  difficulty?: string | undefined;
  count?: number | undefined;
};

const TABS: [string, string][] = [
  ["Play", "🎮"],
  ["Leaderboard", "🏆"],
  ["Rewards", "🎁"],
  ["Profile", "👤"],
];
const CATEGORIES = ["All", "STEM", "Humanities", "Fun", "Finance"];
const DIFFICULTIES = ["Easy", "Medium", "Hard"];
const WORDS: Record<string, string> = {
  ok: "Reward added!",
  already: "Already claimed",
  not_ready: "Complete the task first",
  unavailable: "Task ended",
};

// Time until the next UTC midnight, formatted HH:MM:SS.
function timeLeft(now: number): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const s = Math.max(0, Math.floor((next - now) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Safe date formatting: shows a dash instead of "Invalid Date".
function fmtDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB");
}

export function App() {
  const [tab, setTab] = useState("Play");
  const [data, setData] = useState<any>(null);
  const [board, setBoard] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [catalog, setCatalog] = useState<any>(null);
  const [round, setRound] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("All");
  const [diff, setDiff] = useState("");
  const [more, setMore] = useState(false);
  const [msg, setMsg] = useState("");
  const [combo, setCombo] = useState(0);
  const [hideAd, setHideAd] = useState(false);
  const pending = useRef(0);
  const sending = useRef(false);

  const call = useCallback(
    async (url: string, body?: unknown, method = "POST"): Promise<any> => {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `tma ${tg()?.initData ?? ""}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : null,
      });
      const json: any = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Request failed");
      return json;
    },
    [],
  );

  const load = useCallback(
    () => call(AIRDROP + "/me", undefined, "GET").then(setData).catch((e: Error) => setMsg(e.message)),
    [call],
  );

  const flush = useCallback(async () => {
    if (sending.current || !pending.current) return;
    sending.current = true;
    const taps = Math.min(pending.current, 50);
    pending.current -= taps;
    try {
      const r = await call(AIRDROP + "/tap", { taps });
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
      call(ORIGIN + "/v1/quiz/catalog", undefined, "GET")
        .then(setCatalog)
        .catch(() => {});
    };
    document.head.appendChild(s);
  }, [load, call]);

  useEffect(() => {
    const send = setInterval(flush, 2000);
    const tick = setInterval(() => {
      setCombo((c) => Math.max(0, c - 10));
      setData((d: any) =>
        d && {
          ...d,
          user: { ...d.user, energy: Math.min(d.user.energy_level * 500, d.user.energy + 1) },
        },
      );
    }, 1000);
    return () => {
      clearInterval(send);
      clearInterval(tick);
    };
  }, [flush]);

  useEffect(() => {
    setMsg("");
    if (!tg()?.initData) return;
    load();
    if (tab === "Leaderboard" || tab === "Profile") {
      call(AIRDROP + "/leaderboard", undefined, "GET")
        .then(setBoard)
        .catch((e: Error) => setMsg(e.message));
    }
    if (tab === "Profile") {
      call(ORIGIN + "/v1/quiz/history", undefined, "GET")
        .then(setHistory)
        .catch(() => {});
    }
  }, [tab, call, load]);

  if (!data) {
    return (
      <div className="app center">
        <p className="muted">{msg || "Loading…"}</p>
      </div>
    );
  }

  const u = data.user;
  const tgUser = tg()?.initDataUnsafe?.user ?? {};
  const name: string = tgUser.first_name ?? "Player";
  const link = `https://t.me/${data.botUsername}?start=${data.userId}`;
  const spinReady = !u.last_spin_at || Date.now() - Date.parse(u.last_spin_at) >= 86400000;
  const sponsor = data.tasks.find((t: any) => t.kind === "sponsor" && !t.done);
  const channelTask = data.tasks.find((t: any) => t.kind === "channel");
  const socialTask = (label: string) =>
    data.tasks.find((t: any) => t.kind === "social" && (t.partner === label || String(t.title).includes(label)));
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
      const r = await call(AIRDROP + path, body);
      setMsg(r.error ?? (r.prize ? `You won ${r.prize}!` : WORDS[r.result] ?? "Done!"));
      await load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const startQuiz = async (opts: QuizOpts) => {
    buzz();
    setMsg("");
    try {
      const r = await call(ORIGIN + "/v1/quiz/rounds", opts);
      setRound({ roundId: r.roundId, questions: r.questions, i: 0, answers: [], result: null });
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const answer = async (choice: number) => {
    if (!round) return;
    buzz();
    const answers = [...round.answers, choice];
    if (round.i + 1 < round.questions.length) {
      setRound({ ...round, i: round.i + 1, answers });
      return;
    }
    try {
      const result = await call(ORIGIN + `/v1/quiz/rounds/${round.roundId}/submit`, { answers });
      setRound({ ...round, answers, result });
      await load();
      call(ORIGIN + "/v1/quiz/history", undefined, "GET")
        .then(setHistory)
        .catch(() => {});
    } catch (e: any) {
      setMsg(e.message);
      setRound(null);
    }
  };

  const open = (t: any) => {
    call(AIRDROP + `/tasks/${t.id}/open`).catch((e: Error) => setMsg(e.message));
    if (t.url?.startsWith("https://t.me/")) tg()?.openTelegramLink(t.url);
    else if (t.url) tg()?.openLink(t.url);
  };

  // Opens the task, then claims it after a short wait so the server can verify it.
  const verify = (t: any) => {
    if (t.url) open(t);
    setMsg("Checking… claim in a few seconds");
    setTimeout(() => act(`/tasks/${t.id}/claim`), 12000);
  };

  const share = () =>
    tg()?.openTelegramLink(
      `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Join me on CoinHarvest!")}`,
    );

  const verifyCell = (label: string, t: any) => {
    if (!t) return <div className="cell muted">{label}</div>;
    if (t.done) return <div className="cell done">{label} ✓</div>;
    return (
      <button className="cell" onClick={() => verify(t)}>
        {label} · Verify
      </button>
    );
  };

  const taskList = (kind: string, title: string) => {
    const list = data.tasks.filter((t: any) => t.kind === kind);
    return (
      <section className="card info-card">
        <div className="section-title">{title}</div>
        {!list.length && <div className="empty">Coming soon</div>}
        {list.map((t: any) => (
          <div className="row" key={t.id}>
            <span>
              {kind === "sponsor" && <span className="tag">Sponsored</span>}
              {t.partner && <span className="tag">{t.partner}</span>}
              {t.title}
              <br />
              <small className="me">+{t.reward}</small>
            </span>
            <span className="task-actions">
              {t.url && !t.done && <button onClick={() => open(t)}>Open</button>}
              <button
                className="gold"
                disabled={t.done || (kind === "referral" && u.referrals < t.referrals_needed)}
                onClick={() => act(`/tasks/${t.id}/claim`)}
              >
                {t.done ? "✓" : "Claim"}
              </button>
            </span>
          </div>
        ))}
      </section>
    );
  };

  const subjects = (catalog?.subjects ?? []).filter(
    (s: any) =>
      (cat === "All" || s.category === cat) &&
      s.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const initial = name.charAt(0).toUpperCase();
  const avatar = tgUser.photo_url ? (
    <img className="avatar" src={tgUser.photo_url} alt="" />
  ) : (
    <div className="avatar">{initial}</div>
  );
  const avatarLarge = tgUser.photo_url ? (
    <img className="avatar-lg" src={tgUser.photo_url} alt="" />
  ) : (
    <div className="avatar-lg">{initial}</div>
  );

  const stats = history?.stats ?? { scored: 0, accuracy: 0 };
  const rounds: any[] = history?.rounds ?? [];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">🌾 CoinHarvest</div>
        <span className="pill streak">🔥 {u.streak}</span>
        <span className="pill points">🪙 {u.points.toLocaleString()}</span>
        {avatar}
      </header>

      {msg && <div className="card">{msg}</div>}

      {tab === "Play" && round && (
        <QuizRound round={round} onAnswer={answer} onDone={() => setRound(null)} />
      )}

      {tab === "Play" && !round && (
        <>
          <section className="hero">
            <span className="timer">⏱ Resets in {timeLeft(Date.now())}</span>
            <h1>Daily Challenge</h1>
            <div className="sub">5 questions · Earn points</div>
            <button className="pill-btn" onClick={() => startQuiz({ count: 5 })}>
              ▶ Practice
            </button>
            <span className="hero-art" aria-hidden="true">🧠</span>
          </section>

          <div className="strip">
            <button
              className={`cell ${u.checked_in ? "done" : ""}`}
              disabled={u.checked_in}
              onClick={() => act("/checkin")}
            >
              {u.checked_in ? "✓ Checked in" : "Check in"}
            </button>
            <button className="cell" onClick={share}>
              📨 Invite <span className="bonus">+50</span>
            </button>
          </div>

          <DailyCode onDone={load} />
                    <div className="strip three">
            {verifyCell("Telegram", channelTask)}
            {verifyCell("X", socialTask("X"))}
            {verifyCell("YouTube", socialTask("YouTube"))}
          </div>

          {channelTask?.url && (
            <button className="club" onClick={() => tg()?.openTelegramLink(channelTask.url)}>
              <span>👥 CoinHarvest Community</span>
              <span className="bonus">Join ›</span>
            </button>
          )}

          <div className="section-head">
            <h3>Quick play</h3>
            <span className="energy">
              ⚡ {u.energy} / {u.energy_level * 500}
            </span>
          </div>
          <div className="grid three">
            <button className="game lav" onClick={() => startQuiz({ count: 5 })}>
              <b>Mixed Quiz</b>
              <small>5 random questions</small>
              <span className="icon">🎮</span>
            </button>
            <button className="game mint" onClick={() => startQuiz({ count: 5 })}>
              <b>Logic Puzzles</b>
              <small>5 brain teasers</small>
              <span className="icon">🧩</span>
            </button>
            <button className="game peach" onClick={() => startQuiz({ count: 5 })}>
              <b>Memory Rush</b>
              <small>5 patterns</small>
              <span className="icon">🧠</span>
            </button>
          </div>

          <button className="tile" style={{ marginTop: 10 }} onClick={() => setMore(!more)}>
            {more ? "▲ Hide more games" : "▼ More games"}
          </button>
          {more && (
            <div className="grid two" style={{ marginTop: 10 }}>
              <button className="tile" onClick={() => startQuiz({ count: 10 })}>
                ⏱ Speed Sprint
                <small>10 questions</small>
              </button>
              <button className="tile" disabled={!spinReady} onClick={() => act("/spin")}>
                🎡 Daily Spin
                <small>{spinReady ? "Ready now" : "Come back tomorrow"}</small>
              </button>
              <button className="tile" onClick={() => setTab("Tap")}>
                🪙 Tap Fever
                <small>Tap the coin</small>
              </button>
              <button className="tile" onClick={() => setTab("Tap")}>
                ⚡ Upgrades
                <small>Boost taps and energy</small>
              </button>
            </div>
          )}

          {sponsor && !hideAd && (
            <div className="card row">
              <span>
                <span className="tag">Sponsored</span>
                {sponsor.title}
              </span>
              <span className="task-actions">
                <button onClick={() => setTab("Rewards")}>View</button>
                <button onClick={() => setHideAd(true)} aria-label="Dismiss">
                  ✕
                </button>
              </span>
            </div>
          )}

          <div className="section-head">
            <h3>Quiz categories</h3>
          </div>
          <input
            className="search"
            placeholder="Search subjects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button key={c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="chips">
            {DIFFICULTIES.map((d) => {
              const key = d.toLowerCase();
              return (
                <button
                  key={d}
                  className={`chip ${diff === key ? "on" : ""}`}
                  onClick={() => setDiff(diff === key ? "" : key)}
                >
                  {d}
                </button>
              );
            })}
          </div>

          <div className="grid two">
            {subjects.map((s: any) => (
              <button
                key={s.id}
                className="cat"
                disabled={!s.questionCount}
                onClick={() =>
                  startQuiz(diff ? { subject: s.id, difficulty: diff, count: 5 } : { subject: s.id, count: 5 })
                }
              >
                <span className="icon">{s.icon}</span>
                <span>
                  <b>{s.name}</b>
                  <small>{plural(s.questionCount, "question")}</small>
                </span>
                <span className="chev">›</span>
              </button>
            ))}
          </div>
          {catalog && !subjects.length && <p className="center muted">No subjects match.</p>}
        </>
      )}

      {tab === "Tap" && (
        <div className="center">
          <button className="coin" onClick={tap}>
            🌾
          </button>
          <div>{combo >= 80 ? "🔥 Tap fever!" : "Combo"}</div>
          <div className="bar">
            <span style={{ width: `${combo}%` }} />
          </div>
          <div className="muted">
            ⚡ {u.energy} / {u.energy_level * 500}
          </div>
          <h3>Upgrades</h3>
          <div className="grid two">
            <button
              className="tile"
              disabled={u.multitap_level >= 10 || u.points < 500 * u.multitap_level}
              onClick={() => act("/upgrade", { type: "multitap" })}
            >
              👆 Multitap Lv{u.multitap_level}
              <small>🪙 {500 * u.multitap_level}</small>
            </button>
            <button
              className="tile"
              disabled={u.energy_level >= 10 || u.points < 500 * u.energy_level}
              onClick={() => act("/upgrade", { type: "energy" })}
            >
              🔋 Energy Lv{u.energy_level}
              <small>🪙 {500 * u.energy_level}</small>
            </button>
          </div>
        </div>
      )}

      {tab === "Leaderboard" && (
        <>
          <h1 className="page-title">Leaderboard</h1>
          <section className="card info-card">
            <div className="section-title">🏆 All-time leaders</div>
            <div className="lb-sub">Top players by points</div>
            {board?.top?.length ? (
              board.top.map((p: any, i: number) => (
                <div className={`lb-row ${p.me ? "you" : ""}`} key={i}>
                  <span className="lb-rank">#{i + 1}</span>
                  <span className="lb-name">
                    {p.name}
                    {p.me ? " (you)" : ""}
                  </span>
                  <span className="lb-pts">
                    <span className="coin-dot" aria-hidden="true" />
                    {p.points.toLocaleString()} pts
                  </span>
                </div>
              ))
            ) : (
              <div className="empty">No players yet.</div>
            )}
          </section>
        </>
      )}

      {tab === "Rewards" && (
        <>
          <h1 className="page-title">Rewards</h1>
          <section className="card hero-card">
            <div className="coin-icon" aria-hidden="true">
              🪙
            </div>
            <div className="balance">{u.points.toLocaleString()} pts</div>
            <div className="balance-sub">Your all-time points balance</div>
            <button className="btn-primary" onClick={() => setTab("Play")}>
              Play a round →
            </button>
          </section>

          <section className="card info-card">
            <div className="section-title">Token allocation</div>
            <p className="body-text">
              Allocations are based on the points you accumulate through quizzes, check-ins, and tasks.
            </p>
          </section>

          <section className="card info-card">
            <div className="section-title">Invite friends · +50 pts</div>
            <p className="body-text">
              Share your invite link. You earn 50 points each time a new player joins through your link.
            </p>
            <div className="qualified">
              {u.referrals} joined · {(u.referrals * 50).toLocaleString()} pts earned
            </div>
            <div className="btn-row">
              <button className="gold" onClick={share}>
                Share
              </button>
              <button
                className="btn-outline"
                onClick={() =>
                  navigator.clipboard.writeText(link).then(
                    () => setMsg("Link copied"),
                    () => setMsg(link),
                  )
                }
              >
                Copy link
              </button>
            </div>
          </section>

          {taskList("sponsor", "Sponsored quests")}
          {taskList("channel", "Community")}
          {taskList("social", "Social tasks")}
          {taskList("referral", "Invite milestones")}
        </>
      )}

      {tab === "Profile" && (
        <>
          <h1 className="page-title">Profile</h1>
          <section className="card hero-card">
            {avatarLarge}
            <h3>{name}</h3>
            <div className="balance">{u.points.toLocaleString()} pts</div>
            <div className="balance-sub">Joined {fmtDate(u.created_at)}</div>
          </section>

          <section className="card info-card">
            <div className="section-title">Your stats</div>
            <div className="row">
              <span>Rank</span>
              <b>
                {board?.top?.some((p: any) => p.me)
                  ? `#${board.top.findIndex((p: any) => p.me) + 1}`
                  : "—"}
              </b>
            </div>
            <div className="row">
              <span>Rounds scored</span>
              <b>{stats.scored}</b>
            </div>
            <div className="row">
              <span>Accuracy</span>
              <b>{stats.accuracy}%</b>
            </div>
            <div className="row">
              <span>Day streak</span>
              <b>🔥 {u.streak}</b>
            </div>
            <div className="row">
              <span>Friends joined</span>
              <b>{u.referrals}</b>
            </div>
          </section>

          <section className="card info-card">
            <div className="section-title">Recent rounds</div>
            {!rounds.length && <div className="empty">No rounds yet</div>}
            {rounds.map((r: any, i: number) => (
              <div className="row" key={r.id ?? i}>
                <span>
                  {r.subject ?? "Mixed quiz"}
                  <br />
                  <small className="muted">{fmtDate(r.created_at)}</small>
                </span>
                <b>
                  {r.score ?? "—"}
                  {r.total ? ` / ${r.total}` : ""}
                </b>
              </div>
            ))}
          </section>
        </>
      )}

      <nav className="nav">
        {TABS.map(([label, icon]) => (
          <button
            key={label}
            className={tab === label ? "on" : ""}
            onClick={() => setTab(label)}
          >
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
