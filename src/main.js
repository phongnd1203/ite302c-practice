import './style.css';
import { parseMarkdown, validateExam, isCorrect, score10, shuffle, LETTERS } from './lib.js';

// Every JSON file in src/exams is bundled and shows up as an exam automatically.
const bundled = Object.values(import.meta.glob('./exams/*.json', { eager: true, import: 'default' }));

// ---------- storage ----------
const NS = 'ite302c:';
const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(NS + k)) ?? fallback; } catch { return fallback; }
};
const save = (k, v) => {
  try { localStorage.setItem(NS + k, JSON.stringify(v)); }
  catch { alert('Bộ nhớ trình duyệt đã đầy, không lưu được. Hãy xoá bớt đề tự thêm.'); }
};
const drop = k => localStorage.removeItem(NS + k);

const allExams = () => [...bundled, ...load('custom', [])];
const findExam = id => allExams().find(e => e.id === id);
const stats = () => load('stats:' + exam.id, {});
function record(examId, marks) { // marks: [questionId, correct][]
  const s = load('stats:' + examId, {});
  for (const [qid, ok] of marks) {
    const r = (s[qid] ??= {});
    r.last = ok;
    r[ok ? 'right' : 'wrong'] = (r[ok ? 'right' : 'wrong'] ?? 0) + 1;
  }
  save('stats:' + examId, s);
}

// ---------- state ----------
const app = document.getElementById('app');
let view = 'home';
let exam = null;                    // exam currently opened
let practice = null;                // { qs, i, picked, right, wrongs }
let mock = load('session', null);   // in-progress mock exam, survives reloads
let result = null;                  // history entry being shown
let resFilter = 'all';
let query = '';

// ---------- helpers ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = sec => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const date = ts => new Date(ts).toLocaleString('vi-VN');
// Letters as displayed on screen (options may be shuffled).
const shown = (q, keys) => keys.map(k => LETTERS[q.options.findIndex(o => o.key === k)]).sort().join(', ');
const picked = () => [...app.querySelectorAll('input[name=a]:checked')].map(i => i.value).sort();
const remaining = () => Math.max(0, Math.round((mock.endAt - Date.now()) / 1000));
const pct = (a, b) => (b ? (a / b) * 100 : 0);

function groups() {
  const s = stats(), qs = exam.questions;
  return {
    all: qs,
    wrong: qs.filter(q => s[q.id]?.last === false),
    unseen: qs.filter(q => s[q.id]?.last === undefined),
    star: qs.filter(q => s[q.id]?.star),
    right: qs.filter(q => s[q.id]?.last === true),
  };
}

function questionHTML(q, { star, label = '' } = {}) {
  const multi = q.answer.length > 1;
  return `
    <div class="qhead">
      <div>
        ${label ? `<p class="muted">${label}</p>` : ''}
        <div class="q">${esc(q.text)}</div>
        ${multi ? `<p class="pill">Chọn ${q.answer.length} đáp án</p>` : ''}
      </div>
      ${star === undefined ? '' : `<button class="star ${star ? 'on' : ''}" data-act="star" data-qid="${q.id}"
        aria-pressed="${!!star}" title="Đánh dấu câu này">${star ? '★' : '☆'}</button>`}
    </div>`;
}

function optionsHTML(q, { picked = [], reveal = false, name = 'a' } = {}) {
  const type = q.answer.length > 1 ? 'checkbox' : 'radio';
  return `<div class="opts">${q.options.map((o, n) => {
    const right = q.answer.includes(o.key), chose = picked.includes(o.key);
    const cls = reveal ? (right ? 'ok' : chose ? 'bad' : '') : '';
    const mark = reveal ? (right ? '<span class="mark">✓ Đáp án</span>' : chose ? '<span class="mark">✗ Bạn chọn</span>' : '') : '';
    return `<label class="opt ${cls}">
      <input type="${type}" name="${name}" value="${o.key}" ${chose ? 'checked' : ''} ${reveal ? 'disabled' : ''}>
      <span><b>${LETTERS[n]}.</b> ${esc(o.text)}</span>${mark}
    </label>`;
  }).join('')}</div>`;
}

