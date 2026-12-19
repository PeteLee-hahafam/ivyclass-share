// 단어 화면이 쓰는 도구: Claude 에게 묻기(학원 PC 엔진이 대신 물어요), 파일 내려받기
// 단어 체험판에서는 Claude 화면이 주던 것(window.claude 의 sample, downloads)을 강의실에서는 이렇게 해요
import { api } from '../ui.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// sample.json(글, { signal }) → JSON. 엔진이 받아서 답할 때까지 기다려요 (엔진이 다른 일을 하고 있으면 조금 걸려요)
async function ask(prompt, opts = {}) {
  const { id } = await api('/api/admin/voca/ask', { method: 'POST', body: { prompt: String(prompt), tier: opts.modelTier || 'default' } });
  const started = Date.now();
  for (;;) {
    if (opts.signal && opts.signal.aborted) {
      api(`/api/admin/voca/ask/${id}`, { method: 'DELETE' }).catch(() => {});
      throw Object.assign(new Error('멈췄어요'), { code: 'aborted' });
    }
    await wait(Date.now() - started < 20000 ? 1500 : 4000);
    const r = await api(`/api/admin/voca/ask/${id}`);
    if (r.status === 'done') {
      api(`/api/admin/voca/ask/${id}`, { method: 'DELETE' }).catch(() => {});
      return r.result;
    }
    if (r.status === 'failed') throw Object.assign(new Error(r.error || '학원 PC 엔진이 답하지 못했어요'), { code: /크레딧/.test(r.error || '') ? 'credit' : 'failed' });
    if (Date.now() - started > 10 * 60 * 1000) throw Object.assign(new Error('학원 PC 엔진이 10분 넘게 답하지 않아요. 엔진이 켜져 있는지 확인해 주세요'), { code: 'timeout' });
  }
}
export const sample = async (input, opts) => {
  const r = await ask(`${typeof input === 'string' ? input : JSON.stringify(input)}\n\n답은 {"text": "..."} 모양의 JSON 으로.`, opts);
  return { text: r && typeof r.text === 'string' ? r.text : JSON.stringify(r), truncated: false };
};
sample.json = (prompt, opts) => ask(prompt, opts);
sample.limits = async () => ({ images: null }); // 사진은 아직 엔진에게 보내지 않아요 (글이 있는 PDF는 돼요)

const downloads = {
  async save({ filename, data }) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: /\.pdf$/i.test(filename) ? 'application/pdf' : 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'file';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  },
};

export async function useTool(name) {
  if (name === 'sample') return sample;
  if (name === 'downloads') return downloads;
  return null;
}
