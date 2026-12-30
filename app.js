const STORAGE_KEY = "studymate_ai_cs_v2";
const RATING_ORDER = { hard: 0, null: 1, undefined: 1, good: 2, easy: 3 };

const DEFAULT_STATE = {
  streak: 0,
  bestStreak: 0,
  sessionsCompleted: 0,
  totalMinutes: 0,
  lastStudyDate: null,
  settings: {
    useOllama: false,
    url: "http://localhost:11434/api/chat",
    model: "gemma4:e4b",
  },
  tasks: [],
  flashcards: [
    {
      id: 1,
      front: "Why can recursive DFS hit RecursionError on large graphs?",
      back: "Python caps the call stack (~1000 frames). Use an explicit stack.",
      rating: "hard",
    },
    {
      id: 2,
      front: "Worst-case HashMap lookup?",
      back: "O(n) on full collisions; O(1) amortized.",
      rating: null,
    },
    {
      id: 3,
      front: "Process vs thread memory?",
      back: "Processes isolate memory; threads share heap memory.",
      rating: "good",
    },
    {
      id: 4,
      front: "Binary search silent failure?",
      back: "Unsorted input or midpoint overflow.",
      rating: "easy",
    },
  ],
  bugs: [],
};

let state = loadState();
let timerTotal = 300,
  timerLeft = 300,
  timerInterval = null;
let currentCardIdx = 0;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw
      ? { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) }
      : structuredClone(DEFAULT_STATE);
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}
function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
}

function switchTab(tab) {
  document
    .querySelectorAll(".tab-panel")
    .forEach((p) => p.classList.add("hidden"));
  document.getElementById(`tab-${tab}`).classList.remove("hidden");
  document.querySelectorAll(".nav-btn, .mnav-btn").forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("bg-indigo-500/20", active);
    btn.classList.toggle("text-indigo-400", active);
  });
}
document
  .querySelectorAll(".nav-btn, .mnav-btn")
  .forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

function setTimerMinutes(mins) {
  clearInterval(timerInterval);
  timerInterval = null;
  timerTotal = mins * 60;
  timerLeft = timerTotal;
  document.getElementById("timer-start-btn").textContent = "Start";
  document.getElementById("timer-status").textContent = "Ready";
  updateTimerUI();
}
let toggleTimer;
function updateTimerUI() {
  const m = String(Math.floor(timerLeft / 60)).padStart(2, "0");
  const s = String(timerLeft % 60).padStart(2, "0");
  document.getElementById("timer-display").textContent = `${m}:${s}`;
  document.getElementById("timer-ring").style.strokeDashoffset =
    552.92 * (1 - timerLeft / timerTotal);
}
function resetTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerLeft = timerTotal;
  document.getElementById("timer-start-btn").textContent = "Start";
  updateTimerUI();
}
function quickStartFive() {
  switchTab("timer");
  setTimerMinutes(5);
  toggleTimer();
}

function renderDashboard() {
  const kpis = [
    {
      label: "Streak",
      value: `${state.streak}d`,
      sub: `Best ${state.bestStreak}d`,
    },
    {
      label: "Minutes",
      value: state.totalMinutes,
      sub: `${state.sessionsCompleted} sessions`,
    },
    {
      label: "Hard Cards",
      value: state.flashcards.filter((c) => c.rating === "hard").length,
      sub: `${state.flashcards.length} total`,
    },
  ];
  document.getElementById("kpi-grid").innerHTML = kpis
    .map(
      (k) =>
        `<div class="glass rounded-2xl p-4"><div class="text-xs text-zinc-400">${k.label}</div><div class="font-mono text-2xl font-bold mt-1">${esc(k.value)}</div><div class="text-xs text-zinc-500">${esc(k.sub)}</div></div>`,
    )
    .join("");
  document.getElementById("dashboard-tasks").innerHTML = state.tasks
    .map(
      (t) =>
        `<div class="flex justify-between p-2.5 rounded-xl bg-zinc-900/50 text-xs"><span class="${t.done ? "line-through text-zinc-500" : ""}">${esc(t.title)}</span><span class="font-mono text-indigo-400">${esc(t.mode.toUpperCase())}</span></div>`,
    )
    .join("");
  document.getElementById("sidebar-mode-badge").textContent = state.settings
    .useOllama
    ? "OLLAMA"
    : "DEMO";
}

