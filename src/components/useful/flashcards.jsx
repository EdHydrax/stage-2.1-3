import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  ListChecks,
  LogIn,
  Plus,
  RotateCw,
  Save,
  Shuffle,
  Trash2,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const SAMPLE_DECKS = [
  {
    id: "sample_cs_j277",
    sample: true,
    title: "OCR J277 Computer Science — Quick Terms",
    cards: [
      { front: "What does ALU stand for inside the CPU?", back: "Arithmetic Logic Unit" },
      { front: "Which register holds the address of the next instruction?", back: "Program Counter (PC)" },
      { front: "Which sorting algorithm splits lists repeatedly in half?", back: "Merge Sort" },
      { front: "Which protocol resolves domain names into IP addresses?", back: "DNS (Domain Name System)" },
      { front: "What type of memory is volatile and holds running programs?", back: "RAM (Random Access Memory)" },
      { front: "What security technique converts plaintext into ciphertext?", back: "Encryption" },
    ],
  },
  {
    id: "sample_bio_aqa",
    sample: true,
    title: "AQA GCSE Biology — Cells & Bioenergetics",
    cards: [
      { front: "Organelle where aerobic respiration takes place", back: "Mitochondria" },
      { front: "Diffusion of water across a partially permeable membrane", back: "Osmosis" },
      { front: "Active transport moves substances against what?", back: "A concentration gradient (low to high)" },
      { front: "Tissue in plants that transports sugars from leaves", back: "Phloem" },
      { front: "Green pigment inside chloroplasts that absorbs light", back: "Chlorophyll" },
    ],
  },
];

