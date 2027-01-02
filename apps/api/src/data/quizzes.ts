import { randomInt } from "node:crypto";

export type Category = "STEM" | "Humanities" | "Fun" | "Finance";
export type Difficulty = "easy" | "medium" | "hard";

export interface Subject {
  id: string;
  name: string;
  category: Category;
  icon: string;
}

export interface Question {
  id: string;
  subject: string; // matches Subject.id
  category: Category;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  correctIndex: number; // server only
  explanation: string; // server only until graded
}

export const SUBJECTS: Subject[] = [
  // STEM & Core
  { id: "mathematics", name: "Mathematics", category: "STEM", icon: "➗" },
  { id: "physics", name: "Physics", category: "STEM", icon: "⚛️" },
  { id: "chemistry", name: "Chemistry", category: "STEM", icon: "🧪" },
  { id: "biology", name: "Biology", category: "STEM", icon: "🧬" },
  { id: "science", name: "Science", category: "STEM", icon: "🔬" },
  { id: "computer-science", name: "Computer Science", category: "STEM", icon: "💻" },
  { id: "data-ai", name: "Data & AI", category: "STEM", icon: "🤖" },
  // Humanities & Social
  { id: "geography", name: "Geography", category: "Humanities", icon: "🌍" },
  { id: "history", name: "History", category: "Humanities", icon: "🏛️" },
  { id: "economics", name: "Economics", category: "Humanities", icon: "📊" },
  { id: "civics-law", name: "Civics & Law", category: "Humanities", icon: "⚖️" },
  { id: "literature", name: "Literature", category: "Humanities", icon: "📚" },
  { id: "languages", name: "Languages", category: "Humanities", icon: "🗣️" },
  // Everyday & Culture
  { id: "sports", name: "Sports", category: "Fun", icon: "⚽" },
  { id: "movies", name: "Movies", category: "Fun", icon: "🎬" },
  { id: "music", name: "Music", category: "Fun", icon: "🎵" },
  { id: "gaming", name: "Gaming", category: "Fun", icon: "🎮" },
  { id: "art-design", name: "Art & Design", category: "Fun", icon: "🎨" },
  { id: "health-wellness", name: "Health & Wellness", category: "Fun", icon: "💪" },
  // Finance & Markets
  { id: "crypto", name: "Crypto", category: "Finance", icon: "₿" },
  { id: "forex-smc", name: "Forex & SMC", category: "Finance", icon: "💱" },
  { id: "personal-finance", name: "Personal Finance", category: "Finance", icon: "💰" },
  { id: "business", name: "Business", category: "Finance", icon: "🏢" },
];