function renderTasks() {
  document.getElementById("tasks-list").innerHTML = state.tasks
    .map(
      (t) =>
        `<div class="glass rounded-2xl p-4 flex items-center justify-between gap-3"><label class="flex items-center gap-3 text-sm"><input type="checkbox" ${t.done ? "checked" : ""} onchange="toggleTask(${t.id})" class="accent-indigo-500" /><span class="${t.done ? "line-through text-zinc-500" : ""}">${esc(t.title)}</span></label><span class="font-mono text-xs text-indigo-400">${esc(t.mode.toUpperCase())}</span></div>`,
    )
    .join("");
}
document.getElementById("add-task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.tasks.unshift({
    id: Date.now(),
    title: document.getElementById("task-title-input").value.trim(),
    mode: document.getElementById("task-mode-input").value,
    done: false,
  });
  e.target.reset();
  saveState();
  renderTasks();
  renderDashboard();
});
function toggleTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (t) {
    t.done = !t.done;
    saveState();
    renderTasks();
    renderDashboard();
  }
}

document.querySelectorAll(".pmode-btn").forEach((b) =>
  b.addEventListener("click", () => {
    document
      .querySelectorAll(".pmode-panel")
      .forEach((p) => p.classList.add("hidden"));
    document
      .getElementById(`pmode-${b.dataset.pmode}`)
      .classList.remove("hidden");
  }),
);
function renderFlashcard() {
  const cards = [...state.flashcards].sort(
    (a, b) => (RATING_ORDER[a.rating] ?? 1) - (RATING_ORDER[b.rating] ?? 1),
  );
  const c = cards[currentCardIdx % cards.length];
  document.getElementById("flashcard").classList.remove("flipped");
  document.getElementById("fc-counter").textContent =
    `Card ${(currentCardIdx % cards.length) + 1} / ${cards.length}`;
  document.getElementById("fc-rating-badge").textContent = (
    c.rating || "unrated"
  ).toUpperCase();
  document.getElementById("fc-front").textContent = c.front;
  document.getElementById("fc-back").textContent = c.back;
}
function flipCard() {
  document.getElementById("flashcard").classList.toggle("flipped");
}
function rateCard(rating) {
  const cards = [...state.flashcards].sort(
    (a, b) => (RATING_ORDER[a.rating] ?? 1) - (RATING_ORDER[b.rating] ?? 1),
  );
  const real = state.flashcards.find(
    (x) => x.id === cards[currentCardIdx % cards.length].id,
  );
  if (real) real.rating = rating;
  currentCardIdx++;
  saveState();
  renderFlashcard();
  renderDashboard();
}

document.getElementById("trace-code").textContent =
  `def append_item(val, bucket=[]):\n    bucket.append(val)\n    return bucket`;
document.getElementById("trace-question").textContent =
  "What happens on the second call with a different value?";
document.getElementById("trace-solution").textContent =
  "Default mutable lists persist across calls. Use bucket=None inside the function.";

function renderBugs() {
  document.getElementById("bugs-list").innerHTML = state.bugs
    .map(
      (b) =>
        `<div class="glass rounded-2xl p-4 text-sm space-y-1"><div class="flex justify-between"><span class="font-semibold text-cyan-400">${esc(b.topic)}</span><span class="font-mono text-xs text-zinc-500">${esc(b.date)}</span></div><p>${esc(b.error)}</p><p class="text-xs text-zinc-400">Cause: ${esc(b.cause)} · Fix: ${esc(b.fix)}</p></div>`,
    )
    .join("");
}
document.getElementById("add-bug-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.bugs.unshift({
    id: Date.now(),
    date: new Date().toISOString().slice(0, 10),
    topic: document.getElementById("bug-topic").value.trim(),
    error: document.getElementById("bug-error").value.trim(),
    cause: document.getElementById("bug-cause").value.trim(),
    fix: document.getElementById("bug-fix").value.trim(),
  });
  e.target.reset();
  saveState();
  renderBugs();
});

