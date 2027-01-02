import type { CSSProperties } from "react";

type Props = {
  round: any;
  onAnswer: (choice: number) => void;
  onDone: () => void;
};

const GOLD = "#e8b84a";

const optionStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  width: "100%",
  marginTop: 10,
  padding: "14px",
  borderRadius: 14,
  border: "1px solid rgba(232,184,74,0.35)",
  background: "rgba(232,184,74,0.08)",
  color: "inherit",
  fontSize: 16,
  textAlign: "left",
};

const badgeStyle: CSSProperties = {
  display: "grid",
  placeItems: "center",
  flexShrink: 0,
  width: 32,
  height: 32,
  borderRadius: "50%",
  background: GOLD,
  color: "#1a1405",
  fontWeight: 700,
};

export function QuizRound({ round, onAnswer, onDone }: Props) {
  const count = round.questions.length;

  if (round.result) {
    const r = round.result;
    return (
      <section className="card info-card" style={{ textAlign: "center" }}>
        <div style={{ fontSize: 48 }}>🏆</div>
        <div className="section-title">Round complete</div>
        <h1 style={{ color: GOLD, margin: "8px 0" }}>
          {r.score ?? 0} / {r.total ?? count}
        </h1>
        <p className="body-text">You earned {r.points ?? 0} points</p>
        <button className="gold" style={{ width: "100%" }} onClick={onDone}>
          Continue
        </button>
      </section>
    );
  }

  const q = round.questions[round.i];
  const text: string = q.question ?? q.prompt ?? q.text ?? "";
  const options: any[] = q.options ?? q.choices ?? q.answers ?? [];

  return (
    <section className="card info-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="muted">
          Question {round.i + 1} of {count}
        </span>
        <button className="btn-outline" onClick={onDone}>
          ✕ Quit
        </button>
      </div>

      <div style={{ height: 6, borderRadius: 6, background: "rgba(255,255,255,0.12)", margin: "12px 0" }}>
        <div
          style={{
            width: `${((round.i + 1) / count) * 100}%`,
            height: "100%",
            borderRadius: 6,
            background: GOLD,
          }}
        />
      </div>

      <h2 style={{ fontSize: 20, lineHeight: 1.4, margin: "16px 0" }}>{text}</h2>

      {options.map((o: any, i: number) => {
        const label = String(typeof o === "string" ? o : o.text ?? o.label ?? "");
        return (
          <button key={`${round.i}-${i}`} style={optionStyle} onClick={() => onAnswer(i)}>
            <span style={badgeStyle}>{String.fromCharCode(65 + i)}</span>
            <span>{label.replace(/^[A-D][.)]\s+/, "")}</span>
          </button>
        );
      })}
    </section>
  );
}