// Seed set: one question per subject. Expand with more questions per subject and difficulty.
export const QUESTIONS: Question[] = [
  { id: "math-001", subject: "mathematics", category: "STEM", difficulty: "medium",
    prompt: "What is the derivative of x²?",
    options: ["x", "2x", "x²", "2"], correctIndex: 1,
    explanation: "Using the power rule, d/dx x² = 2x." },
  { id: "phys-001", subject: "physics", category: "STEM", difficulty: "easy",
    prompt: "What is the SI unit of force?",
    options: ["Joule", "Newton", "Watt", "Pascal"], correctIndex: 1,
    explanation: "Force is measured in newtons (N)." },
  { id: "chem-001", subject: "chemistry", category: "STEM", difficulty: "easy",
    prompt: "What is the chemical symbol for sodium?",
    options: ["So", "Sd", "Na", "Sn"], correctIndex: 2,
    explanation: "Sodium's symbol Na comes from the Latin 'natrium'." },
  { id: "bio-001", subject: "biology", category: "STEM", difficulty: "easy",
    prompt: "Which organelle is the site of photosynthesis?",
    options: ["Mitochondrion", "Chloroplast", "Nucleus", "Ribosome"], correctIndex: 1,
    explanation: "Chloroplasts contain chlorophyll, which captures light energy." },
  { id: "sci-001", subject: "science", category: "STEM", difficulty: "medium",
    prompt: "What is the hardest natural substance on the Mohs scale?",
    options: ["Quartz", "Topaz", "Diamond", "Corundum"], correctIndex: 2,
    explanation: "Diamond scores 10, the top of the Mohs hardness scale." },
  { id: "cs-001", subject: "computer-science", category: "STEM", difficulty: "easy",
    prompt: "What does CPU stand for?",
    options: ["Central Process Unit", "Central Processing Unit", "Computer Personal Unit", "Core Processing Utility"], correctIndex: 1,
    explanation: "CPU stands for Central Processing Unit." },
  { id: "ai-001", subject: "data-ai", category: "STEM", difficulty: "medium",
    prompt: "In machine learning, what is overfitting?",
    options: [
      "The model fits noise in the training data and generalizes poorly",
      "The model is too simple to capture patterns",
      "The dataset is too small to load",
      "The model trains too quickly",
    ], correctIndex: 0,
    explanation: "Overfitting means the model memorizes training data instead of learning patterns that generalize." },
  { id: "geo-001", subject: "geography", category: "Humanities", difficulty: "easy",
    prompt: "What is the largest ocean on Earth?",
    options: ["Atlantic", "Indian", "Arctic", "Pacific"], correctIndex: 3,
    explanation: "The Pacific Ocean covers more area than all land combined." },
  { id: "hist-001", subject: "history", category: "Humanities", difficulty: "medium",
    prompt: "In what year did the Berlin Wall fall?",
    options: ["1987", "1989", "1991", "1993"], correctIndex: 1,
    explanation: "The Berlin Wall fell on 9 November 1989." },
  { id: "econ-001", subject: "economics", category: "Humanities", difficulty: "medium",
    prompt: "What does GDP measure?",
    options: ["Total money supply", "Total value of goods and services produced", "Government debt", "Average wages"], correctIndex: 1,
    explanation: "Gross domestic product measures the market value of final goods and services produced in a country." },
  { id: "law-001", subject: "civics-law", category: "Humanities", difficulty: "easy",
    prompt: "How many branches does the US federal government have?",
    options: ["Two", "Three", "Four", "Five"], correctIndex: 1,
    explanation: "The legislative, executive, and judicial branches." },
  { id: "lit-001", subject: "literature", category: "Humanities", difficulty: "easy",
    prompt: "Who wrote 'Pride and Prejudice'?",
    options: ["Charlotte Brontë", "Jane Austen", "George Eliot", "Mary Shelley"], correctIndex: 1,
    explanation: "Jane Austen published it in 1813." },
  { id: "lang-001", subject: "languages", category: "Humanities", difficulty: "easy",
    prompt: "What does 'gracias' mean in English?",
    options: ["Please", "Hello", "Thank you", "Goodbye"], correctIndex: 2,
    explanation: "'Gracias' is Spanish for 'thank you'." },
  { id: "sport-001", subject: "sports", category: "Fun", difficulty: "easy",
    prompt: "How many players per side are on a soccer field during a match?",
    options: ["9", "10", "11", "12"], correctIndex: 2,
    explanation: "Each side fields 11 players, including the goalkeeper." },
  { id: "movie-001", subject: "movies", category: "Fun", difficulty: "medium",
    prompt: "Who directed 'Jaws' (1975)?",
    options: ["George Lucas", "Steven Spielberg", "Martin Scorsese", "Ridley Scott"], correctIndex: 1,
    explanation: "Steven Spielberg directed Jaws." },
  { id: "music-001", subject: "music", category: "Fun", difficulty: "easy",
    prompt: "How many strings does a standard guitar have?",
    options: ["4", "5", "6", "7"], correctIndex: 2,
    explanation: "A standard guitar has six strings." },
  { id: "game-001", subject: "gaming", category: "Fun", difficulty: "medium",
    prompt: "Which company created the Mario franchise?",
    options: ["Sega", "Sony", "Nintendo", "Atari"], correctIndex: 2,
    explanation: "Nintendo created Mario, who first appeared in 1981." },
  { id: "art-001", subject: "art-design", category: "Fun", difficulty: "easy",
    prompt: "Who painted the Mona Lisa?",
    options: ["Michelangelo", "Raphael", "Leonardo da Vinci", "Donatello"], correctIndex: 2,
    explanation: "Leonardo da Vinci painted it in the early 1500s." },
  { id: "health-001", subject: "health-wellness", category: "Fun", difficulty: "easy",
    prompt: "Roughly how many hours of sleep do most adults need per night?",
    options: ["3–4", "7–9", "11–12", "Less than 2"], correctIndex: 1,
    explanation: "Major health bodies recommend about 7 to 9 hours for adults." },
  { id: "crypto-001", subject: "crypto", category: "Finance", difficulty: "medium",
    prompt: "What consensus mechanism does Bitcoin use?",
    options: ["Proof of Stake", "Proof of Work", "Proof of Authority", "Proof of History"], correctIndex: 1,
    explanation: "Bitcoin uses Proof of Work, where miners solve hash puzzles to add blocks." },
  { id: "forex-001", subject: "forex-smc", category: "Finance", difficulty: "medium",
    prompt: "In Smart Money Concepts, what is a 'liquidity sweep'?",
    options: [
      "Price briefly runs past a swing high or low to trigger stops before reversing",
      "A permanent break of trend",
      "A news-driven gap at the open",
      "A volume-weighted moving average crossover",
    ], correctIndex: 0,
    explanation: "A liquidity sweep takes out resting stop orders beyond a key level." },
  { id: "pf-001", subject: "personal-finance", category: "Finance", difficulty: "easy",
    prompt: "What is an emergency fund typically recommended to cover?",
    options: ["1 day of expenses", "3 to 6 months of expenses", "5 years of salary", "Your full mortgage"], correctIndex: 1,
    explanation: "Three to six months of essential expenses is a common guideline." },
  { id: "biz-001", subject: "business", category: "Finance", difficulty: "medium",
    prompt: "What does ROI stand for?",
    options: ["Rate of Interest", "Return on Investment", "Revenue of Industry", "Risk of Insolvency"], correctIndex: 1,
    explanation: "ROI is Return on Investment, usually expressed as a percentage." },
];

