/**
 * FlowMind — script.js
 * All features: notebook input, AI-style parsing, task cards,
 * focus mode, improve plan, smart grouping, insight, before/after,
 * floating add, task completion, parallax, stagger animations.
 */
'use strict';

/* ═══════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════ */
const S = {
  tasks:       [],        // { id, text, priority, group, order, done }
  focusOn:     false,
  activeGroup: 'all',
  hasRun:      false,     // true after first organise
  shuffles:    0,
};

/* ═══════════════════════════════════════════
   DOM REFS
   ═══════════════════════════════════════════ */
const el = id => document.getElementById(id);
const qs = sel => document.querySelector(sel);

const D = {
  navbar:      el('navbar'),
  notebook:    el('notebook'),
  wCount:      el('wCount'),
  cCount:      el('cCount'),
  charPill:    el('charPill'),
  btnOrganise: el('btnOrganise'),
  btnClear:    el('btnClear'),
  btnBack:     el('btnBack'),
  btnImprove:  el('btnImprove'),
  btnCopy:     el('btnCopy'),
  btnReOrg:    el('btnReOrganise'),
  btnFocus:    el('btnFocus'),
  btnToggle:   el('btnToggleView'),

  panelRaw:  el('panelRaw'),
  panelOut:  el('panelOut'),
  viewTabs:  el('viewTabs'),
  tabRaw:    el('tabRaw'),
  tabOut:    el('tabOut'),

  statsRow:  el('statsRow'),
  sHigh:     el('sHigh'),
  sMed:      el('sMed'),
  sLow:      el('sLow'),
  sTime:     el('sTime'),
  sTotal:    el('sTotal'),

  insightText: el('insightText'),
  groupChips:  el('groupChips'),

  listH: el('listH'),
  listM: el('listM'),
  listL: el('listL'),
  ccH:   el('ccH'),
  ccM:   el('ccM'),
  ccL:   el('ccL'),

  fabBtn:       el('fabBtn'),
  modalBackdrop:el('modalBackdrop'),
  modalX:       el('modalX'),
  qInput:       el('qInput'),
  qPriority:    el('qPriority'),
  qGroup:       el('qGroup'),
  btnQAdd:      el('btnQAdd'),

  toast:      el('toast'),
  fullLoader: el('fullLoader'),
};

/* ═══════════════════════════════════════════
   KEYWORD DICTIONARIES
   ═══════════════════════════════════════════ */
const KW = {
  high: [
    'urgent','asap','immediately','critical','deadline','important','must',
    'need to','submit','present','exam','due','emergency','boss','client',
    'call','meeting','interview','report','finish','complete','fix','launch',
    'ship','demo','present','review','approve','sign','contract','bill','pay',
  ],
  medium: [
    'should','plan','prepare','update','check','email','reply','send',
    'follow up','schedule','organise','organize','arrange','clean','write',
    'draft','read','research','study','test','build','create','make','set up',
  ],
  work: [
    'meeting','report','client','boss','email','presentation','project',
    'office','team','work','job','task','sprint','deploy','code','proposal',
    'invoice','sales','marketing','launch','review','deadline','schedule',
  ],
  study: [
    'study','exam','homework','assignment','class','lecture','course','book',
    'notes','thesis','revision','quiz','tutor','library','essay','research','read',
  ],
  health: [
    'doctor','dentist','medicine','workout','gym','run','jog','yoga','diet',
    'water','sleep','exercise','walk','health','clinic','appointment','meditate',
  ],
  personal: [
    'groceries','family','friend','movie','dinner','lunch','cook','shop',
    'relax','birthday','gift','party','travel','vacation','hobby','clean',
  ],
};

/* ═══════════════════════════════════════════
   INSIGHTS POOL
   ═══════════════════════════════════════════ */
const INSIGHTS = [
  "Tackle your single biggest High-priority task first. Everything else is noise until that's done.",
  "Group your communication tasks (emails, calls) into one dedicated time block — deep work deserves uninterrupted focus.",
  "Use 25-minute Pomodoro sprints for your High tasks. Short bursts beat marathon sessions every time.",
  "Your Low-priority tasks are perfect for low-energy afternoon slots — protect the morning for critical work.",
  "Saying NO to non-urgent items today is the highest form of productivity.",
  "Time-box each task. Parkinson's Law is real: work expands to fill the time you give it.",
  "Don't multitask — context switching costs up to 40% of your productive capacity.",
  "A 5-minute evening review locks in the day's gains and gives tomorrow a head-start.",
  "Batch similar tasks together to find flow faster and sustain it longer.",
  "Start with the task you're dreading most. The 'Eat the Frog' method removes the weight that hangs over your whole day.",
  "Plan for 70% of your day, not 100%. The unexpected 30% always shows up.",
];

