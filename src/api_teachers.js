// 선생님 계정: 원장님(처음 만든 계정)이 선생님을 더하고, 비밀번호를 다시 정해 주고, 지워요.
// 더한 선생님(users.staff = 1)은 강의, 반, 학생, 과제, 시험, 레벨테스트를 원장님과 같이 쓰고,
// 설정(학원 정보, 판서 스타일, 엔진 연결과 설치 파일, 로고, 복구 코드, 선생님 계정)만 못 바꿔요 (auth.js requireOwner)
import { HttpError, json, readJson, str, int, now, hashPassword, randomDigits } from './util.js';
import { requireOwner } from './auth.js';

const ID_RE = /^[A-Za-z0-9_.-]{3,40}$/;

async function list(env) {
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.login_id, u.name, u.staff, u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM lectures l WHERE l.created_by = u.id) AS lectures
       FROM users u WHERE u.role = 'admin' AND u.active = 1 ORDER BY u.staff, u.id`,
  ).all();
  return results.map((r) => ({ id: r.id, login_id: r.login_id, name: r.name, owner: !r.staff, created_at: r.created_at, last_login_at: r.last_login_at, lectures: r.lectures }));
}

// 고칠 수 있는 선생님 계정 (원장님 계정은 여기서 못 고쳐요)
async function staffOf(env, id) {
  const t = await env.DB.prepare("SELECT id, login_id, name FROM users WHERE id = ? AND role = 'admin' AND staff = 1 AND active = 1").bind(id).first();
  if (!t) throw new HttpError(404, '선생님 계정을 찾을 수 없어요.');
  return t;
}

async function newPassword(given) {
  const p = String(given || '');
  if (p && p.length < 8) throw new HttpError(400, '비밀번호는 8자 이상으로 정해 주세요.');
  const password = p || randomDigits(8);
  return { password, made: !p, ...(await hashPassword(password)) };
}

export async function handleTeachers(request, env, path, user) {
  if (path !== '/api/admin/teachers' && !path.startsWith('/api/admin/teachers/')) return null;
  requireOwner(user);
  const m = request.method;
  let mm;
  if (path === '/api/admin/teachers' && m === 'GET') return json({ teachers: await list(env) });
  if (path === '/api/admin/teachers' && m === 'POST') {
    const b = await readJson(request);
    const name = str(b.name, 40);
    const login_id = str(b.login_id, 40);
    if (!name) throw new HttpError(400, '선생님 이름을 적어 주세요.');
    if (!ID_RE.test(login_id)) throw new HttpError(400, '아이디는 영문, 숫자 3자 이상으로 정해 주세요.');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE login_id = ?').bind(login_id).first()) throw new HttpError(409, `아이디 ${login_id}는 이미 쓰고 있어요.`, 'taken');
    const pw = await newPassword(b.password);
    let r;
    try {
      r = await env.DB.prepare("INSERT INTO users (role, staff, login_id, name, pw_hash, pw_salt, created_at) VALUES ('admin', 1, ?, ?, ?, ?, ?)")
        .bind(login_id, name, pw.hash, pw.salt, now())
        .run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e && e.message))) throw new HttpError(409, `아이디 ${login_id}는 이미 쓰고 있어요.`, 'taken');
      throw e;
    }
    return json({ id: r.meta.last_row_id, login_id, name, password: pw.made ? pw.password : null });
  }
  if ((mm = path.match(/^\/api\/admin\/teachers\/(\d+)$/))) {
    const id = int(mm[1]);
    if (m === 'PUT') {
      // 이름 바꾸기 (원장님 자기 이름도 여기서 바꿔요)
      const b = await readJson(request);
      const name = str(b.name, 40);
      if (!name) throw new HttpError(400, '이름을 적어 주세요.');
      const r = await env.DB.prepare("UPDATE users SET name = ? WHERE id = ? AND role = 'admin' AND active = 1").bind(name, id).run();
      if (!r.meta.changes) throw new HttpError(404, '선생님 계정을 찾을 수 없어요.');
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      // 지우기: 더는 로그인할 수 없어요. 만든 강의, 반, 과제는 그대로 두고, 아이디는 다시 쓸 수 있게 비워요 (학생 지우기와 같아요)
      const t = await staffOf(env, id);
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET active = 0, login_id = login_id || '#' || id WHERE id = ? AND role = 'admin' AND staff = 1").bind(t.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(t.id),
      ]);
      return json({ ok: true });
    }
  }
  if ((mm = path.match(/^\/api\/admin\/teachers\/(\d+)\/password$/)) && m === 'POST') {
    // 비밀번호 다시 정하기: 그 선생님이 로그인해 둔 곳은 모두 끊겨요
    const t = await staffOf(env, int(mm[1]));
    const b = await readJson(request);
    const pw = await newPassword(b.password);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?').bind(pw.hash, pw.salt, t.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(t.id),
      env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(`id:${t.login_id.toLowerCase()}`),
    ]);
    return json({ ok: true, login_id: t.login_id, password: pw.made ? pw.password : null });
  }
  throw new HttpError(404, '없는 주소예요.');
}
