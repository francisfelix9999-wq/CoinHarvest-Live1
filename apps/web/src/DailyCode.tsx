import { useState } from "react";

const URL = "https://coinharvest-live1-1.onrender.com/v1/airdrop/code";

export function DailyCode({ onDone }: { onDone: () => unknown }) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setNote("Checking…");
    try {
      const initData = (window as any).Telegram?.WebApp?.initData ?? "";
      const res = await fetch(URL, {
        method: "POST",
        headers: {
          Authorization: `tma ${initData}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
      });
      const json: any = await res.json();
      if (json.result === "ok") {
        setCode("");
        setNote("Correct! +100 points 🎉");
        await onDone();
      } else if (json.result === "already") {
        setNote("You already claimed today's code");
      } else {
        setNote(json.error ?? "Something went wrong");
      }
    } catch {
      setNote("Network error. Try again");
    }
    setBusy(false);
  };

  return (
    <section className="card info-card">
      <div className="section-title">🔐 Daily secret code · +100</div>
      <p className="body-text">Find today's code in our channel or YouTube videos.</p>
      <input
        className="search"
        placeholder="Enter code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <button className="gold" style={{ width: "100%", marginTop: 8 }} disabled={busy} onClick={submit}>
        {busy ? "Checking…" : "Claim"}
      </button>
      {note && <p className="body-text">{note}</p>}
    </section>
  );
}