function shuffleArr(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function buildQuizQuestions(deck, cardIndices = null) {
  const indices = cardIndices && cardIndices.length ? cardIndices : deck.cards.map((_, i) => i);
  const allUniqueAnswers = [...new Set(deck.cards.map((c) => c.back.trim()).filter(Boolean))];
  const order = shuffleArr(indices);

  return order.map((idx) => {
    const card = deck.cards[idx];
    const correct = card.back.trim();
    const distractorPool = shuffleArr(allUniqueAnswers.filter((ans) => ans !== correct));
    const distractors = distractorPool.slice(0, 3);
    const options = shuffleArr([correct, ...distractors]);
    return {
      cardIndex: idx,
      question: card.front,
      correct,
      options,
    };
  });
}

function Study({ deck, onExit }) {
  const [order, setOrder] = useState(deck.cards.map((_, i) => i));
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const card = deck.cards[order[i]];
  const next = () => {
    setFlipped(false);
    setI((v) => (v + 1) % order.length);
  };
  const prev = () => {
    setFlipped(false);
    setI((v) => (v - 1 + order.length) % order.length);
  };
  const shuffle = () => {
    setOrder(shuffleArr(order));
    setI(0);
    setFlipped(false);
  };

  return (
    <div className="eb-study" data-testid="fc-study">
      <div className="eb-controls">
        <button className="eb-toggle" onClick={onExit} data-testid="fc-exit-study">
          <ArrowLeft size={13} /> BACK TO DECKS
        </button>
        <button className="eb-toggle" onClick={shuffle} data-testid="fc-shuffle">
          <Shuffle size={13} /> SHUFFLE
        </button>
        <span className="eb-muted">
          {i + 1} / {order.length}
        </span>
      </div>
      <button
        className={`eb-flashcard ${flipped ? "flipped" : ""}`}
        onClick={() => setFlipped((f) => !f)}
        data-testid="fc-card"
      >
        <span className="eb-fc-side">{flipped ? "ANSWER" : "QUESTION"}</span>
        <span className="eb-fc-text" data-testid="fc-card-text">
          {flipped ? card.back : card.front}
        </span>
        <small>
          <RotateCw size={12} /> click to flip
        </small>
      </button>
      <div className="eb-controls">
        <button className="eb-btn" onClick={prev} data-testid="fc-prev">
          <ArrowLeft size={14} /> PREV
        </button>
        <button className="eb-btn" onClick={next} data-testid="fc-next">
          NEXT <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

function QuizMode({ deck, onExit }) {
  const [quizType, setQuizType] = useState("mc"); // "mc" | "written"
  const [questions, setQuestions] = useState(() => buildQuizQuestions(deck));
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [writtenInput, setWrittenInput] = useState("");
  const [writtenChecked, setWrittenChecked] = useState(false);
  const [writtenCorrect, setWrittenCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [missedIndices, setMissedIndices] = useState([]);
  const [finished, setFinished] = useState(false);

  const cur = questions[qIdx];

  const startNewRound = (indices = null, nextType = quizType) => {
    setQuizType(nextType);
    setQuestions(buildQuizQuestions(deck, indices));
    setQIdx(0);
    setPicked(null);
    setWrittenInput("");
    setWrittenChecked(false);
    setWrittenCorrect(false);
    setScore(0);
    setStreak(0);
    setMissedIndices([]);
    setFinished(false);
  };

  const pickOption = (opt) => {
    if (picked !== null || !cur) return;
    setPicked(opt);
    if (opt === cur.correct) {
      setScore((s) => s + 1);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
      setMissedIndices((m) => (m.includes(cur.cardIndex) ? m : [...m, cur.cardIndex]));
    }
  };

  const checkWritten = (e) => {
    e?.preventDefault();
    if (writtenChecked || !cur) return;
    const norm = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");
    const ok = norm(writtenInput) === norm(cur.correct);
    setWrittenChecked(true);
    setWrittenCorrect(ok);
    if (ok) {
      setScore((s) => s + 1);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
      setMissedIndices((m) => (m.includes(cur.cardIndex) ? m : [...m, cur.cardIndex]));
    }
  };

  const advance = () => {
    if (qIdx + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setQIdx((v) => v + 1);
    setPicked(null);
    setWrittenInput("");
    setWrittenChecked(false);
    setWrittenCorrect(false);
  };

  const pct = useMemo(
    () => (questions.length > 0 ? Math.round((score / questions.length) * 100) : 0),
    [score, questions.length]
  );

  if (!questions.length) {
    return (
      <div className="eb-panel p-4 space-y-2">
        <div className="text-xs font-mono text-white">Add cards to this deck to start a quiz.</div>
        <button className="eb-toggle" onClick={onExit}>
          <ArrowLeft size={13} /> BACK TO DECKS
        </button>
      </div>
    );
  }

  return (
    <div className="eb-panel p-4 space-y-4 max-w-2xl mx-auto" data-testid="fc-quiz">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
        <div className="flex items-center gap-2">
          <button className="eb-toggle" onClick={onExit} data-testid="fc-exit-quiz">
            <ArrowLeft size={13} /> DECKS
          </button>
          <span className="text-xs font-bold text-white">{deck.title}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`eb-toggle text-[11px] ${quizType === "mc" ? "on" : ""}`}
            onClick={() => startNewRound(null, "mc")}
            data-testid="fc-quiz-mode-mc"
          >
            <ListChecks size={12} /> MULTIPLE CHOICE
          </button>
          <button
            type="button"
            className={`eb-toggle text-[11px] ${quizType === "written" ? "on" : ""}`}
            onClick={() => startNewRound(null, "written")}
            data-testid="fc-quiz-mode-written"
          >
            <Brain size={12} /> WRITTEN TEST
          </button>
        </div>
      </div>

      {finished ? (
        <div className="text-center space-y-3 py-4" data-testid="fc-quiz-summary">
          <div className="text-xl font-bold text-[var(--eb-lime)]">
            QUIZ COMPLETE · {score} / {questions.length} ({pct}%)
          </div>
          <p className="text-xs font-mono text-slate-300">
            {missedIndices.length === 0
              ? "100% mastery! You got every flashcard answer right."
              : `You missed ${missedIndices.length} card${missedIndices.length === 1 ? "" : "s"} — retry just the missed ones or retake all.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {missedIndices.length > 0 && (
              <button
                type="button"
                className="eb-btn"
                onClick={() => startNewRound(missedIndices, quizType)}
                data-testid="fc-quiz-retry-missed"
              >
                <Shuffle size={13} /> RETRY MISSED ({missedIndices.length})
              </button>
            )}
            <button
              type="button"
              className="eb-toggle"
              onClick={() => startNewRound(null, quizType)}
              data-testid="fc-quiz-restart"
            >
              NEW SHUFFLED QUIZ
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-300">
              QUESTION <b>{qIdx + 1}</b> / {questions.length}
            </span>
            <span className="text-[var(--eb-cyan)]">
              SCORE: <b>{score}</b> · STREAK: <b>{streak}</b>
            </span>
          </div>

          <div className="p-4 rounded border border-white/20 bg-black/45">
            <div className="text-[10px] font-mono text-[var(--eb-cyan)] mb-1">TERM / QUESTION</div>
            <div className="text-base font-bold text-white" data-testid="fc-quiz-question">
              {cur.question}
            </div>
          </div>

          {quizType === "mc" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="fc-quiz-options">
              {cur.options.map((opt, idx) => {
                const answered = picked !== null;
                const isCorrect = opt === cur.correct;
                const isChosen = opt === picked;
                let border = "rgba(255,255,255,0.22)";
                let bg = "rgba(0,0,0,0.4)";
                if (answered && isCorrect) {
                  border = "#22c55e";
                  bg = "rgba(34,197,94,0.22)";
                } else if (answered && isChosen && !isCorrect) {
                  border = "#ef4444";
                  bg = "rgba(239,68,68,0.22)";
                }
                return (
                  <button
                    key={`${idx}-${opt}`}
                    type="button"
                    disabled={answered}
                    onClick={() => pickOption(opt)}
                    data-testid={`fc-quiz-opt-${idx}`}
                    className="text-left p-3 rounded border text-xs font-medium text-white cursor-pointer flex items-center justify-between gap-2 transition-colors"
                    style={{ borderColor: border, background: bg }}
                  >
                    <span>
                      <b className="text-[var(--eb-cyan)] mr-1.5">{String.fromCharCode(65 + idx)}.</b>
                      {opt}
                    </span>
                    {answered && isCorrect && <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />}
                    {answered && isChosen && !isCorrect && <XCircle size={15} className="text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <form onSubmit={checkWritten} className="space-y-2.5">
              <input
                className="eb-field w-full"
                placeholder="Type the matching answer from this flashcard..."
                value={writtenInput}
                disabled={writtenChecked}
                onChange={(e) => setWrittenInput(e.target.value)}
                data-testid="fc-quiz-written-input"
              />
              {!writtenChecked ? (
                <button type="submit" className="eb-btn" data-testid="fc-quiz-check-written">
                  CHECK ANSWER
                </button>
              ) : (
                <div
                  className={`p-2.5 rounded border text-xs font-mono ${
                    writtenCorrect
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                      : "border-rose-500 bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {writtenCorrect ? "CORRECT!" : `EXPECTED ANSWER: ${cur.correct}`}
                </div>
              )}
            </form>
          )}

          {(picked !== null || writtenChecked) && (
            <div className="flex justify-end">
              <button type="button" className="eb-btn" onClick={advance} data-testid="fc-quiz-next">
                {qIdx + 1 >= questions.length ? "SEE RESULTS" : "NEXT QUESTION"} <ArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Editor({ deck, onSave, onCancel }) {
  const [title, setTitle] = useState(deck?.title || "");
  const [cards, setCards] = useState(deck?.cards?.length ? deck.cards : [{ front: "", back: "" }]);
  const [err, setErr] = useState("");

  const setCard = (i, field, v) => {
    const next = [...cards];
    next[i] = { ...next[i], [field]: v };
    setCards(next);
  };

  const save = () => {
    const clean = cards.filter((c) => c.front.trim() && c.back.trim());
    if (!title.trim()) {
      setErr("give the deck a title");
      return;
    }
    if (!clean.length) {
      setErr("add at least one card with both sides filled in");
      return;
    }
    onSave({ title: title.trim(), cards: clean });
  };

  return (
    <div className="eb-fc-editor" data-testid="fc-editor">
      <input
        className="eb-field"
        placeholder="deck title (e.g. biology — cells)"
        value={title}
        maxLength={80}
        onChange={(e) => setTitle(e.target.value)}
        data-testid="fc-title"
      />
      {cards.map((c, i) => (
        <div key={i} className="eb-fc-row">
          <input
            className="eb-field"
            placeholder={`question ${i + 1}`}
            value={c.front}
            onChange={(e) => setCard(i, "front", e.target.value)}
            data-testid={`fc-front-${i}`}
          />
          <input
            className="eb-field"
            placeholder={`answer ${i + 1}`}
            value={c.back}
            onChange={(e) => setCard(i, "back", e.target.value)}
            data-testid={`fc-back-${i}`}
          />
          <button
            className="eb-icon"
            onClick={() => setCards(cards.filter((_, k) => k !== i))}
            data-testid={`fc-remove-${i}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      {err && (
        <div className="eb-err" data-testid="fc-err">
          {err}
        </div>
      )}
      <div className="eb-controls">
        <button
          className="eb-toggle"
          onClick={() => setCards([...cards, { front: "", back: "" }])}
          data-testid="fc-add-card"
        >
          <Plus size={13} /> ADD CARD
        </button>
        <button className="eb-btn" onClick={save} data-testid="fc-save">
          <Save size={14} /> SAVE DECK
        </button>
        <button className="eb-toggle" onClick={onCancel} data-testid="fc-cancel">
          CANCEL
        </button>
      </div>
    </div>
  );
}

export default function Flashcards({ onLogin }) {
  const { user } = useAuth();
  const [decks, setDecks] = useState([]);
  const [mode, setMode] = useState("list"); // list | edit | study | quiz
  const [current, setCurrent] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api("/decks").then(setDecks).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  if (mode === "study" && current) {
    return (
      <Study
        deck={current}
        onExit={() => {
          setMode("list");
          setCurrent(null);
        }}
      />
    );
  }
  if (mode === "quiz" && current) {
    return (
      <QuizMode
        deck={current}
        onExit={() => {
          setMode("list");
          setCurrent(null);
        }}
      />
    );
  }

  const save = async (body) => {
    setErr("");
    try {
      if (current?.id && !current.sample) await api(`/decks/${current.id}`, { method: "PUT", body });
      else await api("/decks", { method: "POST", body });
      setMode("list");
      setCurrent(null);
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  const remove = async (id) => {
    try {
      await api(`/decks/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      setErr(e.message);
    }
  };

  if (mode === "edit") {
    return (
      <Editor
        deck={current}
        onSave={save}
        onCancel={() => {
          setMode("list");
          setCurrent(null);
        }}
      />
    );
  }

  const allDecks = [...decks, ...SAMPLE_DECKS];

  return (
    <div className="eb-tool space-y-3" data-testid="tool-flashcards">
      <div className="eb-controls">
        {user ? (
          <>
            <button
              className="eb-btn"
              onClick={() => {
                setCurrent(null);
                setMode("edit");
              }}
              data-testid="fc-new-deck"
            >
              <Plus size={14} /> NEW DECK
            </button>
            <span className="eb-muted">saved to {user.username}&apos;s account · Quizlet-style MC quiz included</span>
          </>
        ) : (
          <>
            <button className="eb-btn" onClick={onLogin} data-testid="fc-login">
              <LogIn size={14} /> LOG IN TO SAVE CUSTOM DECKS
            </button>
            <span className="eb-muted">or try the starter GCSE Quizlet decks below right away</span>
          </>
        )}
      </div>
      {err && (
        <div className="eb-err" data-testid="fc-list-err">
          {err}
        </div>
      )}

      <div className="eb-deck-grid" data-testid="fc-deck-list">
        {allDecks.map((d) => (
          <div key={d.id} className="eb-deck" data-testid={`deck-${d.id}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="eb-deck-title">{d.title}</div>
              {d.sample && (
                <span className="eb-tag" style={{ borderColor: "var(--eb-cyan)", color: "var(--eb-cyan)" }}>
                  STARTER
                </span>
              )}
            </div>
            <div className="eb-deck-count">
              {d.cards.length} card{d.cards.length === 1 ? "" : "s"}
            </div>
            <div className="eb-deck-actions flex-wrap">
              <button
                className="eb-btn"
                onClick={() => {
                  setCurrent(d);
                  setMode("study");
                }}
                data-testid={`study-${d.id}`}
              >
                STUDY
              </button>
              <button
                className="eb-toggle on"
                onClick={() => {
                  setCurrent(d);
                  setMode("quiz");
                }}
                data-testid={`quiz-${d.id}`}
              >
                <ListChecks size={12} /> QUIZ ME
              </button>
              {!d.sample && (
                <>
                  <button
                    className="eb-toggle"
                    onClick={() => {
                      setCurrent(d);
                      setMode("edit");
                    }}
                    data-testid={`edit-${d.id}`}
                  >
                    EDIT
                  </button>
                  <button
                    className="eb-icon"
                    onClick={() => remove(d.id)}
                    data-testid={`delete-${d.id}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