// ---------- views ----------
function homeView() {
  const hist = load('history', []);
  return `
    ${mock ? `<div class="banner">
      <span>Bạn có bài thi thử đang làm dở: <b>${esc(mock.title)}</b> (còn ${fmt(remaining())})</span>
      <span class="controls"><button class="primary" data-act="m-resume">Làm tiếp</button>
      <button data-act="m-discard">Huỷ bài</button></span></div>` : ''}
    <h1>Chọn đề</h1>
    <div class="grid">${allExams().map(e => {
      const h = hist.filter(x => x.examId === e.id);
      const best = h.length ? Math.max(...h.map(x => x.score)) : null;
      return `<div class="card">
        <h2>${esc(e.title)}</h2>
        <p class="muted">${e.questions.length} câu · ${h.length} lần thi${best !== null ? ` · cao nhất <b>${best}</b>` : ''}</p>
        <div class="controls">
          <button class="primary" data-act="open" data-id="${esc(e.id)}">Vào đề</button>
          ${e.id.startsWith('custom-') ? `<button data-act="del-exam" data-id="${esc(e.id)}">Xoá</button>` : ''}
        </div>
      </div>`;
    }).join('')}</div>
    <section class="panel">
      <h2>Thêm đề của bạn</h2>
      <p class="muted">File <code>.md</code> cùng định dạng đề SU26-RE (<code>### Câu</code>, <code>- A.</code>, <code>**Đáp án: AB**</code>)
        hoặc file <code>.json</code>. Đề thêm vào chỉ lưu trên trình duyệt này.</p>
      <input type="file" id="import" accept=".md,.json,.txt" aria-label="Chọn file đề">
    </section>`;
}

