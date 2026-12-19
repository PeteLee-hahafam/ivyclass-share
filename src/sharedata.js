// 형님 교재 자료 (공개판에서는 빈 자료로 바뀌어요, share/publish.mjs)
// - 증보 편과 MASTER 단원(api_topic.js), VETERAN 1 어원(api_ety.js)이 쓰는 JSON 을 여기서 한 번에 가져와요
// - 원장님 학원 사이트는 이 자료가 비어 있어서, 형님 사이트에서 학원 열쇠로 받아 써요 (src/share.js)
import conf from './data/topic/conf.json' with { type: 'json' };
import master from './data/topic/master.json' with { type: 'json' };
import syn from './data/topic/syn.json' with { type: 'json' };
import poly from './data/topic/poly.json' with { type: 'json' };
import fam from './data/topic/fam.json' with { type: 'json' };
import syn2 from './data/topic/syn2.json' with { type: 'json' }; // 동의어와 반의어 2부 (12/12, #1118): 부마다 따로 받아요
import syn3 from './data/topic/syn3.json' with { type: 'json' }; // 동의어와 반의어 3부 (12/12, #1118)
import syn4 from './data/topic/syn4.json' with { type: 'json' }; // 4부 바꿔 쓰기 (책 선택형)
import syn5 from './data/topic/syn5.json' with { type: 'json' }; // 5부 골라 쓰기 (책 선택형)
import v1 from './data/ety/v1.json' with { type: 'json' };

export const TOPIC_BOOKS = { conf, master, syn, poly, fam, syn2, syn3, syn4, syn5 };
export const ETY_BOOKS = { v1 };
// 이 사이트에 자료가 들어 있는지 (형님 사이트면 true, 공개판으로 만든 원장님 사이트면 false)
export const HAS_LOCAL_DATA =
  Object.values(TOPIC_BOOKS).some((b) => b && Array.isArray(b.units) && b.units.length > 0) ||
  Object.values(ETY_BOOKS).some((b) => b && typeof b === 'object' && Object.keys(b).length > 0);