function saveSettings() {
  state.settings = {
    useOllama: document.getElementById("ollama-toggle").checked,
    url: document.getElementById("ollama-url").value.trim(),
    model: document.getElementById("ollama-model").value.trim(),
  };
  saveState();
  renderDashboard();
  alert("Saved.");
}
function exportData() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
  );
  a.download = "study_data.json";
  a.click();
}
function resetDemoData() {
  if (!confirm("Delete all your MicroSprint data in this browser?")) return;
  state = structuredClone(DEFAULT_STATE);
  saveState();
  renderAll();
}
function setTheme(isDark) {
  document.documentElement.classList.toggle("dark", isDark);
  document.getElementById("theme-label").textContent = isDark
    ? "Light mode"
    : "Dark mode";
  try {
    localStorage.setItem("studymate-theme", isDark ? "dark" : "light");
  } catch (e) {}
}
let savedTheme = null;
try {
  savedTheme = localStorage.getItem("studymate-theme");
} catch (e) {}
setTheme(savedTheme === "dark");
document
  .getElementById("theme-toggle")
  .addEventListener("click", () =>
    setTheme(!document.documentElement.classList.contains("dark")),
  );

function renderAll() {
  renderDashboard();
  renderTasks();
  renderFlashcard();
  renderBugs();
  updateTimerUI();
}
switchTab("dashboard");
renderAll();

// AI features: used when the Ollama setting is on and the page is opened through server.py
document.getElementById("ollama-toggle").checked = !!state.settings.useOllama;
document.getElementById("ollama-model").value =
  state.settings.model || "gemma4:e4b";
document.getElementById("ollama-url").classList.add("hidden");