/* ═══════════════════════════════════════════
   PARSING  —  Text → Tasks
   ═══════════════════════════════════════════ */
function parseText(rawText) {
  const text = rawText.trim();
  if (!text) return [];

  // 1. Split on sentence endings, commas, semicolons, "and/then" links
  const segments = text
    .replace(/([.!?])\s+(?=[A-Z])/g, '$1|||')  // sentence boundaries
    .replace(/([.!?])\s*$/g, '$1|||')           // trailing sentence end
    .split(/\|\|\||[,;]/)
    .map(s => s.trim())
    .filter(s => s.length > 3);

  const seen = new Set();
  const tasks = [];

  segments.forEach((seg, i) => {
    // Strip leading connectors / filler phrases
    const clean = seg
      .replace(/^(and|also|then|but|so|plus|also|oh|well|yeah|okay|ok)\s+/i, '')
      .replace(/^(i need to|i have to|i should|i must|i want to|need to|have to|should|must|want to|going to|gonna|gotta)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!clean || clean.length < 4) return;

    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    const text = clean.charAt(0).toUpperCase() + clean.slice(1);
    tasks.push({
      id:       `t-${Date.now()}-${i}`,
      text,
      priority: detectPriority(text),
      group:    detectGroup(text),
      order:    i + 1,
      done:     false,
    });
  });

  // Sort: high → medium → low, then by order
  tasks.sort((a, b) => {
    const rank = { high: 0, medium: 1, low: 2 };
    return rank[a.priority] - rank[b.priority] || a.order - b.order;
  });

  return tasks;
}

function kwScore(text, list) {
  const lo = text.toLowerCase();
  return list.reduce((n, kw) => n + (lo.includes(kw) ? 1 : 0), 0);
}

function detectPriority(text) {
  const h = kwScore(text, KW.high);
  const m = kwScore(text, KW.medium);
  if (h >= 1) return 'high';
  if (m >= 1) return 'medium';
  return 'low';
}

function detectGroup(text) {
  const scores = {
    work:     kwScore(text, KW.work),
    study:    kwScore(text, KW.study),
    health:   kwScore(text, KW.health),
    personal: kwScore(text, KW.personal),
  };
  const winner = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return winner[1] > 0 ? winner[0] : 'personal';
}

/* ═══════════════════════════════════════════
   IMPROVE / RESHUFFLE
   ═══════════════════════════════════════════ */
function reshuffleTasks(tasks) {
  const pList = ['high', 'medium', 'low'];
  return tasks.map(t => {
    const idx = pList.indexOf(t.priority);
    const roll = Math.random();
    const shift = roll < 0.35 ? -1 : roll < 0.55 ? 1 : 0;
    return { ...t,
      priority: pList[Math.max(0, Math.min(2, idx + shift))],
      done: false,
    };
  });
}

/* ═══════════════════════════════════════════
   RENDER
   ═══════════════════════════════════════════ */
const EMOJI = { work:'💼', study:'📚', personal:'🌿', health:'🏃' };

function renderAll() {
  const source = S.activeGroup === 'all'
    ? S.tasks
    : S.tasks.filter(t => t.group === S.activeGroup);

  const byP = { high: [], medium: [], low: [] };
  source.forEach(t => byP[t.priority].push(t));

  // Fill columns
  renderColumn(D.listH, D.ccH, byP.high,   'high');
  renderColumn(D.listM, D.ccM, byP.medium, 'medium');
  renderColumn(D.listL, D.ccL, byP.low,    'low');

  // Stats (always from all tasks, not filtered)
  const allH = S.tasks.filter(t => t.priority === 'high').length;
  const allM = S.tasks.filter(t => t.priority === 'medium').length;
  const allL = S.tasks.filter(t => t.priority === 'low').length;

  D.sHigh.textContent  = allH;
  D.sMed.textContent   = allM;
  D.sLow.textContent   = allL;
  D.sTotal.textContent = S.tasks.length;
  D.sTime.textContent  = S.tasks.length * 15;
}

function renderColumn(listEl, countEl, tasks, priority) {
  listEl.innerHTML = '';
  countEl.textContent = tasks.length;

  tasks.forEach((t, i) => {
    const card = buildCard(t, i + 1);
    card.style.animationDelay = `${i * 65}ms`;
    listEl.appendChild(card);
  });
}

