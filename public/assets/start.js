// 원장님 강의실 자동 업데이트 켜기 (start.html, 12/20 형님 "너무 복잡한데 쉽게 할 방법은 없냐?")
// 설치 버튼(Deploy to Cloudflare)은 .github 폴더를 옮기지 않아서, 원장님 저장소에 업데이트 파일(.github/workflows/update.yml)을 한 번 넣어야 해요.
// 이 화면은 공개판에 올라간 update.yml 을 받아 두고, GitHub '새 파일' 화면을 파일 이름과 내용을 채운 채 열어요. 원장님은 Commit changes 만 두 번 눌러요.
// 저장소가 공개면 비공개로 바꾸는 단추도 보여 줘요. GitHub 에 로그인하거나 무엇을 바꾸는 일은 이 화면이 하지 않아요 (원장님 브라우저의 GitHub 이 해요)
const RAW = 'https://raw.githubusercontent.com/PeteLee-hahafam/ivyclass-share/main/.github/workflows/update.yml';
const FILE = '.github/workflows/update.yml';
const MAX_URL = 7000; // 이보다 긴 주소는 내용을 빼고 열어요 (붙여 넣기)
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const BRANCHES = ['main', 'master'];

// 붙여 넣은 글에서 아이디와 저장소 이름 (https://github.com/아이디/저장소/…, github.com/아이디/저장소, 아이디/저장소, 아이디)
export function parseRepo(v) {
  let s = String(v || '').trim().replace(/\.git$/i, '');
  s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
  const [owner, repo] = s.split(/[/?#]/).filter(Boolean);
  if (!owner || !NAME.test(owner)) return null;
  if (repo && !REPO.test(repo)) return null;
  return { owner, repo: repo || '' };
}
// GitHub '새 파일' 화면 주소: 파일 이름과 내용을 채워요
export function newFileUrl(owner, repo, branch, text) {
  const base = `https://github.com/${owner}/${repo}/new/${encodeURIComponent(branch || 'main')}?filename=${encodeURIComponent(FILE)}`;
  const full = `${base}&value=${encodeURIComponent(text || '')}`;
  return text && full.length <= MAX_URL ? full : base;
}
// 받은 글이 정말 업데이트 파일인지 (오류 화면의 'Not Found' 같은 글이 파일에 들어가지 않게)
export function validYml(text) {
  const t = String(text || '');
  return t.length > 200 && t.length < 6000 && /^name: 강의실 업데이트$/m.test(t) && t.includes('scripts/update_from_upstream.py') && /^on:$/m.test(t);
}
// 저장소 조회 결과로 정할 것. status: GitHub 의 답 번호(통신 오류는 0)
// - 200: 공개 저장소면 그 저장소의 기본 가지와 비공개 단계, 비공개면 비공개 단계 없음
// - 404: 이 화면에서 볼 수 없는 저장소(비공개, 또는 주소가 틀림). 가지를 고를 수 있게 하고 비공개 단계는 감춰요
// - 그 밖(403 조회 한도, 5xx, 통신 오류): 확인하지 못했어요. 가지를 고를 수 있게 하고 비공개 단계는 감춰요
export function planOf(status, info) {
  if (status === 200 && info) return { kind: info.private ? 'private' : 'public', branch: info.default_branch || 'main', open: !info.private, pick: false };
  return { kind: status === 404 ? 'hidden' : 'unknown', branch: 'main', open: false, pick: true };
}

const $ = (id) => document.getElementById(id);
let yml = '';
let target = null;
const say = (t, bad) => {
  $('msg').textContent = t;
  $('msg').className = `msg${bad ? ' bad' : ''}`;
};
async function getJson(url) {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    return { status: r.status, j: r.ok ? await r.json() : null };
  } catch {
    return { status: 0, j: null };
  }
}
async function loadYml() {
  let text = '';
  try {
    const r = await fetch(RAW, { cache: 'no-store' });
    if (r.ok) text = await r.text();
  } catch {
    text = '';
  }
  yml = validYml(text) ? text : '';
  $('ymlbad').hidden = !!yml;
  $('go').disabled = !yml;
  $('manual').hidden = !yml;
  $('ymltext').value = yml;
}
async function find(e) {
  if (e) e.preventDefault();
  const p = parseRepo($('repo').value);
  for (const id of ['s2', 's3', 's4']) $(id).hidden = true;
  if (!p) return say('주소 모양이 맞지 않아요. GitHub 강의실 저장소 화면의 주소를 그대로 붙여 넣어 주세요.', true);
  say('찾는 중…');
  let { owner, repo } = p;
  let res;
  if (!repo) {
    // 아이디만 넣었으면 공개 저장소에서 강의실을 찾아요 (비공개 저장소는 이 화면에서 보이지 않아요)
    const r = await getJson(`https://api.github.com/users/${owner}/repos?per_page=100&sort=pushed`);
    if (r.status !== 200) return say(r.status === 404 ? 'GitHub 아이디를 찾지 못했어요. 저장소 화면의 주소를 붙여 넣어 주세요.' : '지금 GitHub에서 찾지 못했어요. 저장소 화면의 주소를 붙여 넣어 주세요.', true);
    const hit = (r.j || []).filter((x) => /ivyclass/i.test(x.name) && !x.fork)[0];
    if (!hit) return say('공개 저장소에서 강의실을 찾지 못했어요. 비공개로 바꾸셨으면 저장소 화면의 주소를 붙여 넣어 주세요.', true);
    repo = hit.name;
    res = { status: 200, j: hit };
  } else res = await getJson(`https://api.github.com/repos/${owner}/${repo}`);
  const plan = planOf(res.status, res.j);
  target = { owner, repo, ...plan };
  let has = false;
  if (plan.kind === 'public') has = (await getJson(`https://api.github.com/repos/${owner}/${repo}/contents/${FILE}?ref=${encodeURIComponent(plan.branch)}`)).status === 200;
  if (!yml) await loadYml();
  say(plan.kind === 'public' ? `${owner}/${repo} 공개 저장소예요.`
    : plan.kind === 'private' ? `${owner}/${repo} 비공개 저장소예요.`
    : plan.kind === 'hidden' ? `${owner}/${repo} 는 이 화면에서 볼 수 없는 저장소예요. 비공개 저장소면 그대로 진행하면 돼요. 주소가 맞는지만 한 번 봐 주세요.`
    : `지금 GitHub에서 ${owner}/${repo} 를 확인하지 못했어요. 주소가 맞으면 그대로 진행해도 돼요.`);
  $('have').hidden = !has;
  $('add').hidden = has;
  $('branchrow').hidden = !plan.pick;
  $('branch').value = plan.branch;
  $('runlink').href = `https://github.com/${owner}/${repo}/actions/workflows/update.yml`;
  $('setlink').href = `https://github.com/${owner}/${repo}/settings`;
  $('s2').hidden = false;
  $('s3').hidden = !plan.open;
  $('n4').textContent = plan.open ? '4' : '3';
  $('s4').hidden = false;
  history.replaceState(null, '', `?repo=${owner}/${repo}`);
}
function go() {
  if (!target || !yml) return;
  const branch = target.pick ? (BRANCHES.includes($('branch').value) ? $('branch').value : 'main') : target.branch;
  // 내용을 복사해 둬요 (GitHub 화면의 내용 칸이 비어 있으면 붙여 넣기만 하면 돼요)
  if (navigator.clipboard) navigator.clipboard.writeText(yml).catch(() => {});
  window.open(newFileUrl(target.owner, target.repo, branch, yml), '_blank', 'noopener');
}
function copyManual() {
  const ta = $('ymltext');
  ta.focus();
  ta.select();
  const done = () => ($('copy').textContent = '복사했어요');
  if (navigator.clipboard) navigator.clipboard.writeText(yml).then(done, () => (document.execCommand('copy') ? done() : null));
  else if (document.execCommand('copy')) done();
}

if (typeof document !== 'undefined' && document.getElementById('find')) {
  $('find').addEventListener('submit', find);
  $('go').addEventListener('click', go);
  $('retry').addEventListener('click', loadYml);
  $('copy').addEventListener('click', copyManual);
  loadYml();
  const q = new URLSearchParams(location.search);
  const pre = q.get('repo') || q.get('u') || '';
  if (pre) {
    $('repo').value = pre;
    find();
  }
}
