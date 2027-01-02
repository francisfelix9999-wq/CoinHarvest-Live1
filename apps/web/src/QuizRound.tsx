type Props = {
  round: any;
  onAnswer: (choice: number) => void;
  onDone: () => void;
};

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function QuizRound({ round, onAnswer, onDone }: Props) {
  const total: number = round.questions.length;

  // Results screen
  if (round.result) {
    const r = round.result;
    const pct = r.total ? Math.round((r.score / r.total) * 100) : 0;
    return (
      <section className="quiz">
        <div className="card quiz-summary center">
          <div className="quiz-emoji" aria-hidden="true">
            {pct === 100 ? "🏆" : pct >= 60 ? "🎉" : "📘"}
          </div>
          <h2>
            {r.score} / {r.total} correct
          </h2>
          <p className="muted">{pct}% accuracy</p>
          <p className="me">+{r.points} points earned</p>
        </div>

        <h3>Review</h3>
        {r.results.map((res: any, i: number) => (
          <div className={`card review ${res.correct ? "is-right" : "is-wrong"}`} key={res.id}>
            <div className="review-head">
              <span className="review-num">Q{i + 1}</span>
              <span className={res.correct ? "ok" : "bad"}>
                {res.correct ? "Correct" : "Incorrect"}
              </span>
            </div>
            <p className="muted review-text">{res.explanation}</p>
          </div>
        ))}

        <button className="gold quiz-done" onClick={onDone}>
          Back to Play
        </button>
      </section>
    );
  }

  // Question screen
  const q = round.questions[round.i];
  const progress = Math.round((round.i / total) * 100);

  return (
    <section className="quiz">
      <div className="quiz-top">
        <button className="quit" onClick={onDone} aria-label="Quit quiz">
          ✕ Quit
        </button>
        <span className="quiz-count">
          {round.i + 1} / {total}
        </span>
      </div>

      <div className="bar quiz-bar" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <div className="card quiz-card">
        <div className="quiz-meta">
          <span className="tag">{q.difficulty}</span>
          {q.category && <span className="muted">{q.category}</span>}
        </div>
        <h3 className="quiz-prompt">{q.prompt}</h3>

        <div className="options">
          {q.options.map((o: string, i: number) => (
            <button key={i} className="option" onClick={() => onAnswer(i)}>
              <span className="option-letter">{LETTERS[i]}</span>
              <span>{o}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
