// Supabase 읽기·쓰기 (규격 Docs/클라우드_연결규격.md). 권한은 서버(RLS)가 정한다: 강사는 맡은 반만 보고 바꿀 수 있다.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY, EQUIPMENT } from "./config.js";
import * as R from "./rules.js";

export const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const PAGE = 1000;

/** 오류를 강사에게 보일 한국어 한 줄로. */
export function korean(error) {
  const text = `${error?.message || error || ""}`;
  if (/Invalid login credentials/i.test(text)) return "이메일 또는 비밀번호가 맞지 않습니다.";
  if (/Failed to fetch|NetworkError|network/i.test(text)) return "인터넷에 연결되지 않았습니다. 연결을 확인하세요.";
  if (/rate limit|too many/i.test(text)) return "요청이 많아 잠시 막혔습니다. 1분쯤 뒤에 다시 시도하세요.";
  if (/이 반의/.test(text) || /42501|permission|row-level security/i.test(text)) return "이 반을 바꿀 권한이 없습니다.";
  return "서버에서 처리하지 못했습니다. 잠시 뒤 다시 시도하세요.";
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

/** 여러 쪽에 걸친 읽기 (Supabase는 한 번에 1000행까지). */
async function all(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const page = check(await build().range(from, from + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// ---------------- 계정 ----------------
export async function signIn(email, password) {
  const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return me();
}

export async function signOut() { await db.auth.signOut(); }

/** 로그인한 사람의 profiles 행과 맡은 반. 강사가 아니면 null. */
export async function me() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  const uid = session.user.id;
  const profile = check(await db.from("profiles").select("id,name,role").eq("id", uid).maybeSingle());
  if (!profile || profile.role !== "instructor") return { id: uid, instructor: false, email: session.user.email };
  const links = check(await db.from("class_instructors").select("class_code").eq("instructor_id", uid));
  const codes = links.map((l) => l.class_code).sort();
  const classes = codes.length ? check(await db.from("classes").select("code,title").in("code", codes).order("code")) : [];
  return { id: uid, instructor: true, name: profile.name || session.user.email, email: session.user.email, classes };
}

// ---------------- 반 한 번에 읽기 ----------------
/** 반의 학생·열림·활동·진도·평가를 읽어 카드용으로 만든다 (Unity ClassSnapshot). */
export async function loadClass(code) {
  const students = check(await db.from("profiles").select("id,student_id,name").eq("class_code", code).eq("role", "student").order("student_id"));
  const ids = students.map((s) => s.id);
  const [state, access, own, activity, steps, evaluations] = await Promise.all([
    db.from("class_state").select("attention,options").eq("class_code", code).eq("equipment", EQUIPMENT).maybeSingle().then(check),
    db.from("unit_access").select("unit_code,lesson_open,lesson_open_steps,evaluation_open").eq("class_code", code).eq("equipment", EQUIPMENT).then(check),
    ids.length ? db.from("student_unit_access").select("user_id,unit_code").eq("equipment", EQUIPMENT).in("user_id", ids).then(check) : [],
    ids.length ? db.from("student_activity").select("*").eq("equipment", EQUIPMENT).in("user_id", ids).then(check) : [],
    ids.length ? all(() => db.from("step_records").select("id,user_id,unit_code,step_index,step_key,status,mode,seconds,rejections,rejection_reasons,at")
      .eq("equipment", EQUIPMENT).is("reset_at", null).in("user_id", ids).order("at").order("id")) : [],
    ids.length ? all(() => db.from("evaluations").select("*").eq("equipment", EQUIPMENT).in("user_id", ids).order("at").order("id")) : [],
  ]);
  const now = Date.now();
  const byUser = (rows) => { const m = new Map(ids.map((i) => [i, []])); for (const r of rows) m.get(r.user_id)?.push(r); return m; };
  const stepsBy = byUser(steps), actBy = new Map(activity.map((a) => [a.user_id, a]));
  const cards = students.map((s) => card(s, actBy.get(s.id), stepsBy.get(s.id) || [], now));
  return {
    code, now, students: cards, steps, evaluations,
    attention: !!state?.attention, u6Error: state?.options?.u6Error || "",
    lesson: new Map(access.filter((a) => a.lesson_open).map((a) => [a.unit_code, a.lesson_open_steps])),
    evaluation: new Set(access.filter((a) => a.evaluation_open).map((a) => a.unit_code)),
    openedFor: own,
  };
}

/** 학생 카드 하나 (Unity ConsoleStudent). 활동 신호가 있으면 그것을, 없으면 마지막 진도 행을 본다. */
function card(s, act, rows, now) {
  const r = R.rules();
  const online = !!act && now - Date.parse(act.last_seen) < r.offlineSeconds * 1000;
  const last = rows[rows.length - 1];
  const inUnit = !!act?.unit_code;
  const unitCode = act?.unit_code || last?.unit_code || "";
  const u = R.unit(unitCode);
  const stepCount = u ? u.steps.length : 0;
  const done = new Map();
  for (const row of rows) if (row.unit_code === unitCode && row.status === "done") done.set(row.step_index, row);
  let step = inUnit ? act.step_index ?? 0 : 0;
  if (!inUnit) while (done.has(step) && step < stepCount) step++;
  const unitComplete = inUnit ? !!act.unit_complete : stepCount > 0 && done.size >= stepCount;
  return {
    userId: s.id, studentId: s.student_id, name: s.name, online, lastSeen: act?.last_seen || last?.at || "",
    unitCode, started: !!unitCode, step, stepCount, doneSteps: Math.min(done.size, stepCount), unitComplete,
    // An offline student's clock stops at the last signal (the step is not going on).
    stepSeconds: inUnit && act.step_started_at ? Math.max(0, ((online ? now : Date.parse(act.last_seen)) - Date.parse(act.step_started_at)) / 1000) : 0,
    stepRejections: inUnit ? act.step_rejections || 0 : 0,
    recentRejections: inUnit ? act.recent_rejections || [] : [],
    unitSeconds: [...done.values()].reduce((a, row) => a + (row.seconds || 0), 0),
    mode: act?.mode || last?.mode || "",
  };
}

// ---------------- 강사가 바꾸는 것 ----------------
const stateKey = (code) => ({ class_code: code, equipment: EQUIPMENT });

export async function setLesson(code, unitCode, open, snapshot) {
  check(await db.from("unit_access").upsert({ ...stateKey(code), unit_code: unitCode, lesson_open: open, lesson_open_steps: 0,
    evaluation_open: snapshot.evaluation.has(unitCode) }, { onConflict: "class_code,equipment,unit_code" }));
}

export async function setEvaluation(code, unitCode, open, snapshot) {
  check(await db.from("unit_access").upsert({ ...stateKey(code), unit_code: unitCode, evaluation_open: open,
    lesson_open: snapshot.lesson.has(unitCode), lesson_open_steps: snapshot.lesson.get(unitCode) || 0 }, { onConflict: "class_code,equipment,unit_code" }));
}

export async function setAttention(code, on) {
  check(await db.from("class_state").upsert({ ...stateKey(code), attention: on }, { onConflict: "class_code,equipment" }));
}

export async function setU6Error(code, key, snapshot) {
  check(await db.from("class_state").upsert({ ...stateKey(code), attention: snapshot.attention, options: { u6Error: key } }, { onConflict: "class_code,equipment" }));
}

export async function openForStudent(userId, unitCode) {
  check(await db.from("student_unit_access").upsert({ user_id: userId, equipment: EQUIPMENT, unit_code: unitCode },
    { onConflict: "user_id,equipment,unit_code", ignoreDuplicates: true }));
}

export async function closeForStudent(userId, unitCode) {
  check(await db.from("student_unit_access").delete().eq("user_id", userId).eq("equipment", EQUIPMENT).eq("unit_code", unitCode));
}

/** 초기화 (규격 7장): 기록을 지우지 않고 보관 표시, 학생 앱은 명령을 받아 지금 단원을 처음부터. 돌려준 값 = 보관한 행 수. */
export async function reset(code, userId = null) {
  return check(await db.rpc("instructor_reset", { p_class_code: code, p_equipment: EQUIPMENT, p_target_user_id: userId }));
}
