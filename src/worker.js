import { HttpError, json, int, getSettings, APP_ICONS, appIconVer, appIconKey } from './util.js';
import { currentUser, handleAuth, requireRole, sessionToken, requireOwner } from './auth.js';
import { handleAdmin } from './api_admin.js';
import { handleStudent, canSeeLecture } from './api_student.js';
import { handleEngine, engineAuth, voiceOf } from './api_engine.js';
import { handleBankAdmin, handleBankStudent } from './api_bank.js';
import { handleMockBank } from './api_mockbank.js';
import { handleSharePack } from './api_sharepack.js';
import { handleQBank } from './api_qbank.js';
import { rollGrades } from './graderoll.js';
import { handleLtPublic, handleLtAdmin } from './api_lt.js';
import { handleExamAdmin, handleExamStudent } from './api_exam.js';
import { handleNotesAdmin } from './api_notes.js';
import { handleTeachers } from './api_teachers.js';
import { handleListenAdmin, handleListenStudent, handleListenEngine, serveListenFile, runListenPlans } from './api_listen.js';
import { handleFocusAdmin, handleFocusStudent } from './focus.js';
import { handleVoca, serveVocaFile } from './api_voca.js';
import { handleHomework } from './homework.js';
import { handleGrammarAdmin, handleGrammarEngine, serveGrammarFile } from './api_grammar.js';
import { handleGrammarClassAdmin, handleGrammarStudent } from './api_grammar_class.js';
import { handleReportAdmin } from './api_report.js';
import { handlePlanAdmin } from './api_plan.js';
import { handleProgressAdmin, handleProgressStudent } from './api_progress.js';
import { handleSchoolExamAdmin, handleSchoolExamStudent } from './api_schoolexam.js';
import { handleIvyVocabAdmin } from './api_ivyvocab.js';
import { handleFlagsAdmin, handleFlagsStudent } from './api_flags.js';
import { handleBackup } from './api_backup.js';
import { handleUpload, serveObject, kindInfo, verifyLink } from './media.js';
import { serveCdn, cdnHost } from './cdn.js';
import { handleBooks } from './api_books.js';
import { handleIdiom, handleIdiomStudent } from './api_idiom.js';
import { handleTopic } from './api_topic.js';
import { handleEty } from './api_ety.js';
import { handleShareUp, handleShareAdmin, handleSharePublic, shareLink, protectedAsset, serveProtected, normPath, PROTECT } from './share.js';
import { ensureDb } from './db.js';
import { handlePushStudent, dailyPush } from './push.js';

