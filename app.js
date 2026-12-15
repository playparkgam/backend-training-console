// 강사 웹 콘솔 (D-040). 화면 구성은 Unity 강사 콘솔(화면규칙 6장, D-031)을 따른다.
import * as R from "./rules.js";
import * as D from "./data.js";
import { REFRESH_SECONDS } from "./config.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ui = { me: null, classCode: "", snap: null, tab: "status", busy: false, timer: null, detailId: null, scoreSel: null };

// ---------------- 시작 ----------------
start();

async function start() {
  try { await R.loadData(); } catch (e) { showLogin("콘솔 데이터 파일을 읽지 못했습니다. 페이지를 웹 서버로 열었는지 확인하세요."); return; }
  wire();
  D.db.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && ui.me) showLogin("로그인이 끝났습니다. 다시 로그인하세요."); }); // e.g. the session ran out in another tab
  try {
    const me = await D.me();
    if (me?.instructor) enter(me); else if (me) { await D.signOut(); showLogin("강사 계정이 아닙니다. 학생은 실습 프로그램에서 로그인하세요."); } else showLogin();
  } catch (e) { showLogin(D.korean(e)); }
}

function showLogin(message = "", error = true) {
  clearInterval(ui.timer); ui.me = null; ui.snap = null;
  $("console").hidden = true; $("login").hidden = false;
  say($("login-message"), message, error && !!message);
  $("login-email").focus();
}

function enter(me) {
  ui.me = me;
  $("login").hidden = true; $("console").hidden = false;
  $("me").textContent = me.name;
  const select = $("class-select");
  select.innerHTML = me.classes.map((c) => `<option value="${esc(c.code)}">${esc(c.title || c.code)} (${esc(c.code)})</option>`).join("");
  if (!me.classes.length) {
    ui.classCode = "";
    say($("message"), "맡은 반이 없습니다. 관리자에게 반 배정을 요청하세요.", true);
    render();
    return;
  }
  ui.classCode = localStorage.getItem("console.class") || me.classes[0].code;
  if (!me.classes.some((c) => c.code === ui.classCode)) ui.classCode = me.classes[0].code;
  select.value = ui.classCode;
  showTab("status");
  refresh();
  clearInterval(ui.timer);
  ui.timer = setInterval(() => { if (!ui.busy && !document.hidden) refresh(); }, REFRESH_SECONDS * 1000);
}

function wire() {
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    say($("login-message"), "로그인 중…", false);
    try {
      const me = await D.signIn($("login-email").value, $("login-password").value);
      $("login-password").value = "";
      if (!me?.instructor) { await D.signOut(); showLogin("강사 계정이 아닙니다. 학생은 실습 프로그램에서 로그인하세요."); return; }
      enter(me);
    } catch (e) { say($("login-message"), D.korean(e), true); }
  });
  $("logout").addEventListener("click", async () => { await D.signOut(); showLogin("로그아웃했습니다.", false); });
  $("class-select").addEventListener("change", (e) => { ui.classCode = e.target.value; localStorage.setItem("console.class", ui.classCode); ui.snap = null; ui.scoreSel = null; refresh(); });
  $("attention").addEventListener("click", () => act(() => D.setAttention(ui.classCode, !ui.snap.attention), ui.snap?.attention ? "주목을 풀었습니다." : "주목: 학생 화면을 잠갔습니다."));
  $("u6-error").addEventListener("click", () => {
    const next = R.nextU6Error(ui.snap.u6Error);
    act(() => D.setU6Error(ui.classCode, next, ui.snap), `U6 오류: ${R.u6ErrorLabel(next)}`);
  });
  $("reset-all").addEventListener("click", resetAll);
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => exportCsv(b.dataset.export)));
}

// ---------------- 읽기·쓰기 ----------------
async function refresh() {
  if (!ui.classCode) return;
  const code = ui.classCode;
  try {
    const snap = await D.loadClass(code);
    if (code !== ui.classCode) return;
    ui.snap = snap;
    $("updated").textContent = `${new Date().toLocaleTimeString("ko-KR")} 기준 · ${REFRESH_SECONDS}초마다 새로 고침`;
    render();
  } catch (e) { say($("message"), D.korean(e), true); }
}