async function ask(kind, title, text = "") {
  if (!state.settings.useOllama)
    throw new Error('Turn on "Use Local Ollama" in Settings and press Save.');
  if (location.protocol === "file:")
    throw new Error(
      'This page was opened as a file. Run "python3 server.py" and open http://localhost:8000 instead.',
    );
  const res = await fetch(`/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, text, model: state.settings.model }),
  }).catch(() => {
    throw new Error(
      "Cannot reach server.py. Check that it is still running in your terminal.",
    );
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const quizBox = document.getElementById("pmode-quiz");
quizBox.innerHTML =
  '<div class="flex gap-2"><input id="quiz-topic" aria-label="Quiz topic" placeholder="Quiz topic" class="flex-1 bg-zinc-900/70 border border-white/10 rounded-xl px-3 py-2 text-sm"><button id="quiz-go" class="px-4 rounded-xl bg-indigo-500 text-white text-sm">Make quiz</button></div><div id="quiz-out" class="space-y-3"></div>';
document.getElementById("quiz-go").onclick = async () => {
  const out = document.getElementById("quiz-out");
  const topic = document.getElementById("quiz-topic").value.trim();
  if (!topic) return;
  out.textContent = "Thinking…";
  try {
    const quiz = await ask("quiz", topic);
    out.innerHTML = quiz
      .map(
        (q) =>
          `<div class="glass rounded-2xl p-4 text-sm space-y-2"><p>${esc(q.question)}</p>${q.options.map((o, i) => `<button data-right="${i === q.answer}" class="block w-full text-left p-2 rounded-lg bg-zinc-900/60">${esc(o)}</button>`).join("")}<p class="why hidden text-zinc-400">${esc(q.why)}</p></div>`,
      )
      .join("");
    out.querySelectorAll("button").forEach(
      (b) =>
        (b.onclick = () => {
          b.textContent += b.dataset.right === "true" ? " ✓" : " ✗";
          b.parentElement.querySelector(".why").classList.remove("hidden");
          b.parentElement
            .querySelectorAll("button")
            .forEach((x) => (x.disabled = true));
        }),
    );
  } catch (e) {
    out.textContent = e.message;
  }
};

const form = document.getElementById("add-task-form");
form.insertAdjacentHTML(
  "afterend",
  '<button id="coach-go" class="text-sm text-cyan-400">Stuck? Get a 5-minute first step for your next task</button><p id="coach-out" class="text-sm"></p>',
);
document.getElementById("coach-go").onclick = async () => {
  const out = document.getElementById("coach-out");
  const task = state.tasks.find((t) => !t.done);
  if (!task) return (out.textContent = "Add a task first.");
  out.textContent = "Thinking…";
  try {
    out.textContent = `${task.title}: ${(await ask("coach", task.title))[0].step}`;
  } catch (e) {
    out.textContent = e.message;
  }
};

// Study habits: forgiving weekly goal, recall reviews, distraction log, activity map
const GAPS = [1, 3, 7, 14, 30];
const dayKey = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("en-CA");
};
function extras() {
  state.log ??= [];
  state.recalls ??= [];
  state.distractions ??= [];
  state.weeklyGoal ??= 4;
  return state;
}
const box = "glass rounded-2xl p-5 space-y-3 text-sm";
const btn =
  "px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-xs font-semibold";

document
  .getElementById("tab-dashboard")
  .insertAdjacentHTML(
    "beforeend",
    `<div id="habit-panel" class="${box}"></div>`,
  );
const timerTab = document.getElementById("tab-timer");
timerTab.insertAdjacentHTML(
  "beforeend",
  `<div class="max-w-md mx-auto space-y-3">
      <div class="flex gap-2 justify-center"><button class="${btn}" onclick="setTimerMinutes(50)">50 min</button><button class="${btn}" onclick="setTimerMinutes(90)">90 min</button></div>
      <div id="recall-box" class="${box} hidden"><label for="recall-text">Without looking, what do you remember?</label><textarea id="recall-text" rows="3" class="w-full p-2"></textarea><button id="recall-save" class="${btn}">Save for review</button></div>
      <div class="${box}"><label for="distraction">Got distracted? Note it and carry on.</label><div class="flex gap-2"><input id="distraction" class="flex-1 px-2 py-1"><button id="distraction-save" class="${btn}">Note it</button></div><p id="distraction-count"></p></div></div>`,
);

function renderHabits() {
  const s = extras();
  const monday = -((new Date().getDay() + 6) % 7);
  const perDay = {};
  s.log.forEach((e) => (perDay[e.date] = (perDay[e.date] || 0) + e.minutes));
  const days = [0, 1, 2, 3, 4, 5, 6].filter(
    (i) => perDay[dayKey(monday + i)],
  ).length;
  const cells = Array.from({ length: 56 }, (_, i) => dayKey(monday - 49 + i))
    .map((d) => {
      const m = perDay[d] || 0;
      return `<span title="${d}: ${m} min" style="width:14px;height:14px;border-radius:3px;background:${m ? `rgb(var(--a500) / ${Math.min(1, 0.3 + m / 90)})` : "var(--line)"}"></span>`;
    })
    .join("");
  const due = s.recalls.filter((r) => r.due && r.due <= dayKey());
  document.getElementById("habit-panel").innerHTML = `
        <div class="flex flex-wrap justify-between gap-2"><h3 class="font-semibold">This week: ${days} of ${esc(s.weeklyGoal)} study days</h3>
        <label>Weekly goal <input id="goal" type="number" min="1" max="7" value="${esc(s.weeklyGoal)}" class="w-14 px-2"> days</label></div>
        <p>${s.totalMinutes + s.recalls.length * 10} XP (1 per minute studied, 10 per recall note)</p>
        <div style="display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,14px);gap:3px;overflow-x:auto">${cells}</div>
        <h3 class="font-semibold">Reviews due: ${due.length}</h3>
        ${due.map((r) => `<details class="p-2"><summary>${esc(r.title)} (recall it, then open)</summary><p>${esc(r.text)}</p><button class="${btn}" data-review="${r.id}">Reviewed</button></details>`).join("")}`;
  document.getElementById("goal").onchange = (e) => {
    s.weeklyGoal = Math.min(7, Math.max(1, +e.target.value || 4));
    saveState();
    renderHabits();
  };
  document.querySelectorAll("[data-review]").forEach(
    (b) =>
      (b.onclick = () => {
        const r = s.recalls.find((x) => x.id === +b.dataset.review);
        r.step++;
        r.due = GAPS[r.step] ? dayKey(GAPS[r.step]) : null;
        saveState();
        renderHabits();
      }),
  );
  document.getElementById("distraction-count").textContent =
    `${s.distractions.filter((d) => d.date === dayKey()).length} noted today`;
  // Weekly goal replaces the all-or-nothing streak card
  const card = document.getElementById("kpi-grid").firstElementChild;
  if (card)
    card.innerHTML = `<div class="text-xs text-zinc-400">Study days this week</div><div class="text-2xl font-bold mt-1">${days}/${esc(s.weeklyGoal)}</div>`;
}

let lastSession = "Focus session";
function finishSession() {
  const s = extras();
  const mins = Math.round(timerTotal / 60);
  lastSession = `${mins}-min focus session`;
  s.sessionsCompleted++;
  s.totalMinutes += mins;
  s.log.push({ date: dayKey(), minutes: mins });
  document.getElementById("timer-start-btn").textContent = "Start";
  document.getElementById("timer-status").textContent = "Done";
  document.getElementById("recall-box").classList.remove("hidden");
  saveState();
  renderDashboard();
}

// Counts from the clock, so background tabs do not slow the timer
toggleTimer = function () {
  const button = document.getElementById("timer-start-btn");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    button.textContent = "Resume";
    document.getElementById("timer-status").textContent = "Paused";
    return;
  }
  if (timerLeft <= 0) timerLeft = timerTotal;
  const end = Date.now() + timerLeft * 1000;
  button.textContent = "Pause";
  document.getElementById("timer-status").textContent = "Focusing...";
  timerInterval = setInterval(() => {
    timerLeft = Math.max(0, Math.round((end - Date.now()) / 1000));
    updateTimerUI();
    if (!timerLeft) {
      clearInterval(timerInterval);
      timerInterval = null;
      finishSession();
    }
  }, 500);
};

document.getElementById("recall-save").onclick = () => {
  const text = document.getElementById("recall-text").value.trim();
  if (!text) return;
  extras().recalls.push({
    id: Date.now(),
    title: lastSession,
    text,
    step: 0,
    due: dayKey(GAPS[0]),
  });
  document.getElementById("recall-text").value = "";
  document.getElementById("recall-box").classList.add("hidden");
  saveState();
  renderHabits();
};
document.getElementById("distraction-save").onclick = () => {
  const input = document.getElementById("distraction");
  if (!input.value.trim()) return;
  extras().distractions.push({ date: dayKey(), text: input.value.trim() });
  input.value = "";
  saveState();
  renderHabits();
};

const baseDashboard = renderDashboard;
renderDashboard = function () {
  baseDashboard();
  renderHabits();
};
renderDashboard();

// Practice Studio fixes: stable card order, visible active mode, more traces, adding cards
let deck = [],
  cardPos = 0;
renderFlashcard = function () {
  const ids = state.flashcards.map((c) => c.id);
  // Order is set once per round, so rating a card does not reshuffle it
  if (
    cardPos >= deck.length ||
    deck.some((id) => !ids.includes(id)) ||
    ids.length !== deck.length
  ) {
    deck = [...state.flashcards]
      .sort(
        (a, b) => (RATING_ORDER[a.rating] ?? 1) - (RATING_ORDER[b.rating] ?? 1),
      )
      .map((c) => c.id);
    cardPos = 0;
  }
  const c = state.flashcards.find((x) => x.id === deck[cardPos]);
  if (!c) return;
  const card = document.getElementById("flashcard"),
    inner = card.firstElementChild;
  inner.style.transition = "none";
  card.classList.remove("flipped");
  void inner.offsetWidth;
  inner.style.transition = "";
  document.getElementById("fc-counter").textContent =
    `Card ${cardPos + 1} / ${deck.length}`;
  document.getElementById("fc-rating-badge").textContent = (
    c.rating || "unrated"
  ).toUpperCase();
  document.getElementById("fc-front").textContent = c.front;
  document.getElementById("fc-back").textContent = c.back;
};
rateCard = function (rating) {
  const c = state.flashcards.find((x) => x.id === deck[cardPos]);
  if (c) c.rating = rating;
  cardPos++;
  saveState();
  renderFlashcard();
  renderDashboard();
};

const modeButtons = document.querySelectorAll(".pmode-btn");
modeButtons.forEach((b) =>
  b.addEventListener("click", () =>
    modeButtons.forEach((x) => {
      x.classList.toggle("bg-indigo-500", x === b);
      x.classList.toggle("text-white", x === b);
      x.classList.toggle("glass", x !== b);
    }),
  ),
);

document
  .getElementById("pmode-flashcards")
  .insertAdjacentHTML(
    "beforeend",
    `<div class="glass rounded-2xl p-4 max-w-2xl mx-auto space-y-2 text-sm"><label for="new-front">Add your own card</label><input id="new-front" placeholder="Question" class="w-full p-2"><input id="new-back" aria-label="Answer" placeholder="Answer" class="w-full p-2"><button id="new-card" class="px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-xs">Add card</button></div>`,
  );
document.getElementById("new-card").onclick = () => {
  const front = document.getElementById("new-front"),
    back = document.getElementById("new-back");
  if (!front.value.trim() || !back.value.trim()) return;
  state.flashcards.push({
    id: Date.now(),
    front: front.value.trim(),
    back: back.value.trim(),
    rating: null,
  });
  front.value = back.value = "";
  saveState();
  renderFlashcard();
  renderDashboard();
};

const traces = [
  [
    "def append_item(val, bucket=[]):\n    bucket.append(val)\n    return bucket\n\nappend_item(1)\nprint(append_item(2))",
    "What is printed?",
    "[1, 2]. The default list is created once and reused. Use bucket=None.",
  ],
  [
    "grid = [[0] * 2] * 2\ngrid[0][0] = 1\nprint(grid)",
    "What is printed?",
    "[[1, 0], [1, 0]]. Both rows are the same list.",
  ],
  [
    "funcs = [lambda: i for i in range(3)]\nprint([f() for f in funcs])",
    "What is printed?",
    "[2, 2, 2]. Each lambda looks up i when called, after the loop has finished.",
  ],
];
let traceAt = 0;
function showTrace() {
  const [code, question, answer] = traces[traceAt];
  document.getElementById("trace-code").textContent = code;
  document.getElementById("trace-question").textContent = question;
  const sol = document.getElementById("trace-solution");
  sol.textContent = answer;
  sol.classList.add("hidden");
}
document
  .getElementById("pmode-trace")
  .insertAdjacentHTML(
    "beforeend",
    '<button id="trace-next" class="px-4 py-2 rounded-xl glass text-xs">Next snippet</button>',
  );
document.getElementById("trace-next").onclick = () => {
  traceAt = (traceAt + 1) % traces.length;
  showTrace();
};

document.getElementById("quiz-out").textContent =
  "Quizzes need Ollama: run server.py, then turn on Use Local Ollama in Settings.";
showTrace();
renderFlashcard();

// Delete buttons and empty-list messages
function decorate(listId, key, empty, render) {
  const list = document.getElementById(listId);
  if (!state[key].length) {
    list.innerHTML = `<p class="text-sm text-zinc-400">${empty}</p>`;
    return;
  }
  [...list.children].forEach((row, i) => {
    const b = document.createElement("button");
    b.textContent = "Delete";
    b.className = "text-xs text-zinc-400 underline";
    b.onclick = () => {
      if (!confirm("Delete this item?")) return;
      state[key].splice(i, 1);
      saveState();
      render();
      renderDashboard();
    };
    row.appendChild(b);
  });
}
for (const [name, listId, key, empty] of [
  [
    "renderTasks",
    "tasks-list",
    "tasks",
    "No tasks yet. Add one small thing to start.",
  ],
  ["renderBugs", "bugs-list", "bugs", "No bug post-mortems yet."],
]) {
  const base = window[name];
  const wrapped = () => {
    base();
    decorate(listId, key, empty, wrapped);
  };
  window[name] = wrapped;
  wrapped();
}

const ICONS = {
  dashboard: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1",
  timer: "M12 8v5l3 2M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9 2h6",
  practice: "M4 5h12v12H4zM8 21h12V9",
  bugs: "M9 9h6v8a3 3 0 0 1-6 0zM10 6a2 2 0 0 1 4 0M4 10l5 2M20 10l-5 2M4 19l5-3M20 19l-5-3",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
};
document
  .querySelectorAll("aside .nav-btn")
  .forEach((b) =>
    b.insertAdjacentHTML(
      "afterbegin",
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[b.dataset.tab]}"/></svg>`,
    ),
  );