// 강의 파일 요청에 쓰는 짧은 기억 (이 서버 칸 안에서만, 몇 분 동안). 영상은 재생하는 동안 조각마다 요청이 와서
// 조각마다 로그인, 권한, 파일 위치를 데이터베이스에 다시 물으면 느려져 끊겨요
const MEDIA_OK = new Map(); // `${로그인 쿠키}:${강의}` → 볼 수 있음
const MEDIA_FILE = new Map(); // `${강의}:${종류}` → { key, title }
const CDN_HOST = new Map(); // 'h' → 설정의 서울 CDN 주소 (1분)
const CDN_JS = false; // 화면 프로그램을 서울 CDN 에서. 11/28 시험: Bunny 가 /v/ 주소에 403 을 줘요 (Pull Zone 설정이 /media/cdn/ 만 열어 둔 것으로 보여요). 열리면 true
function remember(map, k, v, ttl) {
  if (map.size > 2000) map.clear();
  map.set(k, { v, exp: Date.now() + ttl });
}
function recall(map, k) {
  const e = map.get(k);
  if (!e) return undefined;
  if (e.exp < Date.now()) {
    map.delete(k);
    return undefined;
  }
  return e.v;
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const m = request.method;

  // ---------------------------------------------------------------- 제작 엔진 설치·자동 업데이트 파일 (연결 코드가 있어야 받을 수 있어요)
  // %5F 처럼 글자를 바꾼 주소로 엔진 파일을 받지 못하게 해요 (모든 요청이 이 서버를 먼저 지나요)
  const np = normPath(url.pathname);
  if (!path.startsWith('/_engine/') && (np === null || np.toLowerCase().startsWith('/_engine/'))) throw new HttpError(404, '없는 주소예요.');
  if (path.startsWith('/_engine/')) {
    await ensureDb(env);
    if (!(await engineAuth(request, env))) throw new HttpError(401, '엔진 연결 코드가 맞지 않아요.', 'engine_auth');
    if (m !== 'GET' && m !== 'HEAD') throw new HttpError(405, '받기만 할 수 있어요.');
    const types = { '/_engine/manifest.json': 'application/json', '/_engine/bundle.json': 'application/json', '/_engine/install.ps1': 'application/octet-stream' };
    if (!types[path]) throw new HttpError(404, '엔진 파일이 없어요.');
    const res = await env.ASSETS.fetch(new Request(new URL(path, url).toString(), { method: m }));
    if (!res.ok || (res.headers.get('Content-Type') || '').startsWith('text/html')) throw new HttpError(404, '엔진 파일이 아직 없어요. 사이트를 다시 올려 주세요.');
    return new Response(res.body, { headers: { 'Content-Type': types[path], 'Cache-Control': 'no-store' } });
  }

  // ---------------------------------------------------------------- 형님 교재 자료 파일 (12/20 형님 "로그인으로 막아", share.js PROTECT)
  // 문법 문제 은행, 강의 원고, 개념 정리, 문제집, 보카 고친 뜻과 책 예문, 초등 듣기는 로그인한 사람에게만 줘요.
  // 모든 요청이 이 서버를 먼저 지나요 (wrangler.toml run_worker_first = true). 주소를 %로 바꾸거나 /v/<판>/ 을 붙여도 같은 파일로 봐요
  const prot = protectedAsset(url.pathname);
  if (prot) {
    await ensureDb(env);
    return serveProtected(request, env, prot, await currentUser(request, env), url.pathname.startsWith('/v/'));
  }
  // 나머지 화면 파일과 글꼴은 데이터베이스를 거치지 않고 그대로 줘요 (예전처럼 정적 파일)
  if (!(path === '/' || path === '/index.html' || path === '/favicon.ico' || path === '/manifest.webmanifest' || path.startsWith('/v/') || path.startsWith('/api/') || path.startsWith('/media/') || path.startsWith('/_engine/'))) {
    return env.ASSETS.fetch(request);
  }

  // ---------------------------------------------------------------- 화면 파일 판 번호 (11/28)
  // 새 판을 올린 뒤에도 열어 둔 화면은 옛 파일을 쓰고 있어요. 그 화면이 나중에 새 화면 파일(예: 단어 화면)을 불러오면 옛 파일과 새 파일이 섞여서
  // '불러오는 중'에서 멈출 수 있었어요. 첫 화면(/)이 화면 파일을 /v/<판>/assets/… 로 부르게 바꿔서, 옛 판 주소로 부르면 없다고(404) 답하고
  // 화면은 그것을 보고 한 번 새로 고쳐요 (ui.js staleReload). 판 번호가 붙은 파일은 바뀌지 않으니 오래 담아 둬도 돼요 (앱을 여는 속도)
  if ((path === '/' || path === '/index.html' || path.startsWith('/v/')) && (m === 'GET' || m === 'HEAD')) {
    const b = String((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
    if (path.startsWith('/v/')) {
      const mv = /^\/v\/([A-Za-z0-9]+)(\/assets\/.+)$/.exec(url.pathname);
      if (!mv || mv[1] !== b) return new Response('옛 판 파일이에요. 화면을 새로 고쳐 주세요.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Ivy-Stale': '1', 'Access-Control-Allow-Origin': '*' } });
      const res = await env.ASSETS.fetch(new Request(new URL(mv[2] + url.search, url).toString(), { method: m, headers: request.headers }));
      if (!res.ok && res.status !== 304) return res;
      const h = new Headers(res.headers);
      h.set('Cache-Control', 'public, max-age=31536000, immutable');
      h.set('Access-Control-Allow-Origin', '*');
      return new Response(res.body, { status: res.status, headers: h });
    }
    const res = await env.ASSETS.fetch(new Request(new URL('/', url).toString()));
    if (!b || !res.ok || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
    // 화면 프로그램(js)은 서울 CDN 에서 (11/28, 설정 cdn_host. 한국에서 이 사이트는 미국 시애틀을 거쳐서 파일마다 0.15~0.4초, 서울 CDN 은 0.01~0.03초).
    // 판 번호 주소라 새 판을 올려도 CDN 을 비울 필요가 없어요. css, 글꼴, 기록(api)은 이 사이트 그대로예요.
    // CDN 에서 화면이 9초 안에 안 열리면 ivy_nocdn 쿠키를 남기고 다시 열어서 하루 동안 이 사이트에서 받아요
    let cdn = '';
    const ck = request.headers.get('Cookie') || '';
    // CDN_JS: 모두에게 켜기 전에는 ivy_cdn=1 쿠키가 있는 브라우저만 (실제 사이트 시험, .github/workflows/cdn-check.yml)
    if (!/(?:^|;\s*)ivy_nocdn=1/.test(ck) && (CDN_JS || /(?:^|;\s*)ivy_cdn=1/.test(ck))) {
      cdn = recall(CDN_HOST, 'h');
      if (cdn === undefined) {
        try {
          await ensureDb(env);
          cdn = cdnHost(await getSettings(env));
        } catch {
          cdn = '';
        }
        remember(CDN_HOST, 'h', cdn, 60000);
      }
    }
    let html = await res.text();
    if (cdn) {
      // 로그인한 사람에게만 주는 교재 자료(share.js PROTECT)는 CDN 에서 받으면 로그인 쿠키가 없어 못 받아요.
      // CDN 화면 파일이 그 파일을 불러도 이 사이트 주소로 받게 가져오기 지도(importmap)를 맨 앞에 넣어요 (GPT 7871094257)
      const imap = {};
      for (const p of Object.keys(PROTECT)) if (p.endsWith('.js')) imap[`https://${cdn}/v/${b}${p}`] = `/v/${b}${p}`;
      html = html.replace('<head>', `<head>\n<script type="importmap">${JSON.stringify({ imports: imap })}</script>`);
      html = html.replace(/(<script type="module" src="|<link rel="modulepreload" href=")\/assets\//g, `$1https://${cdn}/v/${b}/assets/`)
        .replace('</body>', `<script>setTimeout(function(){if(!window.__ivyBoot){document.cookie='ivy_nocdn=1; path=/; max-age=86400; samesite=lax';location.reload();}},9000);</script>\n</body>`);
    }
    html = html.replace(/(["'(])\/assets\//g, `$1/v/${b}/assets/`);
    const h = new Headers(res.headers);
    h.set('Cache-Control', 'no-cache');
    h.delete('Content-Length');
    h.delete('ETag');
    return new Response(m === 'HEAD' ? null : html, { status: 200, headers: h });
  }

  await ensureDb(env);

  // ---------------------------------------------------------------- 앱 설치 정보 (홈 화면 아이콘 아래 이름은 설정의 '아이콘 이름', 처음에는 아이비클래스)
  // 원장님이 학원 로고로 앱 아이콘을 만들었으면 그 아이콘을, 아니면 기본 아이콘을 써요 (주소에 버전을 붙여 바뀌면 새로 받게)
  if (path === '/manifest.webmanifest') {
    const s = await getSettings(env);
    const iv = appIconVer(s);
    const icon = (name) => (iv ? `/media/app-icon/${name}.png?v=${iv}` : `/icons/${name}.png`);
    // 안드로이드 앱은 켤 때 기기가 아이콘과 이름을 먼저 띄워요 (11/14 원장님: 그 화면은 안 보이게, 바로 뒤의 커지는 로고만).
    // 그 화면은 없앨 수 없어서, 안드로이드에는 시작 그림에 쓰이는 보통 아이콘을 빈 그림으로 줘요. 홈 화면 아이콘은 maskable 을 써서 그대로예요.
    const android = /Android/i.test(request.headers.get('User-Agent') || '');
    return new Response(
      JSON.stringify({
        name: s.app_name,
        short_name: s.app_label,
        description: `${s.academy_name} 온라인 강의실`,
        lang: 'ko',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#16254a', // 앱을 켤 때 기기가 보여 주는 시작 그림의 바탕 (index.html 시작 화면과 같은 남색)
        theme_color: '#16254a',
        icons: [
          { src: android ? '/icons/blank-192.png' : icon('icon-192'), sizes: '192x192', type: 'image/png' },
          { src: android ? '/icons/blank-512.png' : icon('icon-512'), sizes: '512x512', type: 'image/png' },
          { src: icon('maskable-512'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
      { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300', Vary: 'User-Agent' } },
    );
  }

  // ---------------------------------------------------------------- 휴대폰 앱 아이콘 (index.html 의 아이폰 아이콘도 이 주소예요). 만든 아이콘이 없으면 기본 아이콘
  // 브라우저 탭, 컴퓨터에 설치한 앱 창, 즐겨찾기가 사이트 기본 아이콘(/favicon.ico)을 찾으면 학원 로고 아이콘을 줘요
  if (path === '/favicon.ico') {
    const s = await getSettings(env);
    const iv = appIconVer(s);
    if (iv && (await env.BUCKET.head(appIconKey(iv, 'icon-192')))) return serveObject(request, env, appIconKey(iv, 'icon-192'), { type: 'image/png', cache: 'public, max-age=3600' });
    const res = await env.ASSETS.fetch(new Request(new URL('/icons/favicon-64.png', url).toString()));
    return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' } });
  }
  const ai = path.startsWith('/media/app-icon/') && path.match(/^\/media\/app-icon\/([a-z0-9-]+)\.png$/);
  if (path.startsWith('/media/app-icon/') && !(ai && APP_ICONS[ai[1]])) throw new HttpError(404, '없는 아이콘이에요.');
  if (ai) {
    const s = await getSettings(env);
    const iv = appIconVer(s);
    if (iv && (await env.BUCKET.head(appIconKey(iv, ai[1])))) {
      const fresh = url.searchParams.get('v') === iv;
      return serveObject(request, env, appIconKey(iv, ai[1]), { type: 'image/png', cache: fresh ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
    }
    const res = await env.ASSETS.fetch(new Request(new URL(`/icons/${ai[1]}.png`, url).toString()));
    return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' } });
  }

  // ---------------------------------------------------------------- 미디어
  if (path === '/media/logo') {
    const s = await getSettings(env);
    if (!s.logo_key) throw new HttpError(404, '로고가 없어요.');
    return serveObject(request, env, s.logo_key, { cache: 'public, max-age=300' });
  }
  let mm;
  if ((mm = path.match(/^\/media\/name\/(\d+)$/))) {
    // 학생 이름을 부르는 짧은 목소리 (그 강의를 만든 목소리로)
    const user = await currentUser(request, env);
    requireRole(user);
    const lid = int(mm[1]);
    let uid = user.id;
    if (user.role === 'admin') uid = int(url.searchParams.get('as')) || 0;
    else if (!(await canSeeLecture(env, user, lid))) throw new HttpError(404, '볼 수 없는 강의예요.');
    const l = await env.DB.prepare('SELECT voice FROM lectures WHERE id = ?').bind(lid).first();
    const v = l ? voiceOf(l.voice) : null;
    const clip = v ? await env.DB.prepare('SELECT key FROM name_clips WHERE user_id = ? AND voice = ?').bind(uid, v.k).first() : null;
    if (!clip) throw new HttpError(404, '이름 목소리가 아직 없어요.');
    return serveObject(request, env, clip.key, { cache: 'private, max-age=86400' });
  }
  if ((mm = path.match(/^\/media\/lecture\/(\d+)\/(video|note|practice|thumb|subtitle)$/))) {
    const id = int(mm[1]);
    const kind = mm[2];
    if (!(url.searchParams.get('s') && (await verifyLink(env, id, kind, url)))) {
      // 같은 학생이 같은 강의를 보는 동안에는 로그인과 권한 확인을 잠깐 기억해 둬요 (영상 조각마다 다시 묻지 않게)
      const token = sessionToken(request);
      const okKey = `${token}:${id}`;
      if (!token || !recall(MEDIA_OK, okKey)) {
        const user = await currentUser(request, env);
        requireRole(user);
        if (!(await canSeeLecture(env, user, id))) throw new HttpError(404, '볼 수 없는 강의예요.');
        remember(MEDIA_OK, okKey, true, 5 * 60 * 1000);
      }
    }
    const k = kindInfo(kind);
    const fileKey = `${id}:${kind}`;
    const lookup = async () => {
      const l = await env.DB.prepare(`SELECT title, ${k.col} AS key FROM lectures WHERE id = ?`).bind(id).first();
      if (!l || !l.key) throw new HttpError(404, '파일이 아직 없어요.');
      const f = { key: l.key, title: l.title };
      remember(MEDIA_FILE, fileKey, f, 60 * 1000);
      return f;
    };
    const serve = (f) => {
      const names = { video: `${f.title}.mp4`, note: `${f.title}_판서노트.pdf`, practice: `${f.title}_연습지.pdf`, subtitle: `${f.title}.vtt` };
      return serveObject(request, env, f.key, { type: k.type, filename: names[kind], download: url.searchParams.get('dl') === '1' });
    };
    const known = recall(MEDIA_FILE, fileKey);
    if (!known) return serve(await lookup());
    try {
      return await serve(known);
    } catch (e) {
      // 강의를 다시 만들어 파일이 바뀌었으면 기억을 버리고 새 파일을 찾아요
      if (!(e instanceof HttpError && e.status === 404)) throw e;
      MEDIA_FILE.delete(fileKey);
      return serve(await lookup());
    }
  }

  // 듣기 평가 파일 (음원, 문제지, 그림): 서명 주소로만 열려요 (api_listen.js signFile)
  if (path.startsWith('/media/lf/')) return serveListenFile(request, env, path, url);
  // 서울 CDN 이 강의 영상과 듣기 음원을 처음 한 번 받으러 오는 곳: 서명 주소로만 열려요 (cdn.js)
  if (path.startsWith('/media/cdn/')) return serveCdn(request, env, path);
  // 아이비 그래머 그림 (내용 해시): 문제·개념 그림은 로그인한 사람, 해설 그림은 선생님만
  if (path.startsWith('/media/gr/')) return serveGrammarFile(request, env, path);
  // 단어 자료 (클래스카드에서 옮긴 세트 목록과 카드 묶음): 로그인한 사람만
  if (path.startsWith('/media/voca/cc/')) {
    requireRole(await currentUser(request, env));
    return serveVocaFile(request, env, path);
  }

  if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);

  // ---------------------------------------------------------------- 엔진 (토큰 인증)
  const isEngine = path.startsWith('/api/engine/') || ((path.startsWith('/api/up/')) && (request.headers.get('Authorization') || '').startsWith('Bearer '));
  if (isEngine) {
    if (!(await engineAuth(request, env))) throw new HttpError(401, '엔진 연결 코드가 맞지 않아요.', 'engine_auth');
    if (path.startsWith('/api/up/')) {
      const r = await handleUpload(request, env, path, async (id) => {
        const l = await env.DB.prepare('SELECT 1 FROM lectures WHERE id = ?').bind(id).first();
        if (!l) throw new HttpError(404, '강의가 없어요.', 'gone');
      });
      if (r) return r;
    }
    // 기록 백업: 학원 PC 엔진이 일주일에 한 번 내려받아요 (api_backup.js)
    const r = (path.startsWith('/api/engine/backup') ? await handleBackup(request, env, path.slice('/api/engine/backup'.length), 'engine') : null) || (await handleEngine(request, env, path)) || (path.startsWith('/api/engine/listen/') ? await handleListenEngine(request, env, path) : null) || (path.startsWith('/api/engine/gr/') ? await handleGrammarEngine(request, env, path) : null);
    if (r) return r;
    throw new HttpError(404, '없는 주소예요.');
  }

  // ---------------------------------------------------------------- 원장님 학원 사이트가 학원 열쇠로 형님 자료를 받아 가는 곳 (share.js, 로그인 없이 열쇠로)
  if (path.startsWith('/api/share/up/')) return handleShareUp(request, env, path);
  // 자료 신청 (12/20, share.js): 원장님 사이트가 형님 사이트에 신청하고(ask) 허락되면 열쇠를 받아 가요(claim). 형님 사이트는 신청한 사이트를 확인해요(proof)
  if (path.startsWith('/api/share/')) {
    const r = await handleSharePublic(request, env, path);
    if (r) return r;
    throw new HttpError(404, '없는 주소예요.');
  }

  // ---------------------------------------------------------------- 브라우저 요청
  if (m !== 'GET' && m !== 'HEAD' && request.headers.get('X-Ivy') !== '1') {
    throw new HttpError(403, '잘못된 요청이에요.', 'csrf');
  }
  const user = await currentUser(request, env);

  const auth = await handleAuth(request, env, path, user);
  if (auth) return auth;

  // 레벨테스트 (링크로 들어온 학생은 로그인하지 않아요)
  if (path.startsWith('/api/lt/')) {
    const r = await handleLtPublic(request, env, path, user);
    if (r) return r;
    throw new HttpError(404, '없는 주소예요.');
  }

  if (path.startsWith('/api/up/')) {
    requireRole(user, 'admin');
    const r = await handleUpload(request, env, path, async (id) => {
      const l = await env.DB.prepare('SELECT 1 FROM lectures WHERE id = ?').bind(id).first();
      if (!l) throw new HttpError(404, '강의가 없어요.');
    });
    if (r) return r;
  }
  // 단어 공부 저장소 (학생, 선생님 같이 써요. 무엇을 고칠 수 있는지는 api_voca.js 가 봐요)
  if (path.startsWith('/api/voca/')) {
    requireRole(user);
    const r = (await handleIdiomStudent(request, env, path, user)) || (await handleTopic(request, env, path, user)) || (await handleEty(request, env, path, user)) || (await handleVoca(request, env, path, user));
    if (r) return r;
  }
  if (path.startsWith('/api/admin/')) {
    requireRole(user, 'admin');
    // 기록 백업은 원장님만 내려받아요
    if (path.startsWith('/api/admin/backup')) {
      requireOwner(user);
      const rb = await handleBackup(request, env, path.slice('/api/admin/backup'.length), 'web', user.name);
      if (rb) return rb;
    }
    // 원장님 학원 열쇠 (형님 사이트에서 만들고 끄기, 자료 신청 허락, 원장님 사이트에서 받은 열쇠 넣기와 자료 신청)도 원장님만 (share.js)
    if (path.startsWith('/api/admin/share-key')) {
      requireOwner(user);
      const rk = await handleShareAdmin(request, env, path);
      if (rk) return rk;
    }
    // 다른 학원에 자료 나눠 주기 (단어 꾸러미, 기출 자료 파일)도 원장님만 받아요 (api_sharepack.js)
    if (path.startsWith('/api/admin/share-pack/')) {
      requireOwner(user);
      const rs = await handleSharePack(request, env, path);
      if (rs) return rs;
    }
    const r = (path.startsWith('/api/admin/flags') ? await handleFlagsAdmin(request, env, path, user) : null) || (await handleBooks(request, env, path, user)) || (await handleIdiom(request, env, path, user)) || (await handleAdmin(request, env, path, user)) || (await handleBankAdmin(request, env, path, user)) || (await handleQBank(request, env, path)) || (await handleMockBank(request, env, path)) || (await handleExamAdmin(request, env, path)) || (await handleNotesAdmin(request, env, path)) || (await handleTeachers(request, env, path, user)) || (await handleLtAdmin(request, env, path, user)) || (await handleListenAdmin(request, env, path)) || (await handleFocusAdmin(request, env, path)) || (await handleGrammarClassAdmin(request, env, path, user)) || (await handleGrammarAdmin(request, env, path, user)) || (await handleReportAdmin(request, env, path, user)) || (await handlePlanAdmin(request, env, path, user)) || (await handleProgressAdmin(request, env, path, user)) || (await handleSchoolExamAdmin(request, env, path, user)) || (await handleIvyVocabAdmin(request, env, path, user)) || (await handleVoca(request, env, path, user)) || (await handleHomework(request, env, path, user));
    if (r) return r;
  }
  if (path.startsWith('/api/student/')) {
    requireRole(user);
    const r = (path === '/api/student/flags' ? await handleFlagsStudent(request, env, path, user) : null) || (await handleProgressStudent(request, env, path, user)) || (await handleSchoolExamStudent(request, env, path, user)) || (await handleStudent(request, env, path, user)) || (await handleBankStudent(request, env, path, user)) || (await handleExamStudent(request, env, path, user)) || (await handlePushStudent(request, env, path, user)) || (await handleListenStudent(request, env, path, user)) || (await handleFocusStudent(request, env, path, user)) || (await handleGrammarStudent(request, env, path, user)) || (await handleHomework(request, env, path, user));
    if (r) return r;
  }
  throw new HttpError(404, '없는 주소예요.');
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
      console.error(e && e.stack ? e.stack : e);
      return json({ error: '서버에서 문제가 생겼어요. 잠시 뒤 다시 해 주세요.', code: 'server' }, 500);
    }
  },
  // 10분마다 (wrangler.toml 의 crons): 안 끝낸 숙제 앱 알림을 정한 시각에 몇 명씩 보내요 (push.js dailyPush)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        await ensureDb(env);
        // 듣기 자동 예약 (0037): 낼 때가 된 회차를 먼저 내요. 여기서 실패해도 알림은 보내요
        await runListenPlans(env, Math.floor(event.scheduledTime / 1000)).then((x) => x.sent && console.log(`듣기 예약 ${x.sent}개를 냈어요`)).catch((e) => console.error(e && e.stack ? e.stack : e));
        // 1월 1일 학년 올리기 (graderoll.js): 한 해에 한 번만
        await rollGrades(env, event.scheduledTime).then((x) => x.rolled && console.log(`학년을 올렸어요: 반 ${x.classes}개, 학생 ${x.users}명`)).catch((e) => console.error(e && e.stack ? e.stack : e));
        // 자료 신청 (share.js): 형님이 허락했으면 열쇠를 받아 넣어요 (원장님 사이트만, 열쇠가 있으면 데이터베이스 한 번 읽고 끝)
        await shareLink(env).then((x) => x.state === 'key' && console.log('형님 자료 열쇠를 확인했어요')).catch((e) => console.error(e && e.stack ? e.stack : e));
        const r = await dailyPush(env, event.scheduledTime);
        if (r.sent) console.log(`숙제 알림 ${r.sent}개를 보냈어요`);
      })().catch((e) => console.error(e && e.stack ? e.stack : e)),
    );
  },
};
