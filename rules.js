// 점수·막힘 규칙 — Unity ScoreRules / ConsoleRules 를 그대로 옮긴 것 (규격 3장: 숫자와 이름은 console-data.json 에서만 온다).
// console-data.json 은 Unity 메뉴 Semiconductor/Units/Export web console data 가 만든다. 숫자를 바꾸려면 Unity ScoreRules 를 고치고 다시 내보낸다.

let data = null;

export async function loadData() {
  const response = await fetch("console-data.json", { cache: "no-cache" });
  if (!response.ok) throw new Error("console-data.json 을 읽지 못했습니다");
  data = await response.json();
  return data;
}

export const units = () => data.units;
export const unit = (code) => data.units.find((u) => u.code === code) || null;
export const rules = () => data.rules;
export const displayName = (code) => { const u = unit(code); return u ? `${u.code} ${u.title}` : code || ""; };

// ---------------- 카드 상태 (ConsoleRules) ----------------
export const State = { NotStarted: "notStarted", InProgress: "inProgress", Done: "done", Stuck: "stuck", Offline: "offline" };
export const stateLabel = (s) => ({ inProgress: "진행 중", done: "완료", stuck: "막힘", offline: "오프라인", notStarted: "시작 전" })[s];

export function isStuck(s) {
  const r = data.rules;
  return s.online && s.started && !s.unitComplete && (s.stepSeconds >= r.stuckSeconds || s.stepRejections >= r.stuckRejections);
}

export function stateOf(s) {
  if (!s.online) return State.Offline;
  if (!s.started) return State.NotStarted;
  if (s.unitComplete) return State.Done;
  return isStuck(s) ? State.Stuck : State.InProgress;
}

export function duration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  if (s < 60) return `${s}초`;
  if (s < 3600) return s % 60 === 0 ? `${Math.floor(s / 60)}분` : `${Math.floor(s / 60)}분 ${s % 60}초`;
  return `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`;
}

export function ago(iso, now) {
  if (!iso) return "기록 없음";
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export const modeLabel = (m) => ({ lesson: "수업", review: "복습", evaluation: "평가" })[m] || "";
export const u6ErrorLabel = (key) => (data.rules.u6Errors.find((c) => c.code === (key || "")) || data.rules.u6Errors[0]).label;
export function nextU6Error(key) {
  const list = data.rules.u6Errors;
  const i = list.findIndex((c) => c.code === (key || ""));
  return list[(i + 1) % list.length].code;
}

// ---------------- 평가 점수 (ScoreRules) ----------------
const find = (list, code) => (list.find((p) => p.code === code) || {}).points || 0;
export const pointsOf = (code) => find(data.rules.points, code) || find(data.rules.advancedPoints, code);
export const isAdvanced = (code) => data.rules.advancedPoints.some((p) => p.code === code);
export const scored = (code) => pointsOf(code) > 0;
export const maxTotal = () => data.rules.points.reduce((a, p) => a + p.points, 0);

export function deductionLabel(code) {
  const known = data.rules.labels.find((l) => l.code === code);
  if (known) return known.label;
  if (code && code.startsWith("S2.")) {
    const tail = code.substring(code.lastIndexOf(".") + 1);
    const t = data.rules.s2Tails.find((l) => l.code === tail);
    if (t) return t.label;
  }
  return code || "감점";
}

export const endReasonLabel = (reason) => reason || "중도 종료";
export const reasonText = (d) => (d.count > 1 ? `${d.reason} ${d.count}회` : d.reason);

/** Unity ScoreRules.ScoreRun 과 같은 계산. e = evaluations 행(서버 칸 이름). */
export function scoreRun(e) {
  if (!e || !scored(e.unit_code)) return null;
  const r = data.rules;
  const max = pointsOf(e.unit_code);
  const run = {
    unitCode: e.unit_code, max, advanced: isAdvanced(e.unit_code), abandoned: e.abandoned, endReason: e.end_reason || "",
    stepCount: e.step_count, stepsDone: e.abandoned ? e.steps_done : e.step_count, seconds: e.seconds, deductions: [],
  };
  const add = (reason, count, points) => run.deductions.push({ unitCode: e.unit_code, reason, count, points });
  if (e.rejections > 0) add("거절된 조작", e.rejections, e.rejections * r.rejectionPenalty);
  const groups = new Map();
  for (const d of e.deductions || []) groups.set(d, (groups.get(d) || 0) + 1);
  for (const [code, count] of groups) {
    const safety = r.safetyCodes.includes(code);
    add((safety ? "안전 위반 · " : "") + deductionLabel(code), count, count * (safety ? r.safetyPenalty : r.mistakePenalty));
  }
  if (e.abandoned && e.step_count > 0) {
    const missing = Math.max(0, e.step_count - e.steps_done);
    const p = roundAway((max * missing) / e.step_count);
    if (missing > 0) add(`${r.missingLabel} ${missing}/${e.step_count}단계 · ${endReasonLabel(e.end_reason)}`, 1, p);
  }
  const standard = find(r.standardMinutes, e.unit_code);
  if (standard > 0 && e.seconds > standard * 60) {
    const over = Math.ceil((e.seconds - standard * 60) / 60);
    add(`기준 시간 ${standard}분 초과 ${over}분`, 1, over * r.timePenaltyPerMinute);
  }
  run.deducted = run.deductions.reduce((a, d) => a + d.points, 0);
  run.score = Math.max(0, max - run.deducted);
  run.missingPoints = run.deductions.filter((d) => d.reason.startsWith(r.missingLabel)).reduce((a, d) => a + d.points, 0);
  return run;
}

// C# Math.Round(x, MidpointRounding.AwayFromZero) for x ≥ 0
const roundAway = (x) => Math.floor(x + 0.5 + 1e-9);

/** 학생마다 단원별 마지막 평가로 점수표 (ScoreRules.Score). students: [{userId, studentId, name}] */
export function scoreTable(students, evaluations) {
  const latest = new Map();
  const sorted = evaluations.filter((e) => scored(e.unit_code)).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id));
  for (const e of sorted) latest.set(`${e.user_id}|${e.unit_code}`, e);
  const all = [...data.rules.points, ...data.rules.advancedPoints];
  return students.map((s) => {
    const row = { userId: s.userId, studentId: s.studentId, name: s.name, units: {}, advanced: {}, incomplete: [], deductions: [], runs: {} };
    for (const { code } of all) {
      const e = latest.get(`${s.userId}|${code}`);
      if (!e) continue;
      const run = scoreRun(e);
      row.runs[code] = run;
      row.deductions.push(...run.deductions);
      if (run.abandoned) row.incomplete.push(code);
      if (run.advanced) row.advanced[code] = run.score; else row.units[code] = run.score;
    }
    row.evaluated = Object.keys(row.units).length > 0;
    row.total = Object.values(row.units).reduce((a, v) => a + v, 0);
    row.deducted = row.deductions.filter((d) => !isAdvanced(d.unitCode)).reduce((a, d) => a + d.points, 0);
    row.missingPoints = Object.values(row.runs).filter((r) => !r.advanced).reduce((a, r) => a + r.missingPoints, 0);
    return row;
  });
}
