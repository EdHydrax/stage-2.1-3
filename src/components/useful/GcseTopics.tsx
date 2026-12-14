import React, { useEffect, useMemo, useState } from "react";
import { BookMarked, CheckCircle2, Circle, RotateCcw, Search } from "lucide-react";

interface TopicItem {
  id: string;
  paper: string;
  title: string;
}

interface SubjectDef {
  id: string;
  name: string;
  board: string;
  code: string;
  topics: TopicItem[];
}

const STORAGE_KEY = "eb_ths_gcse_checklist_v1";

const THS_SUBJECTS: SubjectDef[] = [
  {
    id: "maths",
    name: "Mathematics",
    board: "Pearson Edexcel",
    code: "1MA1",
    topics: [
      { id: "m1", paper: "Number", title: "Indices, surds, standard form & upper/lower bounds" },
      { id: "m2", paper: "Number", title: "Fractions, recurring decimals, reverse percentages & compound interest" },
      { id: "m3", paper: "Algebra", title: "Quadratics: factorising, completing the square & formula" },
      { id: "m4", paper: "Algebra", title: "Simultaneous equations (linear & non-linear) and inequalities" },
      { id: "m5", paper: "Algebra", title: "Graphs, gradients, y = mx + c, tangents & area under curves" },
      { id: "m6", paper: "Geometry", title: "Circle theorems, congruence & geometric proofs" },
      { id: "m7", paper: "Geometry", title: "Trigonometry (SOHCAHTOA, sine/cosine rules, 3D trig & exact values)" },
      { id: "m8", paper: "Geometry", title: "Vectors, transformations & similar shapes (length/area/volume)" },
      { id: "m9", paper: "Ratio & Stats", title: "Direct & inverse proportion, speed/density & rate graphs" },
      { id: "m10", paper: "Ratio & Stats", title: "Histograms, cumulative frequency, box plots & conditional probability" },
    ],
  },
  {
    id: "eng_lit",
    name: "English Literature",
    board: "AQA",
    code: "8702",
    topics: [
      { id: "el1", paper: "Paper 1", title: "Shakespeare: Macbeth (ambition, guilt, kingship & supernatural)" },
      { id: "el2", paper: "Paper 1", title: "19th-Century Novel: A Christmas Carol (social responsibility & redemption)" },
      { id: "el3", paper: "Paper 2", title: "Modern Text: An Inspector Calls (class, age, responsibility & Priestley)" },
      { id: "el4", paper: "Paper 2", title: "Power & Conflict Poetry Anthology (comparison structure & context)" },
      { id: "el5", paper: "Paper 2", title: "Unseen Poetry (single poem analysis + 8-mark comparison)" },
    ],
  },
  {
    id: "eng_lang",
    name: "English Language",
    board: "AQA",
    code: "8700",
    topics: [
      { id: "eg1", paper: "Paper 1", title: "Q1–Q4 Fiction Reading (language, structure & critical evaluation)" },
      { id: "eg2", paper: "Paper 1", title: "Q5 Descriptive / Narrative Creative Writing (craft & vocabulary)" },
      { id: "eg3", paper: "Paper 2", title: "Q1–Q4 Non-Fiction Reading (inference, summary & comparing viewpoints)" },
      { id: "eg4", paper: "Paper 2", title: "Q5 Transactional Writing (speech, article, letter & essay)" },
    ],
  },
  {
    id: "biology",
    name: "Biology (Triple / Trilogy)",
    board: "AQA",
    code: "8461 / 8464",
    topics: [
      { id: "b1", paper: "Paper 1", title: "Cell Biology (microscopy, mitosis, stem cells & transport across membranes)" },
      { id: "b2", paper: "Paper 1", title: "Organisation (enzymes, digestive system, heart, blood & plant tissues)" },
      { id: "b3", paper: "Paper 1", title: "Infection & Response (pathogens, immunity, vaccines & monoclonal antibodies)" },
      { id: "b4", paper: "Paper 1", title: "Bioenergetics (photosynthesis limiting factors & aerobic/anaerobic respiration)" },
      { id: "b5", paper: "Paper 2", title: "Homeostasis & Response (nervous system, reflex arc, hormones & kidneys)" },
      { id: "b6", paper: "Paper 2", title: "Inheritance, Variation & Evolution (meiosis, Punnett squares & natural selection)" },
      { id: "b7", paper: "Paper 2", title: "Ecology (food webs, carbon/water cycles, biodiversity & human impact)" },
    ],
  },
  {
    id: "chemistry",
    name: "Chemistry (Triple / Trilogy)",
    board: "AQA",
    code: "8462 / 8464",
    topics: [
      { id: "c1", paper: "Paper 1", title: "Atomic Structure & Periodic Table (isotopes, Group 1, 7 & 0 trends)" },
      { id: "c2", paper: "Paper 1", title: "Bonding, Structure & Properties (ionic, covalent, metallic & graphene)" },
      { id: "c3", paper: "Paper 1", title: "Quantitative Chemistry (moles, Mr, limiting reactants & titrations)" },
      { id: "c4", paper: "Paper 1", title: "Chemical Changes & Electrolysis (reactivity series, acids, pH & half-equations)" },
      { id: "c5", paper: "Paper 1", title: "Energy Changes (exothermic, endothermic, reaction profiles & bond energies)" },
      { id: "c6", paper: "Paper 2", title: "Rates of Reaction & Equilibrium (collision theory & Le Chatelier's principle)" },
      { id: "c7", paper: "Paper 2", title: "Organic Chemistry (alkanes, fractional distillation, cracking & alkenes)" },
      { id: "c8", paper: "Paper 2", title: "Chemical Analysis, Atmosphere & Using Resources (tests, LCA & potable water)" },
    ],
  },
  {
    id: "physics",
    name: "Physics (Triple / Trilogy)",
    board: "AQA",
    code: "8463 / 8464",
    topics: [
      { id: "p1", paper: "Paper 1", title: "Energy (stores, Ek/Ep/Ee equations, SHC, efficiency & power)" },
      { id: "p2", paper: "Paper 1", title: "Electricity (I-V characteristics, series/parallel circuits, V=IR & National Grid)" },
      { id: "p3", paper: "Paper 1", title: "Particle Model of Matter (density, internal energy, latent heat & gas pressure)" },
      { id: "p4", paper: "Paper 1", title: "Atomic Structure & Radiation (alpha/beta/gamma, half-life & fission/fusion)" },
      { id: "p5", paper: "Paper 2", title: "Forces & Motion (Newton's laws, SUVAT, momentum, stopping distances & moments)" },
      { id: "p6", paper: "Paper 2", title: "Waves & EM Spectrum (transverse/longitudinal, refraction, lenses & hazards)" },
      { id: "p7", paper: "Paper 2", title: "Magnetism, Electromagnetism & Space Physics (motor effect, transformers & stars)" },
    ],
  },
  {
    id: "history",
    name: "History",
    board: "Pearson Edexcel",
    code: "1HI0",
    topics: [
      { id: "h1", paper: "Paper 1", title: "Medicine in Britain c1250–present (Medieval, Renaissance, 18th/19th c., Modern)" },
      { id: "h2", paper: "Paper 1", title: "The British Sector of the Western Front 1914–18 (trenches, RAMC & surgery)" },
      { id: "h3", paper: "Paper 2", title: "Early Elizabethan England 1558–88 (religion, plots, Armada & society)" },
      { id: "h4", paper: "Paper 2", title: "Superpower Relations & the Cold War 1941–91 (Berlin, Cuba, Detente & collapse)" },
      { id: "h5", paper: "Paper 3", title: "Weimar & Nazi Germany 1918–39 (Stresemann, Hitler's rise, control & life)" },
    ],
  },
  {
    id: "geography",
    name: "Geography",
    board: "AQA",
    code: "8035",
    topics: [
      { id: "g1", paper: "Paper 1", title: "Challenge of Natural Hazards (tectonics, tropical storms, UK weather & climate)" },
      { id: "g2", paper: "Paper 1", title: "Living World (ecosystems, tropical rainforests & hot deserts/cold environments)" },
      { id: "g3", paper: "Paper 1", title: "Physical Landscapes in the UK (coastal landforms & river processes/management)" },
      { id: "g4", paper: "Paper 2", title: "Urban Issues & Challenges (LIC/NEE megacity + UK city regeneration)" },
      { id: "g5", paper: "Paper 2", title: "Changing Economic World (development gap, NEE case study & UK economy)" },
      { id: "g6", paper: "Paper 2", title: "Challenge of Resource Management (food, water, energy security)" },
      { id: "g7", paper: "Paper 3", title: "Issue Evaluation (pre-release) & Physical/Human Fieldwork" },
    ],
  },
  {
    id: "cs",
    name: "Computer Science",
    board: "OCR",
    code: "J277",
    topics: [
      { id: "cs1", paper: "Component 01", title: "Systems Architecture (Von Neumann, FDE cycle, CPU cores/cache/clock)" },
      { id: "cs2", paper: "Component 01", title: "Memory & Storage (RAM/ROM, virtual memory, secondary storage & binary/hex)" },
      { id: "cs3", paper: "Component 01", title: "Networks, Topologies & Protocols (TCP/IP layers, WiFi, Ethernet, DNS & security)" },
      { id: "cs4", paper: "Component 01", title: "System Security, Systems Software & Ethical/Legal/Environmental Issues" },
      { id: "cs5", paper: "Component 02", title: "Algorithms (decomposition, abstraction, binary/linear search & bubble/merge sort)" },
      { id: "cs6", paper: "Component 02", title: "Programming Fundamentals, SQL, Arrays/Records, Subprograms & Testing" },
      { id: "cs7", paper: "Component 02", title: "Boolean Logic (AND, OR, NOT truth tables) & Translators/IDEs" },
    ],
  },
  {
    id: "mfl",
    name: "French & Spanish",
    board: "AQA",
    code: "8658 / 8698",
    topics: [
      { id: "fl1", paper: "Theme 1", title: "People, Lifestyle, Family, Technology & Free-time Activities" },
      { id: "fl2", paper: "Theme 2", title: "Popular Culture, Travel, Tourism, Hometown & Global Environment" },
      { id: "fl3", paper: "Theme 3", title: "Education, Post-16 Choices, Future Careers & Work" },
      { id: "fl4", paper: "Grammar", title: "Present, Past (Perfect/Imperfect/Preterite), Future, Conditional & Subjunctive" },
      { id: "fl5", paper: "Speaking", title: "Role Play, Photo Card & General Conversation fluency" },
    ],
  },
  {
    id: "business",
    name: "Business Studies",
    board: "Pearson Edexcel",
    code: "1BS0",
    topics: [
      { id: "bs1", paper: "Theme 1", title: "Enterprise, Spotting Business Opportunities & Market Research" },
      { id: "bs2", paper: "Theme 1", title: "Revenues, Costs, Profit, Break-Even & Cash Flow Forecasts" },
      { id: "bs3", paper: "Theme 2", title: "Growing the Business, Globalisation, Marketing Mix (4Ps) & Operations" },
      { id: "bs4", paper: "Theme 2", title: "Financial Decisions (ARR, GPM, NPM) & Human Resources" },
    ],
  },
  {
    id: "rs",
    name: "Religious Studies",
    board: "AQA",
    code: "8062",
    topics: [
      { id: "rs1", paper: "Component 1", title: "Christianity: Beliefs, Teachings & Practices" },
      { id: "rs2", paper: "Component 1", title: "Islam (or Second Religion): Beliefs, Teachings & Practices" },
      { id: "rs3", paper: "Component 2", title: "Thematic Studies (Relationships, Religion & Life, Peace & Conflict, Crime)" },
    ],
  },
  {
    id: "dt",
    name: "Design & Technology",
    board: "AQA",
    code: "8552",
    topics: [
      { id: "dt1", paper: "Core", title: "New & Emerging Technologies, Energy, Smart Materials & Systems" },
      { id: "dt2", paper: "Specialist", title: "Papers/Boards, Timbers, Metals, Polymers & Textiles Manufacturing" },
      { id: "dt3", paper: "Design", title: "Ergonomics, Anthropometrics, Tolerance Calculations & NEA Evaluation" },
    ],
  },
  {
    id: "pe",
    name: "Physical Education",
    board: "OCR",
    code: "J587",
    topics: [
      { id: "pe1", paper: "Paper 1", title: "Skeletal, Muscular, Cardiovascular & Respiratory Systems + Levers" },
      { id: "pe2", paper: "Paper 1", title: "Components of Fitness, Principles of Training & Injury Prevention" },
      { id: "pe3", paper: "Paper 2", title: "Socio-Cultural Influences, Commercialisation, Ethics & Sports Psychology" },
    ],
  },
];

function loadChecklistMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function GcseTopics() {
  const [selectedSubjectId, setSelectedSubjectId] = useState(THS_SUBJECTS[0].id);
  const [statusFilter, setStatusFilter] = useState<"all" | "todo" | "revised">("all");
  const [search, setSearch] = useState("");
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(loadChecklistMap);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checkedMap));
    } catch {
      // noop
    }
  }, [checkedMap]);

  const toggleTopicRevised = (topicId: string) => {
    setCheckedMap((prev) => {
      const next = { ...prev };
      if (next[topicId]) {
        delete next[topicId];
      } else {
        next[topicId] = true;
      }
      return next;
    });
  };

  const subject = THS_SUBJECTS.find((s) => s.id === selectedSubjectId) || THS_SUBJECTS[0];

  const globalCounts = useMemo(() => {
    let total = 0;
    let revised = 0;
    for (const s of THS_SUBJECTS) {
      for (const t of s.topics) {
        total++;
        if (checkedMap[t.id]) revised++;
      }
    }
    return { total, revised, remaining: total - revised };
  }, [checkedMap]);

  const visibleTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subject.topics.filter((t) => {
      const done = Boolean(checkedMap[t.id]);
      if (statusFilter === "revised" && !done) return false;
      if (statusFilter === "todo" && done) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.paper.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subject, statusFilter, search, checkedMap]);

  const subjectStats = (s: SubjectDef) => {
    let revised = 0;
    for (const t of s.topics) {
      if (checkedMap[t.id]) revised++;
    }
    return { revised, total: s.topics.length };
  };

  const curStats = subjectStats(subject);

  return (
    <div className="eb-tool space-y-4" data-testid="tool-gcse-topics">
      <div className="eb-panel p-3.5 border border-[var(--eb-line)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <BookMarked size={16} style={{ color: "var(--eb-lime)" }} />
              TANBRIDGE HOUSE SCHOOL (HORSHAM) — GCSE TOPIC CHECKLIST
            </h3>
            <p className="text-[11px] font-mono eb-muted mt-0.5">
              Exact GCSE exam boards (AQA, Pearson Edexcel &amp; OCR). Tick off topics as you revise them.
            </p>
          </div>
          <button
            type="button"
            className="eb-toggle"
            onClick={() => setCheckedMap({})}
            title="Clear all revised topic checkmarks"
          >
            <RotateCcw size={12} /> RESET CHECKLIST
          </button>
        </div>

        {/* Overall Checklist Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono">
          <div className="p-2 rounded border border-[var(--eb-lime)]/40 bg-[var(--eb-lime)]/10 text-[var(--eb-lime)] flex items-center justify-between">
            <span>REVISED TOPICS</span>
            <b>{globalCounts.revised}</b>
          </div>
          <div className="p-2 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 flex items-center justify-between">
            <span>TO REVISE</span>
            <b>{globalCounts.remaining}</b>
          </div>
          <div className="p-2 rounded border border-white/15 bg-black/30 text-slate-300 flex items-center justify-between">
            <span>TOTAL TOPICS</span>
            <b>{globalCounts.total}</b>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start">
        {/* Subject Sidebar */}
        <aside className="eb-panel p-2.5 space-y-1 max-h-[540px] overflow-y-auto" data-testid="gcse-subject-list">
          {THS_SUBJECTS.map((s) => {
            const st = subjectStats(s);
            const active = s.id === subject.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSubjectId(s.id)}
                data-testid={`gcse-subject-${s.id}`}
                className={`w-full text-left p-2 rounded border cursor-pointer transition-colors ${
                  active
                    ? "border-[var(--eb-lime)] bg-[var(--eb-surface-2)]"
                    : "border-transparent hover:border-[var(--eb-line)]"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className={`text-xs font-bold ${active ? "text-[var(--eb-lime)]" : "text-white"}`}>
                    {s.name}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--eb-cyan)]">{s.code}</span>
                </div>
                <div className="flex items-center justify-between mt-1 text-[10px] font-mono eb-muted">
                  <span>{s.board}</span>
                  <span className="text-slate-300">
                    {st.revised}/{st.total}
                  </span>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active Subject Topics Checklist */}
        <div className="eb-panel p-3.5 space-y-3" data-testid="gcse-topics-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div>
              <div className="text-base font-bold text-white flex items-center gap-2">
                <span>{subject.name}</span>
                <span className="eb-tag" style={{ borderColor: "var(--eb-cyan)", color: "var(--eb-cyan)" }}>
                  {subject.board} ({subject.code})
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                {curStats.revised} / {curStats.total} topics revised
              </div>
            </div>

            <div className="h-2 w-40 rounded-full bg-white/10 overflow-hidden flex">
              <div
                style={{
                  width: `${(curStats.revised / Math.max(1, curStats.total)) * 100}%`,
                  background: "var(--eb-lime)",
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center flex-1 min-w-[180px]">
              <Search size={13} className="absolute left-2.5 opacity-60 pointer-events-none" />
              <input
                className="eb-field eb-field-sm w-full"
                style={{ paddingLeft: 28 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${subject.name} topics...`}
              />
            </div>
            {(
              [
                ["all", "ALL"],
                ["todo", "TO REVISE"],
                ["revised", "REVISED"],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`eb-toggle text-[11px] ${statusFilter === f ? "on" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {visibleTopics.length === 0 && (
              <div className="text-xs font-mono eb-muted py-4 text-center">
                No topics match that filter.
              </div>
            )}
            {visibleTopics.map((topic) => {
              const done = Boolean(checkedMap[topic.id]);
              return (
                <div
                  key={topic.id}
                  className="p-2.5 rounded border bg-black/35 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    borderColor: done ? "rgba(182,255,0,0.55)" : "rgba(255,255,255,0.14)",
                  }}
                  data-testid={`gcse-topic-${topic.id}`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="inline-block px-1.5 py-0.5 text-[9px] font-mono border border-white/20 text-[var(--eb-cyan)] mr-2">
                      {topic.paper}
                    </span>
                    <span className={`text-xs font-medium ${done ? "text-slate-300 line-through" : "text-white"}`}>
                      {topic.title}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleTopicRevised(topic.id)}
                    data-testid={`topic-check-${topic.id}`}
                    className={`px-2.5 py-1 text-[10px] font-mono font-bold border cursor-pointer rounded flex items-center gap-1.5 shrink-0 ${
                      done
                        ? "bg-[var(--eb-lime)] text-black border-[var(--eb-lime)]"
                        : "bg-black/40 text-slate-200 border-white/25 hover:border-[var(--eb-cyan)]"
                    }`}
                  >
                    {done ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                    {done ? "REVISED" : "MARK REVISED"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