/** 바꾸기 한 번: 서버에 쓰고 바로 다시 읽는다. */
async function act(write, done) {
  if (ui.busy || !ui.snap) return;
  ui.busy = true; setDisabled(true);
  try { await write(); say($("message"), done, false); }
  catch (e) { say($("message"), D.korean(e), true); }
  finally { ui.busy = false; setDisabled(false); await refresh(); }
}

function setDisabled(on) { document.querySelectorAll("#console button, #detail button").forEach((b) => { if (!b.classList.contains("tab")) b.disabled = on; }); }
/** Replaces the HTML only when it changed, so the 5-second refresh does not swallow a click in progress. Returns true when replaced. */
function setHtml(el, html) {
  if (el.dataset.html === html) return false;
  el.dataset.html = html;
  el.innerHTML = html;
  return true;
}

function say(el, text, error) { el.textContent = text || ""; el.classList.toggle("error", !!error); }

// ---------------- 그리기 ----------------
function render() {
  const s = ui.snap;
  if (!s) { setHtml($("unit-list"), ""); setHtml($("cards"), ""); return; }
  const online = s.students.filter((x) => x.online).length;
  $("online").textContent = `접속 ${online}/${s.students.length}`;
  $("attention").textContent = s.attention ? "주목 해제" : "주목";
  $("attention-badge").hidden = !s.attention;
  $("u6-error").textContent = `${R.u6ErrorLabel(s.u6Error)} · 바꾸기`;
  renderUnits(s);
  renderCards(s);
  if (ui.tab === "scores") renderScores(s);
  if ($("detail").open) renderDetail();
}

function renderUnits(s) {
  const list = $("unit-list");
  const changed = setHtml(list, R.units().map((u) => {
    const built = u.steps.length > 0;
    const here = s.students.filter((x) => x.unitCode === u.code).length;
    const video = !built ? "준비 중" : u.videoAt ? `영상 ${u.videoAt}부터` : "기준 영상 밖 (별도 클립)";
    const lesson = s.lesson.has(u.code), evaluation = s.evaluation.has(u.code);
    return `<div class="unit-row">
      <div><div class="name">${esc(u.code)} ${esc(u.title)}</div><div class="meta">${esc(video)}${here ? ` · ${here}명` : ""}</div></div>
      <button class="${lesson ? "on" : ""}" data-lesson="${esc(u.code)}" ${built ? "" : "disabled"}>수업 ${lesson ? "열림" : "닫힘"}</button>
      <button class="${evaluation ? "on" : ""}" data-eval="${esc(u.code)}" ${built ? "" : "disabled"}>평가 ${evaluation ? "열림" : "닫힘"}</button>
    </div>`;
  }).join(""));
  if (!changed) return;
  list.querySelectorAll("[data-lesson]").forEach((b) => b.addEventListener("click", () => {
    const code = b.dataset.lesson, open = !ui.snap.lesson.has(code);
    act(() => D.setLesson(ui.classCode, code, open, ui.snap), `${R.displayName(code)} 수업을 ${open ? "열었습니다" : "닫았습니다"}.`);
  }));
  list.querySelectorAll("[data-eval]").forEach((b) => b.addEventListener("click", () => {
    const code = b.dataset.eval, open = !ui.snap.evaluation.has(code);
    act(() => D.setEvaluation(ui.classCode, code, open, ui.snap), `${R.displayName(code)} 평가를 ${open ? "열었습니다" : "닫았습니다"}.`);
  }));
}

function renderCards(s) {
  const title = ui.me.classes.find((c) => c.code === s.code);
  $("status-title").textContent = `학생 현황 · ${title?.title || s.code}`;
  const count = (st) => s.students.filter((x) => R.stateOf(x) === st).length;
  $("legend").innerHTML = ["inProgress", "done", "stuck", "offline", "notStarted"]
    .map((st) => `<span><i class="dot ${st}"></i>${R.stateLabel(st)} ${count(st)}</span>`).join("");
  $("empty").hidden = s.students.length > 0;
  const changed = setHtml($("cards"), s.students.map((x) => {
    const st = R.stateOf(x);
    return `<button class="student ${st}" data-student="${esc(x.userId)}">
      <span class="top"><span class="who">${esc(x.name || x.studentId)}</span><span class="pill">${R.stateLabel(st)}</span></span>
      <span class="line2">${esc(cardLine2(x))}</span>
      <span class="line3">${esc(cardLine3(x, st, s.now))}</span>
    </button>`;
  }).join(""));
  if (changed) $("cards").querySelectorAll("[data-student]").forEach((b) => b.addEventListener("click", () => openDetail(b.dataset.student)));
}