// Keep all timer lengths together in one row
const presets = document.querySelector(
  '#tab-timer [onclick="setTimerMinutes(5)"]',
).parentElement;
presets.id = "presets";
document
  .querySelectorAll(
    '[onclick="setTimerMinutes(50)"], [onclick="setTimerMinutes(90)"]',
  )
  .forEach((b) => {
    const row = b.parentElement;
    b.textContent = b.textContent.replace(" min", "m");
    presets.appendChild(b);
    if (!row.children.length) row.remove();
  });

// Two-minute start: no setup, the timer begins at once
document
  .querySelector("#tab-dashboard > header")
  .insertAdjacentHTML(
    "beforeend",
    '<button id="two-min" class="px-4 py-3 rounded-xl text-sm">Start 2 minutes</button>',
  );
document.getElementById("two-min").onclick = () => {
  switchTab("timer");
  setTimerMinutes(2);
  toggleTimer();
};

// "When ..., I will ..." plan on each task
document
  .getElementById("add-task-form")
  .insertAdjacentHTML(
    "beforeend",
    '<input id="task-cue" aria-label="When will you start?" placeholder="When...? e.g. after lunch" class="px-3 rounded-xl">',
  );
// Read the plan before the form is cleared, then attach it to the new task
document.getElementById("add-task-form").addEventListener(
  "submit",
  () => {
    const cue = document.getElementById("task-cue"),
      text = cue.value.trim(),
      count = state.tasks.length;
    setTimeout(() => {
      if (text && state.tasks.length > count) {
        state.tasks.reduce((a, b) => (b.id > a.id ? b : a)).cue = text;
        saveState();
        renderTasks();
      }
      cue.value = "";
    });
  },
  true,
);
const tasksWithoutCue = renderTasks;
renderTasks = function () {
  tasksWithoutCue();
  if (!state.tasks.length) return;
  [...document.getElementById("tasks-list").children].forEach((row, i) => {
    const cue = state.tasks[i]?.cue;
    if (cue)
      row
        .querySelector("label")
        .insertAdjacentHTML(
          "beforeend",
          `<span class="text-xs text-zinc-400">When: ${esc(cue)}</span>`,
        );
  });
};
renderTasks();

