// 점수 규칙 이식 검사 (Unity ScoreRules와 같은 값인지). 실행: node web/console/tests/rules.test.mjs
import { readFileSync } from "node:fs";
const dir = process.argv[2] || new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1").replace(/\/$/, "");
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(readFileSync(dir + "/console-data.json", "utf8")) });
const R = await import("file:///" + dir.replace(/\\/g, "/") + "/rules.js");
await R.loadData();
let fail = 0; const eq = (a, b, what) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fail++; console.log((ok ? "ok   " : "FAIL ") + what + (ok ? "" : ` got ${JSON.stringify(a)} want ${JSON.stringify(b)}`)); };
const E = (o) => ({ id: 1, user_id: "a", unit_code: "U1", seconds: 60, rejections: 0, deductions: [], abandoned: false, end_reason: "", steps_done: 0, step_count: 6, at: "2026-12-15T00:00:00Z", ...o });
eq(R.scoreRun(E({ rejections: 2 })).score, 11, "U1 거절 2회 → 15-4");
const u4 = R.scoreRun(E({ unit_code: "U4", step_count: 10, steps_done: 3, abandoned: true, end_reason: "로그아웃", deductions: ["U4.stamp.offPad", "U4.stamp.offPad"] }));
eq([u4.score, u4.missingPoints, u4.deductions.map(d => d.reason)], [2, 14, ["시험 스탬핑 · 패드를 벗어남", "단계 누락 7/10단계 · 로그아웃"]], "U4 중도 포기 + 감점 코드 2회");
eq(R.scoreRun(E({ abandoned: true, steps_done: 5 })).missingPoints, 3, "U1 누락 1/6 = 2.5 → 3 (away from zero)");
eq(R.scoreRun(E({ unit_code: "U3", step_count: 8, abandoned: true, steps_done: 5 })).missingPoints, 4, "U3 누락 3/8 = 3.75 → 4");
eq(R.deductionLabel("S2.e299.retry"), "고치지 않고 같은 조작 반복", "S2 tail label");
eq(R.scoreRun(E({ unit_code: "S1", step_count: 7, rejections: 1 })).score, 98, "S1 심화 100점 만점");
eq(R.scoreRun(E({ rejections: 20 })).score, 0, "점수는 0 아래로 안 감");
const table = R.scoreTable([{ userId: "a", studentId: "s1", name: "가" }], [
  E({ id: 1, rejections: 5, at: "2026-12-15T01:00:00Z" }), E({ id: 2, rejections: 1, at: "2026-12-15T02:00:00Z" }), E({ id: 3, unit_code: "S2", step_count: 3, at: "2026-12-15T03:00:00Z" })]);
eq([table[0].units, table[0].advanced, table[0].total, table[0].deducted], [{ U1: 13 }, { S2: 100 }, 13, 2], "마지막 평가만, 심화는 총점 밖");
eq(R.maxTotal(), 100, "총점 100");
const s = { online: true, started: true, unitComplete: false, stepSeconds: 181, stepRejections: 0 };
eq([R.stateOf(s), R.stateOf({ ...s, stepSeconds: 10, stepRejections: 3 }), R.stateOf({ ...s, stepSeconds: 10 }), R.stateOf({ ...s, online: false }), R.stateOf({ ...s, started: false })],
  ["stuck", "stuck", "inProgress", "offline", "notStarted"], "막힘 3분·거절 3회, 오프라인, 시작 전");
eq(R.duration(200), "3분 20초", "duration");
console.log(fail ? `FAIL ${fail}` : "PASS rules");