// Per-subject question counts for the Play grid.
export function subjectCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const q of QUESTIONS) counts[q.subject] = (counts[q.subject] ?? 0) + 1;
  return counts;
}

// Safe to send to the browser: no answer key, no explanation.
export function toClientQuestion(q: Question) {
  return {
    id: q.id,
    subject: q.subject,
    category: q.category,
    difficulty: q.difficulty,
    prompt: q.prompt,
    options: q.options,
  };
}

// Random questions for Mixed Quiz and similar modes. Uses crypto randomness.
export function pickRandom(
  n: number,
  filter: {
    subject?: string | undefined;
    category?: Category | undefined;
    difficulty?: Difficulty | undefined;
  } = {},
): Question[] {
  const copy = QUESTIONS.filter(
    (q) =>
      (!filter.subject || q.subject === filter.subject) &&
      (!filter.category || q.category === filter.category) &&
      (!filter.difficulty || q.difficulty === filter.difficulty),
  );
  const out: Question[] = [];
  while (out.length < n && copy.length > 0) {
    const q = copy.splice(randomInt(copy.length), 1)[0];
    if (q) out.push(q);
  }
  return out;
}

export interface GradedAnswer {
  id: string;
  correct: boolean;
  correctIndex: number;
  explanation: string;
}

export interface GradeResult {
  score: number;
  total: number;
  results: GradedAnswer[];
}

const MAX_ROUND = 10;
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

// Grades a round on the server. Returns null if the input is invalid.
// The client only sends question ids and chosen option indexes; it never
// decides what is correct.
export function gradeRound(questionIds: unknown, answers: unknown): GradeResult | null {
  if (!Array.isArray(questionIds) || !Array.isArray(answers)) return null;
  if (questionIds.length === 0 || questionIds.length > MAX_ROUND) return null;
  if (questionIds.length !== answers.length) return null;
  if (new Set(questionIds).size !== questionIds.length) return null;

  const results: GradedAnswer[] = [];
  let score = 0;

  for (let i = 0; i < questionIds.length; i++) {
    const q = byId.get(String(questionIds[i]));
    const choice = answers[i];
    if (!q || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return null;
    const correct = choice === q.correctIndex;
    if (correct) score++;
    results.push({ id: q.id, correct, correctIndex: q.correctIndex, explanation: q.explanation });
  }

  return { score, total: results.length, results };
}