// Flashcard works from the keyboard
const flashcard = document.getElementById("flashcard");
flashcard.tabIndex = 0;
flashcard.setAttribute("role", "button");
flashcard.setAttribute("aria-label", "Flip flashcard");
flashcard.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    flashcard.click();
  }
});

// Restore an exported backup
document.getElementById("import-file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!["tasks", "flashcards", "bugs"].every((k) => Array.isArray(data[k])))
      throw new Error();
    if (!confirm("Replace the data in this browser with this backup?")) return;
    for (const key of [
      "tasks",
      "flashcards",
      "bugs",
      "recalls",
      "log",
      "distractions",
    ])
      (data[key] ?? []).forEach((item, i) => {
        if ("id" in item) item.id = Number(item.id) || Date.now() + i;
      });
    for (const key of [
      "streak",
      "bestStreak",
      "sessionsCompleted",
      "totalMinutes",
    ])
      data[key] = Number(data[key]) || 0;
    saveData(data);
  } catch (err) {
    alert("That is not a MicroSprint backup file.");
  }
  e.target.value = "";
};
function saveData(data) {
  Object.assign(state, { recalls: [], log: [], distractions: [] }, data);
  state.settings ??= {};
  saveState();
  renderDashboard();
  renderTasks();
  renderBugs();
  renderFlashcard();
}
