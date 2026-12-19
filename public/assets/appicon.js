import { api } from './ui.js';

// 휴대폰 앱 아이콘: 학원 로고를 고른 바탕색(처음은 남색) 가운데에 놓아 홈 화면 아이콘을 만들어요.
// 서버(Workers)는 그림을 그리지 못해서 원장님 브라우저가 만들어 올려요 (POST /api/admin/app-icon).
// 사이트는 /media/app-icon/<이름>.png 로 내보내고, 만든 아이콘이 없으면 기본 아이콘(/icons/)을 보내요.
// 투명한 바탕의 로고는 고른 바탕색 위에, 흰 바탕처럼 불투명한 로고는 그 바탕색 그대로 놓아요.

// [이름, 크기, 모양, 로고가 차지할 너비]
// rounded: 모서리를 둥글게 깎은 아이콘(설치 창, 컴퓨터), full: 꽉 찬 사각형(안드로이드 마스커블, 아이폰은 모서리를 스스로 깎아요)
// 마스커블은 안드로이드가 동그라미나 물방울 모양으로 잘라도 로고가 남게 안쪽 원(지름 80%) 안에 넣어요
export const ICON_SPECS = [
  ['icon-192', 192, 'rounded', 0.78],
  ['icon-512', 512, 'rounded', 0.78],
  ['maskable-512', 512, 'full', 0.6],
  ['apple-touch-icon', 180, 'full', 0.8],
];

export function loadImage(src) {
  return new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => no(new Error('로고 그림을 불러오지 못했어요.'));
    im.src = src;
  });
}

// 로고를 1024 안쪽 그림으로 한 번 옮겨요 (크기를 모르는 SVG, 아주 큰 사진도 똑같이 다루게)
function raster(img) {
  const W = img.naturalWidth || img.width || 1024;
  const H = img.naturalHeight || img.height || W;
  const k = 1024 / Math.max(W, H);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(W * k));
  c.height = Math.max(1, Math.round(H * k));
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// 로고에서 그림이 있는 곳(투명하거나 바탕색인 가장자리를 뺀 상자)과, 바탕이 불투명하면 그 바탕색을 찾아요
export function analyzeLogo(src) {
  const W = src.width;
  const H = src.height;
  const k = Math.min(1, 480 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k));
  const h = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const at = (i, j) => (j * w + i) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].map((o) => [d[o], d[o + 1], d[o + 2], d[o + 3]]);
  const solid = corners.every((p) => p[3] > 240);
  const bg = solid ? corners[0].slice(0, 3) : null;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = at(i, j);
      let on = d[o + 3] > 24;
      if (on && bg) on = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) > 48;
      if (!on) continue;
      if (i < x0) x0 = i;
      if (i > x1) x1 = i;
      if (j < y0) y0 = j;
      if (j > y1) y1 = j;
    }
  }
  if (x1 < 0) {
    x0 = 0;
    y0 = 0;
    x1 = w - 1;
    y1 = h - 1;
  }
  // 흰 여백 안에 색 바탕 네모가 들어 있는 로고(네모 로고에 흰 테두리가 둘러진 그림)는 그 네모를 아이콘에 꽉 채워요. 흰 테두리가 안 보이게요
  let panel = false;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  if (bg && bw > 40 && bh > 40 && bw / bh > 0.85 && bw / bh < 1.18) {
    const ix = Math.max(2, Math.round(bw * 0.04));
    const iy = Math.max(2, Math.round(bh * 0.04));
    const cs = [at(x0 + ix, y0 + iy), at(x1 - ix, y0 + iy), at(x0 + ix, y1 - iy), at(x1 - ix, y1 - iy)].map((o) => [d[o], d[o + 1], d[o + 2], d[o + 3]]);
    const far = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
    panel = cs.every((p) => p[3] > 240 && far(p, bg) > 90) && cs.every((p) => far(p, cs[0]) < 90);
  }
  return { box: { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k }, bg, panel };
}

function roundRect(x, s, r) {
  x.beginPath();
  x.moveTo(r, 0);
  x.arcTo(s, 0, s, s, r);
  x.arcTo(s, s, 0, s, r);
  x.arcTo(0, s, 0, 0, r);
  x.arcTo(0, 0, s, 0, r);
  x.closePath();
}

// 아이콘 바탕색 (설정 app_icon_bg, 서버 util.js ICON_BG_KEYS 와 같은 이름). 진한 색은 위가 조금 밝고, 로고 뒤로 은은한 금빛, 가장자리는 살짝 어둡게
export const ICON_BGS = {
  navy: { name: '남색', top: '#26407a', bottom: '#101a35', glow: '255, 228, 150', a: 0.18 },
  blue: { name: '파랑', top: '#2f56b0', bottom: '#173170', glow: '255, 236, 170', a: 0.16 },
  burgundy: { name: '자주', top: '#76283a', bottom: '#3b0f1b', glow: '255, 220, 150', a: 0.16 },
  black: { name: '검정', top: '#2e2e33', bottom: '#0d0d10', glow: '255, 228, 150', a: 0.14 },
  white: { name: '흰색', top: '#ffffff', bottom: '#ffffff', solid: true },
  green: { name: '초록', top: '#285443', bottom: '#16302a', glow: '255, 236, 160', a: 0.17 },
};
const bgOf = (k) => ICON_BGS[k] || ICON_BGS.navy;