function cardLine2(x) {
  if (!x.started) return "아직 시작하지 않음";
  const name = R.displayName(x.unitCode);
  return x.unitComplete ? `${name} 완료 ✓` : `${name} · ${Math.min(x.step + 1, x.stepCount)}/${x.stepCount}단계`;
}

function cardLine3(x, st, now) {
  const r = R.rules();
  if (st === "offline") return `${x.studentId} · 마지막 활동 ${R.ago(x.lastSeen, now)}`;
  if (st === "notStarted") return `${x.studentId} · 접속 중 · 단원 시작 전`;
  if (st === "stuck") return x.stepRejections >= r.stuckRejections ? `같은 단계 거절 ${x.stepRejections}회` : `같은 단계 ${R.duration(x.stepSeconds)}`;
  if (st === "done") return `대기 · 소요 ${R.duration(x.unitSeconds)}`;
  const parts = [`${x.studentId}`, R.modeLabel(x.mode), R.duration(x.stepSeconds)];
  if (x.stepRejections) parts.push(`거절 ${x.stepRejections}`);
  return parts.filter(Boolean).join(" · ");
}

// ---------------- 학생 상세 ----------------
function openDetail(userId) {
  ui.detailId = userId;
  renderDetail();
  if (!$("detail").open) $("detail").showModal();
}