function examView() {
  const g = groups(), n = exam.questions.length;
  const hist = load('history', []).filter(h => h.examId === exam.id);
  const filters = [['all', 'Tất cả'], ['wrong', 'Câu làm sai'], ['unseen', 'Chưa làm'], ['star', 'Đã đánh dấu ★']];
  return `
    <nav><button class="link" data-act="home">← Danh sách đề</button></nav>
    <h1>${esc(exam.title)}</h1>
    <div class="bar" role="progressbar" aria-valuenow="${g.right.length}" aria-valuemax="${n}"><div style="width:${pct(g.right.length, n)}%"></div></div>
    <p class="muted">Đã thuộc ${g.right.length}/${n} câu · Đang sai ${g.wrong.length} · Chưa làm ${g.unseen.length} · Đánh dấu ${g.star.length}</p>

    <section class="panel">
      <h2>📖 Ôn tập</h2>
      <p class="muted">Làm từng câu, xem đáp án ngay sau khi trả lời. Kết quả được nhớ để lọc câu sai.</p>
      <label class="check"><input type="checkbox" id="shuffle" ${load('shuffle', true) ? 'checked' : ''}> Trộn câu hỏi &amp; đáp án</label>
      <div class="controls">
        ${filters.map(([f, label]) => `<button data-act="practice" data-filter="${f}" ${g[f].length ? '' : 'disabled'}>${label} (${g[f].length})</button>`).join('')}
      </div>
      <div class="controls"><button class="link" data-act="browse">Xem toàn bộ câu hỏi &amp; đáp án →</button></div>
    </section>

    <section class="panel">
      <h2>📝 Thi thử</h2>
      <p class="muted">Câu hỏi và đáp án được trộn, có tính giờ, chỉ xem đáp án sau khi nộp bài.</p>
      <div class="controls">
        <label>Số câu <input type="number" id="m-count" min="1" max="${n}" value="${n}"></label>
        <label>Thời gian (phút) <input type="number" id="m-min" min="1" max="300" value="60"></label>
        <button class="primary" data-act="mock-start">Bắt đầu thi</button>
      </div>
    </section>

    <section class="panel">
      <h2>🕘 Lịch sử thi</h2>
      ${hist.length ? `<table>
        <thead><tr><th>Thời điểm</th><th>Điểm</th><th>Đúng</th><th>Thời gian</th><th></th></tr></thead>
        <tbody>${hist.map(h => `<tr>
          <td>${date(h.date)}</td><td><b>${h.score}</b></td><td>${h.correct}/${h.total}</td>
          <td>${fmt(h.duration)}${h.timeUp ? ' ⏰' : ''}</td>
          <td><button class="link" data-act="view-result" data-hid="${h.id}">Xem lại</button></td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">Chưa có lần thi nào.</p>'}
      <div class="controls"><button class="link danger" data-act="reset">Xoá tiến độ ôn tập &amp; lịch sử của đề này</button></div>
    </section>`;
}

function practiceView() {
  const p = practice;
  if (p.i >= p.qs.length) {
    return `
      <h1>Hoàn thành lượt ôn tập 🎉</h1>
      <p class="score"><span class="big">${p.right}/${p.qs.length}</span> câu đúng</p>
      <div class="controls">
        ${p.wrongs.length ? `<button class="primary" data-act="p-wrongs">Ôn lại ${p.wrongs.length} câu sai</button>` : ''}
        <button data-act="back">Về trang đề</button>
      </div>`;
  }
  const q = p.qs[p.i], done = p.picked !== null, ok = done && isCorrect(p.picked, q.answer);
  return `
    <nav><button class="link" data-act="back">← Thoát ôn tập</button>
      <span class="muted">Câu ${p.i + 1}/${p.qs.length} · Đúng ${p.right}</span></nav>
    <div class="bar"><div style="width:${pct(p.i, p.qs.length)}%"></div></div>
    ${questionHTML(q, { star: !!stats()[q.id]?.star })}
    ${optionsHTML(q, { picked: p.picked ?? [], reveal: done })}
    ${done ? `<p class="msg ${ok ? 'ok' : 'bad'}" role="status">${ok ? '✓ Chính xác!' : `✗ Chưa đúng. Đáp án: ${shown(q, q.answer)}`}</p>` : ''}
    <div class="controls">
      ${done ? '<button class="primary" data-act="p-next">Câu tiếp →</button>' : '<button class="primary" data-act="p-check">Kiểm tra</button>'}
    </div>
    <p class="muted hint">Phím tắt: 1–${q.options.length} chọn đáp án · Enter kiểm tra / sang câu tiếp</p>`;
}

function browseView() {
  return `
    <nav><button class="link" data-act="back">← Trang đề</button></nav>
    <h1>Toàn bộ câu hỏi</h1>
    <input type="search" id="search" placeholder="Tìm theo nội dung câu hỏi hoặc đáp án…" value="${esc(query)}" aria-label="Tìm câu hỏi">
    <div id="blist">${browseList()}</div>`;
}

function browseList() {
  const s = stats(), needle = query.trim().toLowerCase();
  const qs = exam.questions.filter(q => !needle
    || [q.text, ...q.options.map(o => o.text)].join(' ').toLowerCase().includes(needle));
  return `<p class="muted">${qs.length} câu</p>` + qs.map(q => {
    const r = s[q.id];
    const label = `Câu ${q.id}${r ? ` · đúng ${r.right ?? 0} lần, sai ${r.wrong ?? 0} lần` : ''}`;
    return `<div class="review">${questionHTML(q, { star: !!r?.star, label })}${optionsHTML(q, { reveal: true, name: `b${q.id}` })}</div>`;
  }).join('');
}

function mockView() {
  const m = mock, q = m.qs[m.cur], flagged = m.flags.includes(m.cur);
  return `
    <div class="mockbar">
      <span class="timer" id="timer" aria-label="Thời gian còn lại">${fmt(remaining())}</span>
      <span class="muted" id="answered">Đã làm ${m.answers.filter(a => a.length).length}/${m.qs.length}</span>
      <button class="primary" data-act="m-submit">Nộp bài</button>
    </div>
    <div class="mock">
      <div>
        ${questionHTML(q, { label: `Câu ${m.cur + 1}/${m.qs.length}${flagged ? ' · 🚩 đã gắn cờ' : ''}` })}
        ${optionsHTML(q, { picked: m.answers[m.cur] })}
        <div class="controls">
          <button data-act="m-go" data-i="${m.cur - 1}" ${m.cur === 0 ? 'disabled' : ''}>← Câu trước</button>
          <button data-act="m-flag">${flagged ? 'Bỏ cờ' : '🚩 Gắn cờ'}</button>
          <button data-act="m-go" data-i="${m.cur + 1}" ${m.cur === m.qs.length - 1 ? 'disabled' : ''}>Câu sau →</button>
        </div>
        <p class="muted hint">Phím tắt: 1–${q.options.length} chọn đáp án · ← → chuyển câu</p>
      </div>
      <aside class="palette" aria-label="Danh sách câu">${m.qs.map((_, k) => `<button data-act="m-go" data-i="${k}"
        class="${k === m.cur ? 'cur' : ''} ${m.answers[k].length ? 'done' : ''} ${m.flags.includes(k) ? 'flag' : ''}"
        aria-label="Câu ${k + 1}">${k + 1}</button>`).join('')}</aside>
    </div>`;
}

function resultView() {
  const r = result;
  const items = r.qs.map((q, k) => ({ q, k, a: r.answers[k], ok: isCorrect(r.answers[k], q.answer) }));
  const wrong = items.filter(x => !x.ok);
  const list = items.filter(x => resFilter === 'all' || (resFilter === 'right') === x.ok);
  const tabs = [['all', `Tất cả (${items.length})`], ['wrong', `Sai / bỏ trống (${wrong.length})`], ['right', `Đúng (${items.length - wrong.length})`]];
  return `
    <nav><button class="link" data-act="back">← Trang đề</button></nav>
    <h1>Kết quả thi thử</h1>
    <div class="score">
      <span class="big ${r.score >= 5 ? 'ok' : 'bad'}">${r.score}</span>
      <div>${r.correct}/${r.total} câu đúng · làm trong ${fmt(r.duration)}${r.timeUp ? ' · ⏰ hết giờ, tự nộp' : ''}
        <div class="muted">${esc(r.title)} · ${date(r.date)}</div></div>
    </div>
    <div class="controls">
      <button class="primary" data-act="mock-again">Thi lại</button>
      ${wrong.length ? `<button data-act="r-wrongs">Ôn tập ${wrong.length} câu sai</button>` : ''}
    </div>
    <div class="tabs" role="tablist">${tabs.map(([f, label]) =>
      `<button role="tab" aria-selected="${resFilter === f}" class="${resFilter === f ? 'active' : ''}" data-act="r-filter" data-f="${f}">${label}</button>`).join('')}</div>
    ${list.map(x => `<div class="review">
      ${questionHTML(x.q, { label: `Câu ${x.k + 1} · ${x.ok ? '<span class="ok">Đúng</span>' : x.a.length ? '<span class="bad">Sai</span>' : '<span class="bad">Bỏ trống</span>'}` })}
      ${optionsHTML(x.q, { picked: x.a, reveal: true, name: `r${x.k}` })}
    </div>`).join('')}`;
}

// ---------- actions ----------
function startPractice(qs) {
  const mix = load('shuffle', true);
  practice = {
    qs: (mix ? shuffle(qs) : qs).map(q => ({ ...q, options: mix ? shuffle(q.options) : q.options })),
    i: 0, picked: null, right: 0, wrongs: [],
  };
  go('practice');
}

function startMock(count, minutes) {
  if (mock && !confirm('Bài thi đang làm dở sẽ bị huỷ. Tiếp tục?')) return;
  const qs = shuffle(exam.questions).slice(0, count).map(q => ({ ...q, options: shuffle(q.options) }));
  const now = Date.now();
  mock = { examId: exam.id, title: exam.title, qs, answers: qs.map(() => []), flags: [], cur: 0, minutes, startAt: now, endAt: now + minutes * 60000 };
  save('session', mock);
  go('mock');
}

function submitMock(timeUp = false) {
  const m = mock, blank = m.answers.filter(a => !a.length).length;
  if (!timeUp && !confirm(blank ? `Còn ${blank} câu chưa làm. Vẫn nộp bài?` : 'Nộp bài?')) return;
  const marks = m.qs.map((q, k) => isCorrect(m.answers[k], q.answer));
  const correct = marks.filter(Boolean).length;
  const entry = {
    id: Date.now(), examId: m.examId, title: m.title, date: Date.now(), timeUp,
    total: m.qs.length, correct, score: score10(correct, m.qs.length), minutes: m.minutes,
    duration: Math.max(0, Math.round((Math.min(Date.now(), m.endAt) - m.startAt) / 1000)),
    qs: m.qs, answers: m.answers,
  };
  // shortcut: history keeps the last 30 attempts in localStorage; move to IndexedDB if exams get much larger.
  save('history', [entry, ...load('history', [])].slice(0, 30));
  record(m.examId, m.qs.map((q, k) => [q.id, marks[k]]));
  mock = null;
  drop('session');
  if (timeUp) alert('Hết giờ! Bài thi đã được tự động nộp.');
  showResult(entry);
}

function showResult(entry) {
  result = entry;
  exam = findExam(entry.examId) ?? exam;
  resFilter = 'all';
  go('result');
}

async function importFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const ex = /\.json$/i.test(file.name)
      ? validateExam(JSON.parse(text))
      : parseMarkdown(text, file.name.replace(/\.\w+$/, ''));
    if (!ex.questions.length) throw new Error('Không đọc được câu hỏi nào. Kiểm tra lại định dạng file.');
    save('custom', [...load('custom', []), { ...ex, id: `custom-${Date.now()}` }]);
    render();
  } catch (err) {
    alert('Không thêm được đề: ' + err.message);
  }
}