function paintBoard(x, s, p) {
  if (p.solid) {
    x.fillStyle = p.top;
    x.fillRect(0, 0, s, s);
    return;
  }
  const g = x.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, p.top);
  g.addColorStop(1, p.bottom);
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const glow = x.createRadialGradient(s * 0.5, s * 0.46, 0, s * 0.5, s * 0.46, s * 0.58);
  glow.addColorStop(0, `rgba(${p.glow}, ${p.a})`);
  glow.addColorStop(0.55, `rgba(${p.glow}, 0.06)`);
  glow.addColorStop(1, `rgba(${p.glow}, 0)`);
  x.fillStyle = glow;
  x.fillRect(0, 0, s, s);
  const edge = x.createRadialGradient(s * 0.5, s * 0.5, s * 0.42, s * 0.5, s * 0.5, s * 0.75);
  edge.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edge.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  x.fillStyle = edge;
  x.fillRect(0, 0, s, s);
}

export function drawIcon(img, info, size, shape, fit, bg = 'navy') {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const x = c.getContext('2d');
  if (shape === 'rounded') {
    roundRect(x, size, size * 0.225);
    x.clip();
  }
  const p = bgOf(bg);
  if (info.panel) {
    // 색 바탕 네모 로고: 가장자리를 조금 잘라 내고 아이콘에 꽉 채워요
    const b = info.box;
    const cut = Math.min(b.w, b.h) * 0.02;
    const side = Math.min(b.w, b.h) - cut * 2;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, b.x + (b.w - side) / 2, b.y + (b.h - side) / 2, side, side, 0, 0, size, size);
    return c;
  }
  if (info.bg) {
    x.fillStyle = `rgb(${info.bg.join(',')})`;
    x.fillRect(0, 0, size, size);
  } else paintBoard(x, size, p);
  const b = info.box;
  // 정사각형에 가까운 로고는 fit 그대로, 옆으로 긴 로고는 너비를 조금 더 써요
  const k = (fit * size) / Math.max(b.w, b.h * (b.w > b.h * 1.6 ? 1.15 : 1));
  const dw = b.w * k;
  const dh = b.h * k;
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  if (!info.bg && !p.solid) {
    x.shadowColor = 'rgba(0, 0, 0, 0.32)';
    x.shadowBlur = size * 0.035;
    x.shadowOffsetY = size * 0.012;
  }
  x.drawImage(img, b.x, b.y, b.w, b.h, (size - dw) / 2, (size - dh) / 2, dw, dh);
  return c;
}

// 아이콘 네 가지를 PNG 로 ({ 'icon-192': 'data:image/png;base64,…', … })
export async function makeAppIcons(src, bg) {
  const img = raster(await loadImage(src));
  const info = analyzeLogo(img);
  const out = {};
  for (const [name, size, shape, fit] of ICON_SPECS) out[name] = drawIcon(img, info, size, shape, fit, bg).toDataURL('image/png');
  return out;
}

// 미리보기 한 장 (홈 화면 모양). solid: 바탕이 불투명한 로고라 바탕색을 고를 수 없어요
export async function previewIcon(src, bg, size = 180) {
  const img = raster(await loadImage(src));
  const info = analyzeLogo(img);
  return { url: drawIcon(img, info, size, 'full', 0.8, bg).toDataURL('image/png'), solid: !!info.bg };   // 네모 로고도 바탕색을 고를 수 없어요
}

// 지금 아이콘을 무엇으로 만들었는지: 로고 버전과 바탕색 ('1793362489644:navy')
// 끝의 숫자는 아이콘 그리는 법의 판 (2: 흰 테두리 없이 꽉 채우기). 올리면 원장님 화면이 열릴 때 아이콘을 새로 만들어요
export const iconSig = (info) => `${info.logo_ver}:${info.app_icon_bg || 'navy'}:2`;

// 원장님 화면이 열릴 때: 로고 아이콘을 쓰는데 아직 없거나 다른 로고로 만든 것이면 지금 로고로 만들어 올려요.
// 만들었으면 머리글의 아이폰 아이콘 주소만 새 버전으로 바꿔요 (화면을 다시 불러오지 않게, 선생님이 하던 일이 끊기지 않게)
export async function syncAppIcon(info) {
  if (!info || info.app_icon_mode === 'default' || !info.logo_url) return '';
  if (info.app_icon && info.app_icon_from === iconSig(info)) return '';
  const icons = await makeAppIcons(info.logo_url, info.app_icon_bg);
  const r = await api('/api/admin/app-icon', { method: 'POST', body: { icons, from: iconSig(info) } });
  headIcons(r.app_icon);
  return r.app_icon;
}

// 아이폰은 홈 화면에 추가할 때 이 머리글의 아이콘을 읽어요 (app.js appMeta 와 같은 주소)
export function headIcons(ver) {
  const q = ver ? `?v=${encodeURIComponent(ver)}` : '';
  const set = (sel, href) => {
    const el = document.querySelector(sel);
    if (el) el.setAttribute('href', href);
  };
  set('link[rel="apple-touch-icon"]', `/media/app-icon/apple-touch-icon.png${q}`);
  set('link[rel="icon"]', `/media/app-icon/icon-192.png${q}`);
}
