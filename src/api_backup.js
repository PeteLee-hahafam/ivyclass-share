// 기록 백업 (11/11 원장님 '학생 기록 백업은 주 1회 내려받게'): 데이터베이스의 기록을 표마다 나눠서 내려받아요.
// - 누가: 학원 PC 제작 엔진이 일주일에 한 번 스스로(1.11.6 엔진부터, engine/ivy_engine/backup.py), 원장님이 설정 → 기록 백업에서 직접
// - 무엇을: 학생 기록과 그것을 읽는 데 필요한 것 (반, 학생, 과제, 시청, 확인 문제와 숙제와 시험 답안, 문법, 듣기, 단어, 보고서 한마디, 딴 짓 경고, 알린 문항, 강의와 문제).
//   비밀번호, 로그인, 연결 코드, 복구 코드, 알림 주소 같은 비밀은 넣지 않아요. 영상과 음원과 그림 파일(R2)도 들어가지 않아요
// - 어떻게: 무료 요금제는 요청 한 번에 CPU 10ms 라서 한 번에 다 못 줘요. 표마다 rowid 차례로 몇 줄씩 줘요 (큰 칸이 있는 표는 적게)
// - 새 표를 만들면 아래 BACKUP_TABLES 에 꼭 더해 주세요. 빠진 표는 목록 응답의 unknown 으로 알려 줘요
import { HttpError, json, readJson, int, now, str, safeParse } from './util.js';

const T = (name, limit, skip = []) => ({ name, limit, skip });
export const BACKUP_TABLES = [
  T('classes', 500),
  T('users', 500, ['pw_hash', 'pw_salt']),
  T('assignments', 500),
  T('assignment_students', 1000),
  T('progress', 300),
  T('quiz_attempts', 200),
  T('hw_attempts', 200),
  T('mock_attempts', 60),
  T('exams', 8),
  T('exam_classes', 500),
  T('exam_attempts', 200),
  T('gr_asg', 12),
  T('gr_ans', 120),
  T('gr_key', 300),
  T('gr_cur', 500),
  T('gr_txt', 200),
  T('gr_book', 100),
  T('gr_sets', 40),
  T('listen_classes', 500),
  T('listen_plans', 200),
  T('listen_attempts', 200),
  T('listen_dict', 60),
  T('listen_dict_days', 200),
  T('listen_recs', 200),
  T('voca_docs', 2),
  T('voca_test_submissions', 600),
  T('voca_quiz_finishes', 600),
  T('voca_quiz_answers', 600),
  T('voca_study_clocks', 600),
  T('report_notes', 300),
  T('focus_events', 600),
  T('hw_alerts', 1000),
  T('q_flags', 400),
  T('lec_reviews', 400),
  T('chunk_read', 300),
  T('chunk_days', 600),
  T('chunk_receipts', 600),
  T('lt_sessions', 30, ['token_hash', 'ip_hash']),
  T('lt_assign', 300),
  T('student_plans', 300),
  T('student_plan_log', 300),
  T('pg_books', 300),
  T('pg_class_books', 500),
  T('pg_logs', 500),
  T('school_exams', 500),
  T('ivy_vocab_rows', 1000),
  T('lectures', 4, ['engine_claimed_at', 'progress', 'progress_msg']),
  T('bank_items', 80),
  T('print_sets', 100),
  T('materials', 20),
  T('listen_tests', 6),
  T('mock_items', 10),
  T('q_items', 50),
  T('settings', 200),
  T('share_keys', 500),
  T('share_asks', 500),
];
// 일부러 뺀 표: 로그인(sessions, login_attempts), 알림 주소(push_subs), 엔진 작업 줄(tasks), 표 만든 기록(d1_migrations), 이름 목소리 파일 목록(name_clips)
const SKIP_TABLES = ['sessions', 'login_attempts', 'push_subs', 'tasks', 'd1_migrations', 'name_clips'];
// 설정 가운데 비밀 (연결 코드, 복구 코드, 서명 열쇠, 알림 열쇠)
const SECRET_KEY = /(hash|salt|secret|vapid|token)/i;
export const BACKUP_EVERY = 7 * 86400;

async function lastBackup(env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_last'").first();
  const v = r && safeParse(r.value, null);
  return v && v.at ? v : null;
}

// 엔진 인사(hello)에 실어 보내요: 마지막 백업이 일주일 넘었으면 want (1.11.6 엔진부터 받아요)
export async function backupHello(env) {
  const last = await lastBackup(env);
  return { want: !last || now() - last.at > BACKUP_EVERY, last_at: last ? last.at : 0 };
}

// 오늘 화면 챙길 일에 쓸 마지막 백업 때 (없으면 0)
export async function backupAt(env) {
  const last = await lastBackup(env);
  return last ? last.at : 0;
}

// by: 'engine'(학원 PC) | 'web'(원장님이 직접). 엔진과 원장님 화면이 같은 주소를 써요
export async function handleBackup(request, env, sub, by, who = '') {
  const m = request.method;
  const url = new URL(request.url);
  if (sub === '' && m === 'GET') {
    const name = String(url.searchParams.get('table') || '');
    if (!name) {
      let names = [];
      try {
        const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
        names = results.map((r) => r.name).filter((n) => !/^(sqlite_|_cf_)/.test(n));
      } catch {
        /* 표 목록을 못 읽어도 백업은 해요 */
      }
      const known = new Set([...BACKUP_TABLES.map((t) => t.name), ...SKIP_TABLES]);
      return json({
        tables: BACKUP_TABLES.map((t) => ({ name: t.name, limit: t.limit })),
        last: await lastBackup(env),
        // 백업 목록에 아직 안 넣은 표 (새 표를 만들고 여기에 더하는 것을 잊었을 때)
        unknown: names.filter((n) => !known.has(n)),
      });
    }
    const t = BACKUP_TABLES.find((x) => x.name === name);
    if (!t) throw new HttpError(400, '백업하지 않는 표예요.');
    const after = Math.max(0, int(url.searchParams.get('after'), 0));
    let results;
    try {
      ({ results } = await env.DB.prepare(`SELECT rowid AS _rid, * FROM ${t.name} WHERE rowid > ? ORDER BY rowid LIMIT ?`).bind(after, t.limit).all());
    } catch (e) {
      // 아직 없는 표 (표를 만드는 중이거나 이름이 바뀜)는 빈 것으로
      if (/no such table/i.test(String(e && e.message))) return json({ table: t.name, rows: [], next: null });
      throw e;
    }
    const last = results.length ? results[results.length - 1]._rid : null;
    const rows = [];
    for (const r of results) {
      if (t.name === 'settings' && SECRET_KEY.test(String(r.key || ''))) continue;
      delete r._rid;
      for (const k of t.skip) delete r[k];
      rows.push(r);
    }
    return json({ table: t.name, rows, next: results.length >= t.limit ? last : null });
  }
  if (sub === '/done' && m === 'POST') {
    const b = await readJson(request);
    // dir: 엔진이 저장한 폴더 (원장님 화면에 어디에 있는지 보여 줘요)
    const rec = { at: now(), by, who: str(who || b.host, 80), rows: Math.max(0, int(b.rows, 0)), bytes: Math.max(0, int(b.bytes, 0)), ...(by === 'engine' && b.dir ? { dir: str(b.dir, 240) } : {}) };
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('backup_last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(rec)).run();
    return json({ ok: true, last: rec });
  }
  return null;
}