const actions = {
  home: () => go('home'),
  back: () => go(exam ? 'exam' : 'home'),
  open: d => { exam = findExam(d.id); go('exam'); },
  'del-exam': d => {
    if (!confirm('Xoá đề này cùng tiến độ và lịch sử của nó?')) return;
    save('custom', load('custom', []).filter(e => e.id !== d.id));
    drop('stats:' + d.id);
    save('history', load('history', []).filter(h => h.examId !== d.id));
    render();
  },
  reset: () => {
    if (!confirm('Xoá toàn bộ tiến độ ôn tập và lịch sử thi của đề này?')) return;
    drop('stats:' + exam.id);
    save('history', load('history', []).filter(h => h.examId !== exam.id));
    render();
  },
  browse: () => { query = ''; go('browse'); },
  star: d => {
    const s = stats(), r = (s[d.qid] ??= {});
    r.star = !r.star;
    save('stats:' + exam.id, s);
    if (view === 'browse') document.getElementById('blist').innerHTML = browseList();
    else render();
  },

  practice: d => startPractice(groups()[d.filter]),
  'p-check': () => {
    const p = practice, q = p.qs[p.i], a = picked();
    if (!a.length) return;
    p.picked = a;
    const ok = isCorrect(a, q.answer);
    if (ok) p.right++; else p.wrongs.push(q);
    record(exam.id, [[q.id, ok]]);
    render();
  },
  'p-next': () => { practice.i++; practice.picked = null; go('practice'); },
  'p-wrongs': () => startPractice(practice.wrongs),

  'mock-start': () => {
    const n = exam.questions.length;
    const count = Math.min(n, Math.max(1, parseInt(document.getElementById('m-count').value, 10) || n));
    const minutes = Math.min(300, Math.max(1, parseInt(document.getElementById('m-min').value, 10) || 60));
    startMock(count, minutes);
  },
  'm-resume': () => { exam = findExam(mock.examId) ?? exam; go('mock'); },
  'm-discard': () => { if (confirm('Huỷ bài thi đang làm dở?')) { mock = null; drop('session'); render(); } },
  'm-go': d => {
    const i = Number(d.i);
    if (i < 0 || i >= mock.qs.length) return;
    mock.cur = i;
    save('session', mock);
    render();
  },
  'm-flag': () => {
    const f = mock.flags, i = f.indexOf(mock.cur);
    i >= 0 ? f.splice(i, 1) : f.push(mock.cur);
    save('session', mock);
    render();
  },
  'm-submit': () => submitMock(),

  'view-result': d => showResult(load('history', []).find(h => String(h.id) === d.hid)),
  'r-filter': d => { resFilter = d.f; render(); },
  'r-wrongs': () => startPractice(result.qs.filter((q, k) => !isCorrect(result.answers[k], q.answer))),
  'mock-again': () => startMock(result.total, result.minutes ?? 60),
};