function buildCard(task, num) {
  const card = document.createElement('div');
  card.className = `task-card ph-${task.priority}${task.done ? ' done' : ''}`;
  card.dataset.tid = task.id;
  card.setAttribute('role', 'listitem');
  card.setAttribute('aria-label', `Task: ${task.text}`);

  card.innerHTML = `
    <div class="task-meta">
      <div class="task-num">${num}</div>
      <span class="task-tag">${EMOJI[task.group] ?? '🌿'} ${task.group}</span>
      <div class="task-check" aria-hidden="true">${task.done ? '✓' : ''}</div>
    </div>
    <p class="task-text">${esc(task.text)}</p>
  `;

  card.addEventListener('click', () => completeTask(task.id, card));
  return card;
}

/* ═══════════════════════════════════════════
   TASK COMPLETION
   ═══════════════════════════════════════════ */
function completeTask(id, card) {
  const task = S.tasks.find(t => t.id === id);
  if (!task) return;
  task.done = !task.done;

  card.classList.add('flashing');
  setTimeout(() => {
    card.classList.remove('flashing');
    card.classList.toggle('done', task.done);
    const chk = card.querySelector('.task-check');
    if (chk) chk.textContent = task.done ? '✓' : '';
  }, 500);

  if (task.done) toast('✅ Task marked complete!');
}

/* ═══════════════════════════════════════════
   INSIGHT
   ═══════════════════════════════════════════ */
function pickInsight(tasks) {
  const h = tasks.filter(t => t.priority === 'high').length;
  if (h === 0) return "No High-priority tasks! Looks like a calm day — build momentum with your Medium tasks.";
  if (h > 5)  return "You have many High items. Consider delegating or deferring some — not everything that feels urgent truly is.";
  return INSIGHTS[Math.floor(Math.random() * INSIGHTS.length)];
}

/* ═══════════════════════════════════════════
   PANEL SWITCHING
   ═══════════════════════════════════════════ */
function showOutput() {
  D.panelRaw.classList.add('hidden');
  D.panelOut.classList.remove('hidden');
  D.viewTabs.classList.remove('hidden');
  activateTab('out');
  D.panelOut.scrollIntoView({ behavior:'smooth', block:'start' });
}

function showInput() {
  D.panelOut.classList.add('hidden');
  D.panelRaw.classList.remove('hidden');
  activateTab('raw');
}

function activateTab(which) {
  const isOut = which === 'out';
  D.tabRaw.classList.toggle('active', !isOut);
  D.tabOut.classList.toggle('active', isOut);
  D.tabRaw.setAttribute('aria-selected', String(!isOut));
  D.tabOut.setAttribute('aria-selected', String(isOut));
}

/* ═══════════════════════════════════════════
   ORGANISE — main action
   ═══════════════════════════════════════════ */
async function organise() {
  const raw = D.notebook.innerText.trim();
  if (!raw) {
    shake(D.notebook);
    toast('✏️ Write something in the notebook first!');
    return;
  }

  // Loading
  D.btnOrganise.disabled = true;
  D.btnOrganise.innerHTML = '<span style="animation:spin .7s linear infinite;display:inline-block">⚙️</span> Analysing…';
  D.fullLoader.classList.remove('hidden');

  await sleep(850);  // Feels like real AI thinking

  const tasks = parseText(raw);

  D.fullLoader.classList.add('hidden');
  D.btnOrganise.disabled = false;
  D.btnOrganise.innerHTML = '<span class="btn-glow-ring"></span>✨ Organise My Thoughts';

  if (!tasks.length) {
    toast('🤔 No tasks found. Try separating them with commas or periods.');
    return;
  }

  S.tasks = tasks;
  S.hasRun = true;
  S.shuffles = 0;
  S.activeGroup = 'all';
  resetGroupChips();

  D.insightText.textContent = pickInsight(tasks);
  renderAll();
  showOutput();
  toast(`🎉 ${tasks.length} task${tasks.length > 1 ? 's' : ''} organised!`);
}

/* ═══════════════════════════════════════════
   FOCUS MODE
   ═══════════════════════════════════════════ */
function toggleFocus() {
  S.focusOn = !S.focusOn;
  document.body.classList.toggle('focus-on', S.focusOn);
  D.btnFocus.classList.toggle('on', S.focusOn);
  D.btnFocus.setAttribute('aria-pressed', String(S.focusOn));
  // Update the text node (second child) of the focus button
  const focusTextNode = D.btnFocus.childNodes[D.btnFocus.childNodes.length - 1];
  if (focusTextNode && focusTextNode.nodeType === Node.TEXT_NODE) {
    focusTextNode.textContent = S.focusOn ? ' Exit Focus' : ' Focus Mode';
  }
  toast(S.focusOn ? '🎯 Focus Mode ON — showing only High tasks' : '👁 Focus Mode OFF');
}

