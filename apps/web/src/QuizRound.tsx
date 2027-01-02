type Props = {
  round: any;
  onAnswer: (choice: number) => void;
  onDone: () => void;
};

export function QuizRound({ round, onAnswer, onDone }: Props) {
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
        <button className="gold" onClick={onDone}>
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
        <button key={i} className="opt" onClick={() => onAnswer(i)}>
          {o}
        </button>
      ))}
      <button onClick={onDone}>Quit</button>
    </div>
  );
}