function renderDetail() {
  const s = ui.snap, x = s?.students.find((y) => y.userId === ui.detailId);
  const dialog = $("detail");
  if (!x) { dialog.close(); return; }
  const keepChoice = dialog.querySelector("#open-choice")?.value; // the 5-second redraw must not undo the instructor's pick
  const st = R.stateOf(x), u = R.unit(x.unitCode);
  const rows = s.steps.filter((r) => r.user_id === x.userId);
  const stepRows = u ? u.steps.map((title, i) => {
    const done = [...rows].reverse().find((r) => r.unit_code === x.unitCode && r.step_index === i && r.status === "done");
    const current = !x.unitComplete && i === x.step;
    return `<tr class="${current ? "current" : ""}"><td>${i + 1}</td><td>${esc(title)}</td>
      <td>${done ? R.duration(done.seconds) : current ? R.duration(x.stepSeconds) : "–"}</td>
      <td>${done ? done.rejections || 0 : current ? x.stepRejections : "–"}</td><td>${done ? "완료" : current ? "지금" : ""}</td></tr>`;
  }).join("") : "";
  const rejections = [];
  for (const reason of x.recentRejections) rejections.push(`${R.displayName(x.unitCode)} ${x.step + 1}단계 · ${reason} (지금 단계)`);
  for (const r of [...rows].reverse()) for (const reason of r.rejection_reasons || []) rejections.push(`${R.displayName(r.unit_code)} ${r.step_index + 1}단계 · ${reason}`);
  const opened = s.openedFor.filter((o) => o.user_id === x.userId).map((o) => o.unit_code);
  const choices = R.units().filter((v) => v.steps.length && !s.lesson.has(v.code) && !opened.includes(v.code));
  if (!setHtml(dialog, `
    <h3>${esc(x.name)} <span class="muted small">학번 ${esc(x.studentId)}</span></h3>
    <p class="muted small">${R.stateLabel(st)} · ${esc(x.started ? R.displayName(x.unitCode) : "단원 시작 전")} · ${esc(R.modeLabel(x.mode) || "모드 없음")} · 마지막 활동 ${esc(R.ago(x.lastSeen, s.now))}</p>
    ${u ? `<table><thead><tr><th>#</th><th>단계</th><th>소요</th><th>거절</th><th></th></tr></thead><tbody>${stepRows}</tbody></table>` : ""}
    <b class="small">거절 기록 (최근 6개)</b>
    ${rejections.length ? `<ul>${rejections.slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : `<p class="muted small">거절된 조작이 없습니다.</p>`}
    <b class="small">이 학생만 연 단원</b>
    <p class="small">${opened.length ? opened.map((c) => `${esc(R.displayName(c))} <button class="small-btn" data-close-for="${esc(c)}">닫기</button>`).join(" ") : '<span class="muted">없음</span>'}</p>
    <div class="actions">
      <select id="open-choice" ${choices.length ? "" : "disabled"}>${choices.map((v) => `<option value="${esc(v.code)}">${esc(v.code)} ${esc(v.title)}</option>`).join("") || "<option>열 단원 없음</option>"}</select>
      <button id="open-for" class="primary" ${choices.length ? "" : "disabled"}>이 학생만 열기</button>
      <button id="reset-one" class="danger-outline">개별 초기화</button>
      <span class="grow"></span>
      <button id="detail-close">닫기</button>
    </div>`)) return; // unchanged: keep the open dialog (and the instructor's pick) as it is
  if (keepChoice && choices.some((v) => v.code === keepChoice)) $("open-choice").value = keepChoice;
  $("detail-close").addEventListener("click", () => dialog.close());
  $("open-for").addEventListener("click", () => {
    const code = $("open-choice").value;
    act(() => D.openForStudent(x.userId, code), `${x.name}에게만 ${R.displayName(code)} 수업을 열었습니다.`);
  });
  dialog.querySelectorAll("[data-close-for]").forEach((b) => b.addEventListener("click", () => {
    const code = b.dataset.closeFor;
    act(() => D.closeForStudent(x.userId, code), `${x.name}의 ${R.displayName(code)}을(를) 닫았습니다.`);
  }));
  $("reset-one").addEventListener("click", async () => {
    const unitName = x.started ? R.displayName(x.unitCode) : "지금 단원";
    if (!await confirmBox(`${x.name} 학생의 ${unitName} 진행을 초기화할까요? 기록은 지우지 않고 따로 보관합니다.`, "개별 초기화")) return;
    act(() => D.reset(ui.classCode, x.userId), `${x.name} 학생을 초기화했습니다.`);
  });
}

async function resetAll() {
  if (!ui.snap) return;
  const name = $("class-select").selectedOptions[0]?.textContent || ui.classCode;
  if (!await confirmBox(`${name} 전체를 초기화할까요? 학생마다 지금 단원을 처음부터 하고, 주목도 꺼집니다.`, "계속")) return;
  if (!await confirmBox("정말 전체 초기화합니다. 기록은 지우지 않고 따로 보관합니다.", "전체 초기화")) return;
  act(() => D.reset(ui.classCode, null), "전체 초기화했습니다.");
}

function confirmBox(text, ok) {
  const dialog = $("confirm");
  $("confirm-text").textContent = text;
  $("confirm-ok").textContent = ok;
  return new Promise((resolve) => {
    const finish = (value) => { dialog.close(); $("confirm-ok").onclick = $("confirm-cancel").onclick = null; resolve(value); };
    $("confirm-ok").onclick = () => finish(true);
    $("confirm-cancel").onclick = () => finish(false);
    dialog.oncancel = () => finish(false);
    dialog.showModal();
  });
}

// ---------------- 탭 ----------------
function showTab(tab) {
  ui.tab = tab;
  for (const name of ["status", "scores", "export"]) $(`tab-${name}`).hidden = name !== tab;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  if (tab === "scores" && ui.snap) renderScores(ui.snap);
}

function scoreRows(s) { return R.scoreTable(s.students, s.evaluations); }

function renderScores(s) {
  const rows = scoreRows(s), r = R.rules();
  const head = `<thead><tr><th>학번</th><th>이름</th>${r.points.map((p) => `<th>${p.code}<br><span class="muted small">${p.points}</span></th>`).join("")}
    <th>총점<br><span class="muted small">${R.maxTotal()}</span></th><th>감점</th><th>누락</th>${r.advancedPoints.map((p) => `<th>심화 ${p.code}<br><span class="muted small">${p.points}</span></th>`).join("")}</tr></thead>`;
  const cell = (row, code, map) => code in map ? `${map[code]}${row.incomplete.includes(code) ? "*" : ""}` : "–";
  const body = rows.map((row) => `<tr data-row="${esc(row.userId)}" class="${row.userId === ui.scoreSel ? "sel" : ""}">
    <td>${esc(row.studentId)}</td><td>${esc(row.name)}</td>${r.points.map((p) => `<td>${cell(row, p.code, row.units)}</td>`).join("")}
    <td><b>${row.evaluated ? row.total : "–"}</b></td><td class="${row.deducted ? "minus" : ""}">${row.deducted ? -row.deducted : 0}</td>
    <td class="${row.missingPoints ? "minus" : ""}">${row.missingPoints ? -row.missingPoints : 0}</td>${r.advancedPoints.map((p) => `<td>${cell(row, p.code, row.advanced)}</td>`).join("")}</tr>`).join("");
  $("score-table").innerHTML = head + `<tbody>${body}</tbody>`;
  $("score-table").querySelectorAll("[data-row]").forEach((tr) => tr.addEventListener("click", () => { ui.scoreSel = tr.dataset.row; renderScores(ui.snap); }));
  const sel = rows.find((row) => row.userId === ui.scoreSel);
  $("score-detail").innerHTML = !sel ? `<p class="muted">학생 행을 누르면 감점 사유가 보입니다.</p>`
    : `<b>${esc(sel.name)}</b> 감점 사유${sel.deductions.length ? `<ul>${sel.deductions.map((d) => `<li>${esc(d.unitCode)} · ${esc(R.reasonText(d))} <span class="minus">−${d.points}</span></li>`).join("")}</ul>` : `<p class="muted">감점 없음</p>`}`;
}

// ---------------- CSV (Unity ConsoleCsv 와 같은 칸) ----------------
function exportCsv(kind) {
  const s = ui.snap;
  if (!s) return;
  const cellOf = (v) => { const t = String(v ?? ""); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines = [];
  const line = (...cells) => lines.push(cells.map(cellOf).join(","));
  const local = (iso) => iso ? new Date(iso).toLocaleString("sv-SE").replace("T", " ") : "";
  const r = R.rules();
  if (kind === "status") {
    line("반", "학번", "이름", "상태", "접속", "단원", "단계", "완료 단계", "전체 단계", "이 단계 시간(초)", "이 단계 거절", "단원 소요(초)", "모드", "마지막 활동");
    for (const x of s.students) {
      const u = R.unit(x.unitCode);
      const step = u && !x.unitComplete && x.step < u.steps.length ? `${x.step + 1} ${u.steps[x.step]}` : "";
      line(s.code, x.studentId, x.name, R.stateLabel(R.stateOf(x)), x.online ? "접속" : "오프라인", x.started ? R.displayName(x.unitCode) : "",
        step, x.doneSteps, x.stepCount, Math.floor(x.stepSeconds), x.stepRejections, Math.floor(x.unitSeconds), x.started ? R.modeLabel(x.mode) : "", local(x.lastSeen));
    }
  } else if (kind === "scores") {
    line("학번", "이름", ...r.points.map((p) => `${p.code} (${p.points})`), `총점 (${R.maxTotal()})`, "감점 합", "누락 감점", "미완료 단원",
      ...r.advancedPoints.map((p) => `심화 ${p.code} (${p.points})`), "감점 사유");
    for (const row of scoreRows(s)) {
      line(row.studentId, row.name, ...r.points.map((p) => row.units[p.code] ?? ""), row.evaluated ? row.total : "", row.deducted, row.missingPoints,
        [...row.incomplete].sort().join(" "), ...r.advancedPoints.map((p) => row.advanced[p.code] ?? ""),
        row.deductions.map((d) => `${d.unitCode} ${R.reasonText(d)} -${d.points}`).join(" / "));
    }
  } else {
    line("시각", "학번", "이름", "단원", "단계 번호", "단계", "상태", "소요(초)", "거절", "거절 사유", "모드");
    const who = new Map(s.students.map((x) => [x.userId, x]));
    for (const row of s.steps) {
      const u = R.unit(row.unit_code), x = who.get(row.user_id);
      line(local(row.at), x?.studentId || "", x?.name || "", row.unit_code, row.step_index + 1, u?.steps[row.step_index] ?? row.step_key,
        row.status === "done" ? "완료" : "시작", Math.floor(row.seconds || 0), row.rejections || 0, (row.rejection_reasons || []).join(" / "), R.modeLabel(row.mode));
    }
  }
  const names = { status: "현황", scores: "평가점수", steps: "단계기록" };
  const stamp = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").replace(/^(\d{8})(\d{4}).*/, "$1_$2");
  const blob = new Blob(["﻿" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${names[kind]}_${s.code}_${stamp}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say($("message"), `${a.download} 을(를) 내려받았습니다.`, false);
}