/* ═══════════════════════════════════════════
   IMPROVE PLAN
   ═══════════════════════════════════════════ */
function improve() {
  if (!S.tasks.length) return;
  S.shuffles++;
  D.btnImprove.textContent = '🔀 Reshuffling…';
  D.btnImprove.disabled = true;

  setTimeout(() => {
    S.tasks = reshuffleTasks(S.tasks);
    D.insightText.textContent = pickInsight(S.tasks);
    renderAll();
    D.btnImprove.textContent = '🔀 Improve Plan';
    D.btnImprove.disabled = false;
    toast(`🔀 Priorities reshuffled (pass ${S.shuffles})`);
  }, 500);
}

/* ═══════════════════════════════════════════
   COPY ALL
   ═══════════════════════════════════════════ */
function copyAll() {
  if (!S.tasks.length) return;
  const lines = ['📋 FlowMind Task List\n'];
  const labels = { high:'🔴 HIGH', medium:'🟡 MEDIUM', low:'🟢 LOW' };
  ['high','medium','low'].forEach(p => {
    const group = S.tasks.filter(t => t.priority === p);
    if (!group.length) return;
    lines.push(`\n${labels[p]}`);
    group.forEach((t, i) => {
      lines.push(`  ${i+1}. [${t.group.toUpperCase()}] ${t.text}${t.done ? ' ✓':''}`);
    });
  });
  lines.push(`\n💡 ${D.insightText.textContent}`);

  navigator.clipboard.writeText(lines.join('\n'))
    .then(() => toast('📋 Copied to clipboard!'))
    .catch(() => toast('❌ Copy failed — try manually'));
}

/* ═══════════════════════════════════════════
   GROUP FILTER CHIPS
   ═══════════════════════════════════════════ */
function resetGroupChips() {
  document.querySelectorAll('.chip').forEach(c => {
    const isAll = c.dataset.g === 'all';
    c.classList.toggle('active', isAll);
    c.setAttribute('aria-pressed', String(isAll));
  });
}

function setupGroupChips() {
  D.groupChips.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    document.querySelectorAll('.chip').forEach(c => {
      c.classList.remove('active');
      c.setAttribute('aria-pressed', 'false');
    });
    chip.classList.add('active');
    chip.setAttribute('aria-pressed', 'true');
    S.activeGroup = chip.dataset.g;
    renderAll();
  });
}

/* ═══════════════════════════════════════════
   BEFORE / AFTER TABS
   ═══════════════════════════════════════════ */
function setupViewTabs() {
  D.tabRaw.addEventListener('click', () => {
    if (!D.panelRaw.classList.contains('hidden')) return;
    showInput();
  });
  D.tabOut.addEventListener('click', () => {
    if (!S.hasRun) { toast('✏️ Organise your thoughts first!'); return; }
    if (!D.panelOut.classList.contains('hidden')) return;
    showOutput();
  });
  D.btnToggle.addEventListener('click', () => {
    if (!S.hasRun) { toast('✏️ Organise your thoughts first!'); return; }
    const outVisible = !D.panelOut.classList.contains('hidden');
    outVisible ? showInput() : showOutput();
  });
}

/* ═══════════════════════════════════════════
   NOTEBOOK STATS
   ═══════════════════════════════════════════ */
function updateStats() {
  const txt = D.notebook.innerText;
  const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
  const chars = txt.length;
  D.wCount.textContent = words;
  D.cCount.textContent = Math.min(chars, 2000);
  D.charPill.classList.toggle('warn', chars > 1900);
}

/* ═══════════════════════════════════════════
   QUICK ADD MODAL
   ═══════════════════════════════════════════ */
function openModal()  { D.modalBackdrop.classList.remove('hidden'); setTimeout(()=>D.qInput.focus(),80); }
function closeModal() { D.modalBackdrop.classList.add('hidden'); D.qInput.value=''; }