// ---------- wiring ----------
const views = { home: homeView, exam: examView, practice: practiceView, browse: browseView, mock: mockView, result: resultView };
function render() {
  if (view !== 'home' && !exam) view = 'home';
  if (view === 'mock' && !mock) view = 'home';
  app.innerHTML = views[view]();
}
function go(v) {
  view = v;
  render();
  scrollTo(0, 0);
}

app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act]?.(el.dataset);
});

app.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'import') importFile(t.files[0]);
  else if (t.id === 'shuffle') save('shuffle', t.checked);
  else if (t.name === 'a' && view === 'mock') {
    // Update in place (no re-render) so keyboard focus on the options is kept.
    mock.answers[mock.cur] = picked();
    save('session', mock);
    app.querySelector(`.palette [data-i="${mock.cur}"]`).classList.toggle('done', mock.answers[mock.cur].length > 0);
    document.getElementById('answered').textContent = `Đã làm ${mock.answers.filter(a => a.length).length}/${mock.qs.length}`;
  }
});

app.addEventListener('input', e => {
  if (e.target.id === 'search') {
    query = e.target.value;
    document.getElementById('blist').innerHTML = browseList();
  }
});

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (view !== 'practice' && view !== 'mock') return;
  if (e.target.matches('input[type=number], input[type=search], input[type=text]')) return;
  const n = '123456789'.indexOf(e.key);
  if (n >= 0) {
    const input = app.querySelectorAll('input[name=a]')[n];
    if (input && !input.disabled) input.click();
  } else if (e.key === 'Enter' && view === 'practice' && !e.target.closest('button') && practice.i < practice.qs.length) {
    e.preventDefault();
    actions[practice.picked ? 'p-next' : 'p-check']();
  } else if (view === 'mock' && !e.target.matches('input') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    actions['m-go']({ i: mock.cur + (e.key === 'ArrowRight' ? 1 : -1) });
  }
});

setInterval(() => {
  if (view !== 'mock' || !mock) return;
  const left = remaining(), t = document.getElementById('timer');
  if (t) {
    t.textContent = fmt(left);
    t.classList.toggle('low', left <= 300);
  }
  if (left <= 0) submitMock(true);
}, 1000);

render();
