// 학습지 인쇄 (note.html): 단어 시험 노트, 해석 시험 노트, 영작 노트, 필기용 강의노트에 쓸 문장과 단어를 강의 대본에서 꺼내 줘요.
// 노트는 화면(note.html)이 만들어요. 서버는 대본에서 필요한 칸만 보내요 (설명 대본과 판서 순서는 빼요)
import { HttpError, json, int, safeParse, getSettings, logoUrl, cleanStyle } from './util.js';

const sentenceOut = (x) => ({
  n: x.n,
  en: x.en,
  ko: x.ko,
  ...(x.heading ? { heading: x.heading } : {}),
  ...(Array.isArray(x.chunks) && x.chunks.length ? { chunks: x.chunks } : {}),
  marks: Array.isArray(x.marks) ? x.marks : [],
});

export async function handleNotesAdmin(request, env, path) {
  const mm = path.match(/^\/api\/admin\/lectures\/(\d+)\/note$/);
  if (!mm || request.method !== 'GET') return null;
  const l = await env.DB.prepare('SELECT id, title, source, script FROM lectures WHERE id = ?').bind(int(mm[1])).first();
  if (!l) throw new HttpError(404, '강의를 찾을 수 없어요.');
  const sc = safeParse(l.script, null);
  if (!sc || !Array.isArray(sc.sentences) || !sc.sentences.length) throw new HttpError(404, '이 강의는 아직 대본이 없어서 학습지를 만들 수 없어요.', 'no_script');
  const s = await getSettings(env);
  return json({
    lecture: { id: l.id, title: l.title, source: l.source || '' },
    script: {
      title: sc.title || l.title,
      sentences: sc.sentences.filter((x) => x && typeof x === 'object').map(sentenceOut),
      vocab: Array.isArray(sc.vocab) ? sc.vocab : [],
      words: Array.isArray(sc.words) ? sc.words : [],
      // 필기용 강의노트는 칸의 이름만 써요 (내용 정리의 제목, 주제, 요지, 글의 흐름 단계, 변형 포인트 유형)
      summary: (Array.isArray(sc.summary) ? sc.summary : []).filter((x) => x && typeof x === 'object').map((x) => ({ k: x.k || '' })),
      flow: (Array.isArray(sc.flow) ? sc.flow : []).filter((x) => x && typeof x === 'object').map((x) => ({ k: x.k || '', hot: !!x.hot })),
      exam: (Array.isArray(sc.exam) ? sc.exam : []).filter((x) => x && typeof x === 'object').map((x) => ({ k: x.k || '' })),
    },
    academy: { name: s.academy_name, phone: s.academy_phone, logo: logoUrl(s) },
    // 해석 시험 노트의 구문 표시를 판서와 같은 모양(괄호, 동사 표시, 이름표, 색)으로 그려요
    style: cleanStyle(s.board_style),
  });
}