function addQuickTask() {
  const txt = D.qInput.value.trim();
  if (!txt) { shake(D.qInput); return; }

  const task = {
    id:       `t-q-${Date.now()}`,
    text:     txt.charAt(0).toUpperCase() + txt.slice(1),
    priority: D.qPriority.value,
    group:    D.qGroup.value,
    order:    S.tasks.length + 1,
    done:     false,
  };

  S.tasks.push(task);
  renderAll();

  if (!S.hasRun) {
    S.hasRun = true;
    D.insightText.textContent = pickInsight(S.tasks);
    D.viewTabs.classList.remove('hidden');
    showOutput();
  } else if (D.panelOut.classList.contains('hidden')) {
    showOutput();
  }

  closeModal();
  toast('✅ Task added!');
}

/* ═══════════════════════════════════════════
   PARALLAX
   ═══════════════════════════════════════════ */
function setupParallax() {
  const orbs = document.querySelectorAll('.orb');
  let frame;
  document.addEventListener('mousemove', e => {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const cx = innerWidth / 2, cy = innerHeight / 2;
      const dx = (e.clientX - cx) / cx;
      const dy = (e.clientY - cy) / cy;
      orbs.forEach((o, i) => {
        const d = (i + 1) * 14;
        o.style.transform = `translate(${dx*d}px,${dy*d}px)`;
      });
    });
  }, { passive: true });
}

/* ═══════════════════════════════════════════
   NAVBAR SCROLL
   ═══════════════════════════════════════════ */
function setupNavbar() {
  window.addEventListener('scroll', () => {
    D.navbar.classList.toggle('scrolled', scrollY > 30);
  }, { passive: true });
}

/* ═══════════════════════════════════════════
   TOAST
   ═══════════════════════════════════════════ */
let _toastT;
function toast(msg) {
  clearTimeout(_toastT);
  D.toast.textContent = msg;
  D.toast.classList.remove('hidden');
  // restart animation
  D.toast.style.animation = 'none';
  D.toast.offsetHeight;
  D.toast.style.animation = '';
  _toastT = setTimeout(() => D.toast.classList.add('hidden'), 3200);
}

/* ═══════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════ */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function esc(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function shake(element) {
  element.style.animation = 'none';
  element.offsetHeight;
  element.style.animation = 'shake .42s var(--ease)';
  setTimeout(() => (element.style.animation = ''), 500);
}

/* ═══════════════════════════════════════════
   KEYBOARD SHORTCUTS
   ═══════════════════════════════════════════ */
function setupKeyboard() {
  document.addEventListener('keydown', e => {
    // Esc → close modal or exit focus
    if (e.key === 'Escape') {
      if (!D.modalBackdrop.classList.contains('hidden')) { closeModal(); return; }
      if (S.focusOn) { toggleFocus(); return; }
    }
    // Ctrl/Cmd + Enter → organise
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      organise();
    }
    // In modal — Enter to add
    if (e.key === 'Enter' && document.activeElement === D.qInput) {
      addQuickTask();
    }
  });
}

/* ═══════════════════════════════════════════
   NOTEBOOK CHARACTER LIMIT + PASTE
   ═══════════════════════════════════════════ */
function setupNotebook() {
  D.notebook.addEventListener('input', updateStats);

  D.notebook.addEventListener('paste', e => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    // Trim to max 2000
    const current = D.notebook.innerText.length;
    const allowed = Math.max(0, 2000 - current);
    document.execCommand('insertText', false, text.slice(0, allowed));
  });

  D.notebook.addEventListener('keydown', e => {
    if (D.notebook.innerText.length >= 2000 &&
        !['Backspace','Delete','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key) &&
        !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
    }
  });
}

/* ═══════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════ */
function init() {
  setupNotebook();
  setupParallax();
  setupNavbar();
  setupViewTabs();
  setupGroupChips();
  setupKeyboard();

  /* ── Primary actions ── */
  D.btnOrganise.addEventListener('click', organise);
  D.btnReOrg    && D.btnReOrg.addEventListener('click', organise);
  D.btnClear    && D.btnClear.addEventListener('click', () => {
    D.notebook.innerHTML = '';
    updateStats();
    toast('🗑 Notebook cleared');
  });
  D.btnBack.addEventListener('click', showInput);
  D.btnImprove.addEventListener('click', improve);
  D.btnCopy.addEventListener('click', copyAll);
  D.btnFocus.addEventListener('click', toggleFocus);

  /* ── FAB & Modal ── */
  D.fabBtn.addEventListener('click', openModal);
  D.modalX.addEventListener('click', closeModal);
  D.modalBackdrop.addEventListener('click', e => {
    if (e.target === D.modalBackdrop) closeModal();
  });
  D.btnQAdd.addEventListener('click', addQuickTask);
}

document.addEventListener('DOMContentLoaded', init);
