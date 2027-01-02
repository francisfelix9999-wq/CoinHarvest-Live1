type Props = {
  round: any;
  onAnswer: (choice: number) => void;
  onDone: () => void;
};

export function QuizRound({ round, onAnswer, onDone }: Props) {
  if (round.result) {
    const r = round.result;
    return (
      <section className="card info-card center">
        <div className="section-title">Round complete 🎉</div>
        <h1>
          {r.score ?? 0} / {r.total ?? round.questions.length}
        </h1>
        <p className="body-text">+{r.points ?? 0} points</p>
        <button className="gold" onClick={onDone}>
          Back to Play
        </button>
      </section>
    );
  }

  const q = round.questions[round.i];
  const text: string = q.question ?? q.prompt ?? q.text ?? "";
  const options: any[] = q.options ?? q.choices ?? q.answers ?? [];

  return (
    <section className="card info-card">
      <div className="muted">
        Question {round.i + 1} of {round.questions.length}
      </div>
      <h3>{text}</h3>
      {options.map((o: any, i: number) => (
        <button
          key={`${round.i}-${i}`}
          className="tile"
          style={{ width: "100%", marginTop: 8 }}
          onClick={() => onAnswer(i)}
        >
          {typeof o === "string" ? o : o.text ?? o.label}
        </button>
      ))}
      <button className="btn-outline" style={{ marginTop: 12 }} onClick={onDone}>
        Quit
      </button>
    </section>
  );
}
