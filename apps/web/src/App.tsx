import { useCallback, useEffect, useRef, useState } from "react";
import { CSS } from "./styles";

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
const CATEGORIES = ["All", "STEM", "Finance", "Fun"];
const DIFFICULTIES = ["Easy", "Medium", "Hard"];
const WORDS: Record<string, string> = {
  ok: "Reward added!",
  already: "Already claimed",
  not_ready: "Complete the task first",
  unavailable: "Task ended",
};

export function App() {
  const [tab, setTab] = useState("Play");
  const [data, setData] = useState<any>(null);
  const [board, setBoard] = useState<any>(null);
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
  }, [tab, call, load]);

  if (!data) {
    return (
      <div className="app center">
        <style>{CSS}</style>
        <p>
          {msg || "Loading…"} | Data: {tg()?.initData ? "YES" : "NO"} | Platform: {tg()?.platform ?? "none"}
        </p>
      </div>
    );
  }

  const u = data.user;
  const name: string = tg()?.initDataUnsafe?.user?.first_name ?? "Player";
  const link = `https://t.me/${data.botUsername}?start=${data.userId}`;
  const spinReady = !u.last_spin_at || Date.now() - Date.parse(u.last_spin_at) >= 86400000;
  const sponsor = data.tasks.find((t: any) => t.kind === "sponsor" && !t.done);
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
    } catch (e: any) {
      setMsg(e.message);
      setRound(null);
    }
  };

  const open = (t: any) => {
    call(AIRDROP + `/tasks/${t.id}/open`).catch((e: Error) => setMsg(e.message));
    if (t.url.startsWith("https://t.me/")) tg()?.openTelegramLink(t.url);
    else tg()?.openLink(t.url);
  };

  const share = () =>
    tg()?.openTelegramLink(
      `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Join me on CoinHarvest!")}`,
    );

  const taskList = (kind: string, title: string) => {
    const list = data.tasks.filter((t: any) => t.kind === kind);
    return (
      <div className="card">
        <b>{title}</b>
        {!list.length && <div className="row">Coming soon</div>}
        {list.map((t: any) => (
          <div className="row" key={t.id}>
            <span>
              {kind === "sponsor" && <span className="tag">Sponsored</span>}
              {t.partner && <span className="tag">{t.partner}</span>}
              {t.title}
              <br />
              <small className="me">+{t.reward}</small>
            </span>
            <span style={{ whiteSpace: "nowrap" }}>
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
      </div>
    );
  };

  const subjects = (catalog?.subjects ?? []).filter(
    (s: any) =>
      (cat === "All" || s.category === cat) &&
      s.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const quizView = () => {
    if (round.result) {
      const r = round.result;
      return (
        <div className="card center">
          <h2>
            {r.score} / {r.total} correct
          </h2>
          <p className="me">+{r.points} points</p>
          {r.results.map((res: any, i: number) => (
            <div className="row" key={res.id}>
              <span>
                {i + 1}. {res.correct ? "✅ Correct" : "❌ Wrong"}
                <br />
                <small>{res.explanation}</small>
              </span>
            </div>
          ))}
          <button className="gold" onClick={() => setRound(null)}>
            Done
          </button>
        </div>
      );
    }
    const q = round.questions[round.i];
    return (
      <div className="card">
        <small>
          Question {round.i + 1} of {round.questions.length} · {q.difficulty}
        </small>
        <h3>{q.prompt}</h3>
        {q.options.map((o: string, i: number) => (
          <button key={i} className="opt" onClick={() => answer(i)}>
            {o}
          </button>
        ))}
        <button onClick={() => setRound(null)}>Quit</button>
      </div>
    );
  };

  return (
    <div className="app">
      <style>{CSS}</style>
      <header>
        🌾 CoinHarvest
        <b className="pill">🔥 {u.streak}</b>
        <span className="pill">🪙 {u.points.toLocaleString()}</span>
      </header>
      {msg && <div className="card">{msg}</div>}

      {tab === "Play" && round && quizView()}

      {tab === "Play" && !round && (
        <>
          <div className="hero">
            <span>🏆</span>
            <h1>Daily Harvest</h1>
            <div>Day {u.streak} of 7</div>
            <button className="gold" disabled={u.checked_in} onClick={() => act("/checkin")}>
              {u.checked_in ? "✓ Checked in" : "Check in"}
            </button>
          </div>

          <div className="card grid three center">
            <button onClick={share}>📨 Invite</button>
            <button onClick={() => setTab("Rewards")}>📢 Telegram</button>
            <button onClick={() => setTab("Rewards")}>✅ Tasks</button>
          </div>

          <h3>Quick play</h3>
          <div className="grid three">
            <button className="game" style={{ background: "#ffe3a3" }} onClick={() => startQuiz({ count: 5 })}>
              <b>Mixed Quiz</b>
              <br />
              <small>5 questions</small>
              <i>🧠</i>
            </button>
            <button className="game" style={{ background: "#c9f2dc" }} disabled={!spinReady} onClick={() => act("/spin")}>
              <b>{spinReady ? "Lucky Spin" : "Spin used"}</b>
              <i>🎡</i>
            </button>
            <button className="game" style={{ background: "#e3d9ff" }} onClick={() => setTab("Tap")}>
              <b>Upgrades</b>
              <i>⚡</i>
            </button>
          </div>
          <div className="grid three" style={{ marginTop: 10 }}>
            <button className="game" style={{ background: "#2a3350", color: "#f6f1e3" }} disabled>
              <b>Logic Puzzles</b>
              <br />
              <small>Soon</small>
            </button>
            <button className="game" style={{ background: "#2a3350", color: "#f6f1e3" }} disabled>
              <b>Memory Rush</b>
              <br />
              <small>Soon</small>
            </button>
            <button className="game" style={{ background: "#ffe3a3" }} onClick={() => setMore(!more)}>
              <b>More games</b>
              <i>{more ? "▲" : "▼"}</i>
            </button>
          </div>

          {more && (
            <div className="grid two" style={{ marginTop: 10 }}>
              <button className="tile" onClick={() => startQuiz({ count: 10 })}>
                ⏱ Speed Sprint<small>10 questions</small>
              </button>
              <button className="tile" disabled>
                ✔️ True or False<small>Soon</small>
              </button>
              <button className="tile" disabled={!spinReady} onClick={() => act("/spin")}>
                🎡 Daily Spin<small>{spinReady ? "Ready" : "Come back tomorrow"}</small>
              </button>
              <button className="tile" onClick={() => setTab("Tap")}>
                🪙 Tap Fever<small>Tap the coin</small>
              </button>
            </div>
          )}

          {sponsor && !hideAd && (
            <div className="card row">
              <span>
                <span className="tag">Sponsored</span>
                {sponsor.title}
              </span>
              <span>
                <button onClick={() => setTab("Rewards")}>View</button>
                <button onClick={() => setHideAd(true)}>✕</button>
              </span>
            </div>
          )}

          <h3>Subjects</h3>
          <input placeholder="Search subjects" value={search} onChange={(e) => setSearch(e.target.value)} />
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
                className="subj"
                disabled={!s.questionCount}
                onClick={() => startQuiz({ subject: s.id, difficulty: diff || undefined, count: 5 })}
              >
                <span>
                  {s.icon} {s.name}
                </span>
                <small>{s.questionCount} questions</small>
              </button>
            ))}
          </div>
          {catalog && !subjects.length && <p className="center">No subjects match.</p>}
        </>
      )}

      {tab === "Tap" && (
        <div className="center">
          <button className="coin" onClick={tap}>
            🌾
          </button>
          <div>{combo >= 80 ? "🔥 TAP FEVER!" : "Combo"}</div>
          <div className="bar">
            <s style={{ width: `${combo}%` }} />
          </div>
          <div>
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
              <br />🪙 {500 * u.multitap_level}
            </button>
            <button
              className="tile"
              disabled={u.energy_level >= 10 || u.points < 500 * u.energy_level}
              onClick={() => act("/upgrade", { type: "energy" })}
            >
              🔋 Energy Lv{u.energy_level}
              <br />🪙 {500 * u.energy_level}
            </button>
          </div>
        </div>
      )}

      {tab === "Leaderboard" && (
        <>
          <h2>Leaderboard</h2>
          <div className="card">
            <b>🏆 All-time leaders</b>
            {board?.top.map((p: any, i: number) => (
              <div className={p.me ? "row me" : "row"} key={i}>
                <span>
                  #{i + 1} {p.name}
                  {p.me ? " (you)" : ""}
                </span>
                <span>🪙 {p.points.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "Rewards" && (
        <>
          <h2>Rewards</h2>
          <div className="card center">
            <div style={{ fontSize: 56 }}>🪙</div>
            <h2>{u.points.toLocaleString()} pts</h2>
            <button className="gold" onClick={() => setTab("Tap")}>
              Play now →
            </button>
          </div>
          {taskList("channel", "Telegram")}
          {taskList("social", "Social")}
          {taskList("referral", "Referrals")}
          {taskList("sponsor", "Partners")}
          <div className="card">
            <b>Invite friends · +50 pts each</b>
            <p>{u.referrals} joined</p>
            <button className="gold" onClick={share}>
              Share
            </button>
            <button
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
        </>
      )}

      {tab === "Profile" && (
        <>
          <h2>Profile</h2>
          <div className="card center">
            <div style={{ fontSize: 60 }}>🧑‍🌾</div>
            <h3>{name}</h3>
            <div className="grid three">
              <div>
                <h3>#{board?.rank ?? "–"}</h3>Rank
              </div>
              <div>
                <h3>{u.streak}</h3>Day streak
              </div>
              <div>
                <h3>{u.referrals}</h3>Friends
              </div>
            </div>
          </div>
        </>
      )}

      <nav>
        {TABS.map(([t, icon]) => (
          <button
            key={t}
            className={tab === t || (tab === "Tap" && t === "Play") ? "on" : ""}
            onClick={() => {
              setRound(null);
              setTab(t);
            }}
          >
            <i>{icon}</i>
            {t}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
