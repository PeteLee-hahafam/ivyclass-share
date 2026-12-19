"""받아쓰기 없이 대본 줄 시간 맞추기 (1.9.9)

듣기 평가 만들기에서 대본 줄마다 음원 시간을 맞추는 기본 방법이에요. numpy 만 써서 받아쓰기 모델이 필요 없고
(받아쓰기가 안 되는 PC에서도 돼요) 몇 초면 끝나요.
모의고사 듣기 음원은 스튜디오 녹음이라 말소리가 없는 '조용한 구간'이 또렷해요. 그래서

1. 소리 크기로 음원을 '말 덩어리'로 나눠요 (덩어리 사이가 조용한 구간).
2. 문항이 끝나면 10초쯤 조용해요(긴 쉼). 긴 쉼으로 음원을 '문항 덩어리'로 나누고, 문항마다 대본 길이로
   어림한 시간과 가장 잘 맞게 문항 덩어리를 짝지어요.
3. 문항 안에서는 우리말 안내('2번. 대화를 듣고 ...') 다음에 영어 대화가 나와요. 대본 줄마다 음절 수로
   말하는 시간을 어림하고, 말하는 사람이 바뀔 때 쉬는 길이(0.5~0.9초)를 보고, 말 덩어리를 대본 줄에
   차례대로 가장 잘 맞게 나눠요 (동적 계획법). 말 빠르기는 문항마다 다시 재서 맞춰요.
4. 남자, 여자, 우리말 안내는 목소리 결(멜 스펙트럼)이 달라서, 한 번 맞춘 결과로 문항마다 목소리 평균을 재고
   다시 맞춰요. 'Yes.' 처럼 짧게 받아치는 말이 어느 줄인지 가르는 데 도움이 돼요.
5. 종소리, 전화벨 같은 효과음은 소리 높이가 한결같아서, 자판 치는 소리 같은 잡음은 모든 높이의 소리가 고르게 섞여서
   말과 구별해요 (대본 줄로 세지 않아요).
6. 16~17번처럼 두 번 들려주는 세트는 두 번 모두 맞춰 보고, 처음 들려준 쪽 시간을 써요.
7. 맞춘 결과가 미심쩍은 문항(말하는 시간 어림과 많이 다르거나, 다른 목소리가 섞인 문항)은 알려 줘요.

학평 여섯 회차(2022~2025, 고1~고3, 대본 706줄)를 받아 적은 정답과 견주면 97.7% 줄의 시작과 끝이 0.35초 안으로 맞아요.
틀린 줄은 거의 다 'Sure.', 'Hmm,' 처럼 짧은 맞장구가 앞 사람 줄 끝에 붙은 경우예요 (1.9.11).
"""

import math
import re
import wave

import numpy as np

FPS = 100  # 1초에 100칸 (10ms)
LONG_GAP = 4.0  # 문항 사이 쉼 (초)

# 쉬는 길이 (로그 정규분포: 가운데, 퍼짐). 처음 값이고, 음원마다 다시 재서 맞춰요
GAPS = {
    'turn': (math.log(0.66), 0.28),  # 대본 줄 사이 (말하는 사람이 바뀔 때)
    'intra': (math.log(0.42), 0.60),  # 한 줄 안의 문장 사이
    'q': (math.log(1.15), 0.45),  # 안내와 대화 사이, 효과음 앞뒤
}
EN_RATE = 0.23  # 영어 1음절에 걸리는 말소리 시간 (초)
EN_BASE = 0.17  # 영어 한 문장마다 더 걸리는 시간 ('Yes.' 처럼 짧은 말도 0.4초쯤 걸려요)
KO_RATE = 0.21  # 우리말 안내 1글자
MERGE = 4.0  # 두 줄을 한 덩어리에 넣을 때 (말하는 사람이 바뀌는데 쉼이 안 잡힌 경우, 드물어요)
MERGE_S = 2.0  # 한 줄 안의 두 문장을 한 덩어리에 넣을 때 (문장 사이에 쉬지 않고 이어 말한 경우, 드물어요)
MERGE_SOFT = 0.4  # 'Oh,' 같은 맞장구와 뒷말을 한 덩어리에 넣을 때 (쉬지 않고 이어 말할 때가 많아요)
RATE_K = 30  # 사람마다 말 빠르기를 잴 때, 음절이 이만큼 모일 때까지는 문항 전체 빠르기 쪽으로 당겨요


# ====================================================================== 글자 세기
ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
        'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']


def _num(n):
    n = int(n)
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
    if n < 1000:
        return ONES[n // 100] + ' hundred' + ('' if n % 100 == 0 else ' ' + _num(n % 100))
    if 1100 <= n < 2000 or 2010 <= n < 2100:  # 해 (twenty twenty-five)
        return _num(n // 100) + ' ' + (_num(n % 100) if n % 100 else 'hundred')
    if n < 1000000:
        return _num(n // 1000) + ' thousand' + ('' if n % 1000 == 0 else ' ' + _num(n % 1000))
    return 'many many'


def _word_syl(w):
    w = re.sub(r"'(s|re|ll|ve|d|m)$", '', w.lower())  # here's, you're, I'll 은 소리가 늘지 않아요
    w = w.replace("'", '')
    n = len(re.findall(r'[aeiouy]+', w))
    if n > 1 and w.endswith('e') and not w.endswith(('le', 'ee', 'ye')):
        n -= 1  # 소리 안 나는 e (here, size)
    elif n > 1 and w.endswith('es') and not re.search(r'(s|x|z|ch|sh|c|g)es$', w):
        n -= 1  # takes, games
    elif n > 1 and w.endswith('ed') and not w.endswith(('ted', 'ded')):
        n -= 1  # played
    return max(1, n)


def syllables(text):
    """영어 대사의 음절 수 (어림). 숫자는 읽는 말로, 약자(AI, P.E.)는 글자마다"""
    t = re.sub(r'\[[^\]]*\]', ' ', str(text or '')).replace('’', "'").replace('%', ' percent ')
    t = re.sub(r'\$(\d[\d,]*)', lambda m: m.group(1) + ' dollars', t)
    t = re.sub(r'(\d+)(st|nd|rd|th)\b', lambda m: _num(m.group(1)) + 'th', t)
    t = re.sub(r'\b([ap])\.\s?m\.', 'A M', t, flags=re.I)
    t = re.sub(r'\b([A-Z])\.(?=[A-Z]\.)', r'\1', t)  # P.E. -> PE.
    t = re.sub(r'\d[\d,]*(?:\.\d+)?', lambda m: ' ' + _num(m.group(0).split('.')[0].replace(',', '') or 0) + ' ', t)
    total = 0
    for w in re.findall(r"[A-Za-z][A-Za-z']*", t):
        if w.isupper() and 1 < len(w) <= 4:
            total += sum(3 if c == 'W' else 1 for c in w)
        else:
            total += _word_syl(w)
    return total


def hangul(text):
    """우리말 안내를 읽는 길이 (글자 수 어림). 영어 낱말은 2글자, 숫자는 2글자로"""
    s = str(text or '')
    return len(re.findall('[가-힣]', s)) + 2 * len(re.findall(r'[A-Za-z]+', s)) + 2 * len(re.findall(r'\d+', s))


def _is_fx(text):
    """[Telephone rings.] 처럼 효과음만 적힌 줄"""
    return bool(re.fullmatch(r'\s*\[[^\]]*\]\s*', str(text or '')))


# ====================================================================== 소리 읽기
def _load(path):
    with wave.open(str(path), 'rb') as w:
        sr, ch, sw, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        raw = w.readframes(n)
    if sw != 2:
        raise ValueError('16비트 wav 만 읽어요')
    x = np.frombuffer(raw, dtype='<i2')
    if ch > 1:
        x = x.reshape(-1, ch)[:, 0]
    return x, sr


def _energy(x, sr):
    """10ms 마다 말소리 대역(150~4000Hz) 소리 크기 (dB, 20ms 창). 웅웅거리는 전기 소리나 높은 잡음은 덜 세요"""
    hop, win, nfft = sr // FPS, sr // 50, 512
    n = max(0, (len(x) - win) // hop + 1)
    out = np.full(len(x) // hop, -100.0)
    freqs = np.fft.rfftfreq(nfft, 1.0 / sr)
    band = (freqs >= 150) & (freqs <= 4000)
    han = np.hanning(win).astype(np.float32)
    norm = float((han ** 2).sum()) * nfft / 2
    step = 8000
    for a in range(0, n, step):
        b = min(n, a + step)
        idx = (np.arange(a, b) * hop)[:, None] + np.arange(win)[None, :]
        fr = x[idx].astype(np.float32) / 32768.0 * han
        P = np.abs(np.fft.rfft(fr, nfft)[:, band]) ** 2
        out[a:b] = 10 * np.log10(P.sum(axis=1) / norm + 1e-10)
    return out


def _threshold(e):
    """말소리로 볼 크기. 조용한 바탕보다 7dB 크고, 큰 말소리보다 30dB 작은 쪽"""
    v = e[e > -90]
    if len(v) < 200:
        return -45.0
    return float(min(-30.0, max(-60.0, np.percentile(v, 10) + 7, np.percentile(v, 95) - 30)))


def _runs(sp, merge, minlen, off=0):
    d = np.diff(np.concatenate([[0], sp.astype(np.int8), [0]]))
    st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    out = []
    for s, t in zip(st, en):
        if out and s - out[-1][1] < merge * FPS:
            out[-1][1] = int(t) + off
        else:
            out.append([int(s) + off, int(t) + off])
    return [c for c in out if c[1] - c[0] >= minlen * FPS]


def _chunks(e, thr, merge=0.18, minlen=0.05):
    """말 덩어리 [시작 칸, 끝 칸]. 아주 긴 덩어리(배경 소리가 깔린 대화 같은)는 그 안에서 기준을 높여 한 번 더 나눠요"""
    out = []
    for a, b in _runs(e > thr, merge, minlen):
        if b - a <= 6 * FPS:
            out.append([a, b])
            continue
        seg = e[a:b]
        local = max(thr, float(np.percentile(seg, 15)) + 6.0)
        parts = _runs(seg > local, 0.2, minlen, a)
        if len(parts) < 2:
            out.append([a, b])
            continue
        parts[0][0], parts[-1][1] = a, b  # 처음과 끝은 원래 덩어리대로
        out += parts
    return out


def _pitch(x, sr, chunks, nframes):
    """말 덩어리 안에서 10ms 마다 소리 높이(YIN). (높이 Hz, 떨림 정도: 작을수록 또렷한 음)"""
    hop = sr // FPS
    W, tmax, tmin = int(sr * 0.025), int(sr / 70), int(sr / 500)
    L = W + tmax
    nfft = 1 << (L - 1).bit_length()
    f0 = np.zeros(nframes, np.float32)
    ap = np.ones(nframes, np.float32)
    if not chunks:
        return f0, ap
    idx = np.concatenate([np.arange(a, b) for a, b in chunks])
    taus = np.arange(tmax + 1)
    for b0 in range(0, len(idx), 2000):
        ii = idx[b0:b0 + 2000]
        st = np.clip(ii * hop + hop - W // 2, 0, max(0, len(x) - L - 1))
        fr = x[st[:, None] + np.arange(L)[None, :]].astype(np.float32) / 32768.0
        A = np.fft.rfft(fr[:, :W], nfft)
        B = np.fft.rfft(fr, nfft)
        r = np.fft.irfft(np.conj(A) * B, nfft)[:, :tmax + 1]
        c = np.concatenate([np.zeros((len(fr), 1), np.float32), np.cumsum(fr * fr, axis=1)], axis=1)
        d = c[:, W:W + 1] + (c[:, taus + W] - c[:, taus]) - 2 * r
        cs = np.cumsum(d[:, 1:], axis=1)
        dn = d[:, 1:] * np.arange(1, tmax + 1)[None, :] / (cs + 1e-12)
        seg = dn[:, tmin - 1:tmax - 1]
        loc = np.zeros(seg.shape, bool)
        loc[:, 1:-1] = (seg[:, 1:-1] <= seg[:, :-2]) & (seg[:, 1:-1] <= seg[:, 2:])
        cand = loc & (seg < 0.2)
        first = np.where(cand.any(axis=1), cand.argmax(axis=1), seg.argmin(axis=1))
        rows = np.arange(len(first))
        f0[ii] = sr / (first + tmin)
        ap[ii] = seg[rows, first]
    return f0, ap


def _fx_prob(f0, ap, a, b, flat=0.0):
    """효과음일 가능성 0~1.
    - 종소리, 전화벨: 거의 다 또렷한 음이고 높이가 한결같아요 (말은 높이가 계속 바뀌어요)
    - 자판 치는 소리, 딸깍 소리: 모든 높이의 소리가 고르게 섞인 잡음이에요 (flat: 스펙트럼 평탄도, 말은 0.04 아래)"""
    p = min(1.0, max(0.0, (flat - 0.05) / 0.05))
    if b - a < 3:
        return max(p, 0.5)
    v = ap[a:b] < 0.2
    vf = float(v.mean())
    pair = v[1:] & v[:-1]
    rel = np.abs(np.diff(np.log(np.maximum(f0[a:b], 1.0))))
    stab = float(((rel < 0.006) & pair).sum() / max(1, pair.sum()))
    dur = (b - a) / FPS
    tone = min(1.0, max(0.0, (stab - 0.52) / 0.13)) * min(1.0, max(0.0, (vf - 0.55) / 0.2)) * min(1.0, dur / 0.4)
    return max(p, tone)


def _mel(x, sr, chunks, nm=30):
    """말 덩어리마다 목소리 결(멜 스펙트럼 평균)과 스펙트럼 평탄도. 목소리 결로 남자, 여자, 안내 목소리를 가르고,
    평탄도로 자판 소리 같은 잡음을 알아봐요"""
    nfft, win, hop = 512, int(sr * 0.025), sr // FPS
    edges = np.linspace(2595 * np.log10(1 + 80 / 700), 2595 * np.log10(1 + 7600 / 700), nm + 2)
    hz = 700 * (10 ** (edges / 2595) - 1)
    bins = np.floor((nfft + 1) * hz / sr).astype(int)
    fb = np.zeros((nm, nfft // 2 + 1), np.float32)
    for i in range(nm):
        a, b, c = bins[i], bins[i + 1], bins[i + 2]
        fb[i, a:b] = (np.arange(a, b) - a) / max(1, b - a)
        fb[i, b:c] = (c - np.arange(b, c)) / max(1, c - b)
    lo, hi = int(300 * nfft / sr), min(nfft // 2, int(7500 * nfft / sr))
    han = np.hanning(win).astype(np.float32)
    out = np.zeros((len(chunks), nm), np.float32)
    flat = np.zeros(len(chunks), np.float32)
    for k, (a, b) in enumerate(chunks):
        n = b - a
        if n < 3:
            continue
        st = np.clip((a + np.arange(n)) * hop, 0, max(0, len(x) - win - 1))
        fr = x[st[:, None] + np.arange(win)[None, :]].astype(np.float32) / 32768.0 * han
        P = np.abs(np.fft.rfft(fr, nfft)) ** 2
        M = np.log(P @ fb.T + 1e-8)
        en = M.mean(axis=1)
        keep = en >= np.percentile(en, 40)
        mm = M[keep].mean(axis=0)
        out[k] = mm - mm.mean()
        B = P[:, lo:hi] + 1e-12
        loud = en >= np.median(en)
        fl = np.exp(np.mean(np.log(B[loud]), axis=1)) / np.mean(B[loud], axis=1)
        flat[k] = float(np.median(fl))
    return out, flat


# ====================================================================== 맞추기
def _nll(g, kind, gaps):
    """쉼 길이 g 가 이 종류의 쉼일 때의 비용 (-log 확률). 줄 사이 쉼은 가끔 아주 짧게 받아치기도 해서(Yes.) 꼬리를 넓게 둬요"""
    lg = math.log(max(g, 0.02))
    mu, sd = gaps[kind]
    p = math.exp(-0.5 * ((lg - mu) / sd) ** 2) / sd
    if kind == 'turn':
        p = 0.85 * p + 0.15 * math.exp(-0.5 * ((lg - mu + 0.25) / 0.6) ** 2) / 0.6
    return -math.log(max(p, 1e-12))


class _Item:
    """맞출 항목: 우리말 안내(ko), 영어 대사 한 문장(en), 효과음 줄(fx). 대본 한 줄은 문장 여러 개일 수 있어요"""
    __slots__ = ('kind', 'syl', 'E', 'sd', 'qi', 'li', 'rep', 'unit', 'lab', 'si', 'soft')

    def __init__(self, kind, syl, unit, qi=None, li=None, rep=0, loose=False, lab=None, si=0, soft=False):
        self.kind, self.syl, self.unit, self.qi, self.li, self.rep, self.lab, self.si = kind, syl, unit, qi, li, rep, lab, si
        self.soft = soft  # 앞 조각과 쉬지 않고 이어 말해도 이상하지 않은 경계 ('Oh, you ...' 의 Oh 뒤)
        self.E = 0.0
        if kind == 'en':
            self.sd = _sd(syl)
        elif kind == 'ko':
            self.sd = 0.5 if loose else 0.3
            self.lab = 'KO'
        else:
            self.sd = 0.7

    def expect(self, en_rate, ko_rate):
        if self.kind == 'en':
            self.E = self.syl * en_rate + EN_BASE
        elif self.kind == 'ko':
            self.E = max(0.4, self.syl * ko_rate)
        else:
            self.E = 1.8


def _sd(syl):
    """말하는 시간 어림이 얼마나 빗나갈 수 있는지 (로그 기준). 짧은 말일수록 더 빗나가요"""
    return 0.12 + 0.2 / math.sqrt(max(1, syl))


def _same(a, b):
    import difflib
    x = ' '.join(str(l.get('en') or '') for l in a).lower().split()
    y = ' '.join(str(l.get('en') or '') for l in b).lower().split()
    return bool(x and y) and difflib.SequenceMatcher(None, x, y, autojunk=False).ratio() > 0.8


def _units(qs):
    """문항을 '한 번에 이어서 들리는 단위'로 묶어요. 대본이 같거나, 끝 쪽 문항이 대본 없이 대본 있는 문항 바로 뒤에 오면
    (16~17번 세트) 한 단위로 두 번 들려줘요"""
    units = []
    n = len(qs)
    for qi, q in enumerate(qs):
        lines = [l for l in (q.get('script') or []) if str(l.get('en') or '').strip()]
        prev = units[-1] if units else None
        if prev and prev['lines'] and len(prev['qis']) < 4 and ((lines and _same(lines, prev['lines'])) or (not lines and qi >= n - 3)):
            prev['qis'].append(qi)
            prev['set'] = True
            continue
        units.append({'qis': [qi], 'lines': lines, 'set': False})
    return units


def _spk(l):
    s = re.sub(r'[^A-Za-z가-힣]', '', str(l.get('sp') or ''))
    return s[:12].upper() or None


ABBR = {'mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'vs', 'etc', 'prof', 'mt'}


def _sentences(en):
    """대사 한 줄을 문장으로 나눠요 ('Yes. They allow ...' -> 'Yes.', 'They allow ...'). [Pause] 에서도 나눠요"""
    t = re.sub(r'\[[^\]]*\]', ' | ', str(en or ''))
    out, cur = [], ''
    for tok in re.split(r'(\s+)', t):
        if tok == '|':
            if cur.strip():
                out.append(cur.strip())
            cur = ''
            continue
        cur += tok
        w = tok.strip()
        if w and re.search(r'[.?!]["”’\')]*$', w):
            base = re.sub(r'[^A-Za-z]', '', w).lower()
            if base in ABBR or re.fullmatch(r'([A-Za-z]\.)+', w) or re.fullmatch(r'[ap]\.m\.', w.lower()):
                continue
            out.append(cur.strip())
            cur = ''
    if cur.strip():
        out.append(cur.strip())
    out = [s for s in out if syllables(s) > 0]
    return out or [str(en or '')]


INTERJ = re.compile(r"^((?:oh|well|hmm+|yes|yeah|no|nope|okay|ok|sure|right|wow|um+|uh+|alright|all right|great|hey|hi|hello|thanks|ah|so|"
                    r"actually|look|wait|really|of course|good|perfect|awesome|cool|fine|gosh|oops|aha)[,!]+)\s+(\S.*)$", re.I)


def _pieces(en):
    """대사 한 줄을 맞출 조각으로: 문장마다, 그리고 문장 앞 맞장구('Oh,', 'Well,', 'Yes,')는 따로 (그 뒤에 쉬는 때가 많아요).
    [(글, 앞 경계가 느슨한지)]"""
    out = []
    for s in _sentences(en):
        m = INTERJ.match(s)
        if m and syllables(m.group(2)) > 0:
            out.append((m.group(1), False))
            out.append((m.group(2), True))
        else:
            out.append((s, False))
    return out


_CLOCK_SENTENCE_END = re.compile(
    r"\b[ap]\.m\.\s+(?=(?:Please|You|If|We|I|It|They|He|She|There)\b)"
)


def _sentence_slots(en):
    """Return browser string ranges and the sentence owned by each acoustic piece."""
    text = str(en or '')
    rows, owners = [], []
    cursor = 0
    for sentence in _sentences(text):
        start = text.find(sentence, cursor)
        pieces = _pieces(sentence)
        if start < 0 or not syllables(sentence):
            owners.extend([None] * len(pieces))
            continue
        cursor = start + len(sentence)
        slot = len(rows)
        boundaries = [0, *(m.end() for m in _CLOCK_SENTENCE_END.finditer(sentence)), len(sentence)]
        for left, right in zip(boundaries, boundaries[1:]):
            a = start + left
            b = start + right
            while a < b and text[a].isspace():
                a += 1
            while b > a and text[b - 1].isspace():
                b -= 1
            if a < b:
                rows.append({'a': len(text[:a].encode('utf-16-le')) // 2,
                             'b': len(text[:b].encode('utf-16-le')) // 2})
        # The existing aligner treats these clock boundaries as one piece. Keep
        # both text ranges available and wait for independent evidence of timing.
        owners.extend([slot if len(rows) == slot + 1 else None] * len(pieces))
    return rows, owners


def _apply_sentence_candidates(line, candidates):
    """Refresh only provisional times, keeping saved sentence positions and verified clips."""
    if not line.get('s'):
        line['s'] = [dict(row) for row in candidates]
        return
    times = {(row['a'], row['b']): row['t'] for row in candidates if 't' in row}
    for row in line['s']:
        if row.get('v') and row.get('t'):
            continue
        timing = times.get((row['a'], row['b']))
        if timing is None:
            row.pop('t', None)
        else:
            row['t'] = list(timing)


def _sentence_candidates(group, chunks, items, path):
    layouts = {(unit, li): _sentence_slots(line.get('en'))
               for unit, details in group for li, line in enumerate(details['lines'])
               if not _is_fx(line.get('en'))}
    seen, blocked = {}, set()
    repeated = set()
    for i, m, a, b in path:
        parts = items[i:i + m]
        keys = []
        for item in parts:
            if item.kind != 'en':
                continue
            if item.rep:
                repeated.add(item.unit)
                continue
            _, owners = layouts[item.unit, item.li]
            if owners[item.si] is not None:
                keys.append(((item.unit, item.li, owners[item.si]), item.si))
        distinct = {key for key, _ in keys}
        if len(distinct) != 1 or len(keys) != len(parts):
            blocked.update(distinct)
            continue
        key = next(iter(distinct))
        prev = seen.setdefault(key, [chunks[a].s, chunks[b - 1].e, set()])
        prev[0] = min(prev[0], chunks[a].s)
        prev[1] = max(prev[1], chunks[b - 1].e)
        prev[2].update(piece for _, piece in keys)
    for (unit, li), (rows, owners) in layouts.items():
        for index, row in enumerate(rows):
            key = unit, li, index
            timing = seen.get(key)
            need = {piece for piece, owner in enumerate(owners) if owner == index}
            if key not in blocked and timing and timing[2] == need:
                start, end = round(timing[0], 2), round(timing[1], 2)
                if 0 <= start < end:
                    row['t'] = [start, end]
    return {key: rows for key, (rows, _) in layouts.items()}, repeated


def _unit_items(u, ui, qs, reps):
    q0 = qs[u['qis'][0]]
    if u['set']:
        its = [_Item('ko', 24, ui, loose=True)]  # '16번부터 17번까지는 두 번 들려줍니다. 16번과 17번 다음을 듣고...'
    else:
        its = [_Item('ko', hangul(q0.get('ask')) + 3, ui)]  # 'N번' + 발문
    for r in range(reps):
        if r:
            its.append(_Item('ko', 9, ui, loose=True))  # '다시 한 번 듣겠습니다'
        for li, l in enumerate(u['lines']):
            if _is_fx(l.get('en')):
                its.append(_Item('fx', 0, ui, qi=u['qis'][0], li=li, rep=r))
            else:
                for si, (s, soft) in enumerate(_pieces(l.get('en'))):
                    its.append(_Item('en', syllables(s), ui, qi=u['qis'][0], li=li, rep=r, lab=_spk(l), si=si, soft=soft))
    return its


class _Chunk:
    __slots__ = ('a', 'b', 's', 'e', 'd', 'fx', 'gap', 'k')

    def __init__(self, a, b, fx, gap, k):
        self.a, self.b, self.fx, self.gap, self.k = a, b, fx, gap, k
        self.s, self.e, self.d = a / FPS, b / FPS, (b - a) / FPS


def _junk_cost(c):
    return (1.0 - c.fx) * (1.5 + 2.0 * c.d) + 0.2


def _bkind(a, b):
    """두 항목 사이 쉼의 종류: 같은 줄의 문장 사이(intra), 대사 줄 사이(turn), 안내나 효과음 앞뒤(q)"""
    if a.kind == 'en' and b.kind == 'en' and a.rep == b.rep:
        if (a.unit, a.li) == (b.unit, b.li) or (a.unit == b.unit and a.lab and a.lab == b.lab):
            return 'intra'  # 같은 줄, 또는 같은 사람이 이어서 말하는 줄
        return 'turn'
    return 'q'


def _dp(chs, items, pre_free, post_free, gaps, lc=None):
    """말 덩어리(chs)를 대본 항목(items)에 차례로 나눠요. lc: 덩어리마다 {목소리: 비용}.
    (비용, [(항목 시작 번호, 항목 수, 덩어리 a, b)])"""
    K, M = len(chs), len(items)
    INF = float('inf')
    intra = [0.0] + [_nll(chs[k].gap, 'intra', gaps) for k in range(1, K)]
    jc = [_junk_cost(c) for c in chs]
    sfxpen = [c.fx * (1.5 + 2.0 * c.d) for c in chs]
    dp = [[[INF, INF] for _ in range(K + 1)] for _ in range(M + 1)]
    bp = [[[None, None] for _ in range(K + 1)] for _ in range(M + 1)]
    dp[0][0][1] = 0.0
    for i in range(M + 1):
        for k in range(K + 1):
            for f in (0, 1):
                c0 = dp[i][k][f]
                if c0 == INF:
                    continue
                if k < K:  # 덩어리 k 는 대본 밖 (효과음, 안내 방송)
                    if (i == 0 and pre_free) or (i == M and post_free):
                        cj = 0.0
                    elif 0 < i < M and items[i - 1].kind == 'ko' and items[i].kind != 'ko':
                        cj = 0.5 * jc[k]  # 안내 다음, 대화 앞 (전화벨, 문 여는 소리 같은 효과음 자리)
                    else:
                        cj = jc[k]
                    if c0 + cj < dp[i][k + 1][1]:
                        dp[i][k + 1][1] = c0 + cj
                        bp[i][k + 1][1] = (i, k, f, 0)
                if i == M or k == K:
                    continue
                # 앞 항목과의 쉼 (사이에 효과음이 끼어 있어도 바로 앞 쉼으로 봐요)
                cb = _nll(chs[k].gap, _bkind(items[i - 1], items[i]), gaps) if i > 0 else 0.0
                cross = 0
                mcost = 0.0
                for m in range(1, 11):
                    if i + m > M:
                        break
                    grp = items[i:i + m]
                    if m > 1:
                        p, x = grp[-2], grp[-1]
                        if x.kind != 'en' or grp[0].kind != 'en' or x.rep != grp[0].rep:
                            break
                        if (p.unit, p.li) != (x.unit, x.li):
                            cross += 1
                            mcost += MERGE
                        else:
                            mcost += MERGE_SOFT if x.soft else MERGE_S
                        if cross > 1:
                            break
                    E = sum(x.E for x in grp)
                    sd = grp[0].sd if m == 1 else _sd(sum(x.syl for x in grp))
                    fxk = grp[0].kind == 'fx'
                    labs = {x.lab for x in grp if x.lab}
                    D = 0.0
                    inner = 0.0
                    pen = 0.0
                    base = c0 + cb + mcost
                    for k2 in range(k + 1, K + 1):
                        ch = chs[k2 - 1]
                        D += ch.d
                        if k2 - 1 > k:
                            inner += intra[k2 - 1]
                        if fxk:
                            pen += (1.0 - ch.fx)
                        else:
                            pen += sfxpen[k2 - 1]
                            if lc is not None and labs:
                                pen += min(lc[k2 - 1].get(x, 0.0) for x in labs)
                        z = math.log(D / E) / sd
                        cost = base + 0.5 * z * z + inner + pen
                        if cost < dp[i + m][k2][0]:
                            dp[i + m][k2][0] = cost
                            bp[i + m][k2][0] = (i, k, f, m)
                        if D > 3.0 * E + 2.0:
                            break
    best = min(dp[M][K])
    if best == INF:
        return INF, []
    f = 0 if dp[M][K][0] <= dp[M][K][1] else 1
    i, k = M, K
    path = []
    while i > 0 or k > 0:
        pi, pk, pf, m = bp[i][k][f]
        if m:
            path.append((pi, m, pk, k))
        i, k, f = pi, pk, pf
    path.reverse()
    return best, path


def _split(chs, a, b, weights, e):
    """여러 줄이 한 덩어리에 들어갔을 때: 말소리 시간을 줄 길이대로 나누고, 그 근처에서 가장 조용한 때로 경계를 잡아요"""
    spans = [(chs[k].a, chs[k].b) for k in range(a, b)]
    total = sum(y - x for x, y in spans)
    cuts = []
    acc = 0.0
    for w in weights[:-1]:
        acc += w / sum(weights)
        target = acc * total
        run = 0
        pos = spans[-1][1]
        for x, y in spans:
            if run + (y - x) >= target:
                pos = int(x + (target - run))
                break
            run += y - x
        lo, hi = max(spans[0][0] + 5, pos - 30), min(spans[-1][1] - 5, pos + 30)
        if hi > lo:
            pos = int(lo + np.argmin(e[lo:hi]))
        cuts.append(pos)
    edges = [spans[0][0]] + cuts + [spans[-1][1]]
    return [(edges[j], edges[j + 1]) for j in range(len(weights))]


def _lines_of(items):
    return {(x.unit, x.li) for x in items}


def _fit_gaps(results):
    """맞춘 결과에서 줄 사이 쉼과 한 줄 안 쉼을 다시 재요 (음원마다 조금씩 달라서)"""
    turn, intra = [], []
    for chs, items, path in results:
        prev = None
        for (i, m, a, b) in path:
            its = items[i:i + m]
            if its[0].kind == 'en':
                intra += [chs[k].gap for k in range(a + 1, b)]
            if prev is not None and prev[1] == a:
                kind = _bkind(items[prev[0]], its[0])
                if kind == 'turn':
                    turn.append(chs[a].gap)
                elif kind == 'intra':
                    intra.append(chs[a].gap)
            prev = (i + m - 1, b)
    g = dict(GAPS)
    if len(turn) >= 15:
        lt = np.log(np.maximum(turn, 0.02))
        g['turn'] = (float(np.median(lt)), float(min(0.45, max(0.25, 1.4826 * np.median(np.abs(lt - np.median(lt)))))))
    if len(intra) >= 15:
        li = np.log(np.maximum(intra, 0.02))
        g['intra'] = (float(np.median(li)), float(min(0.8, max(0.4, 1.4826 * np.median(np.abs(li - np.median(li)))))))
    return g


def _rate(items, path, chs):
    """이 문항의 영어 말 빠르기 (1음절에 몇 초)와 사람마다 빠르기 {목소리: 빠르기}"""
    d = s = n = 0
    per = {}
    for (i, m, a, b) in path:
        its = items[i:i + m]
        if its[0].kind == 'en' and len(_lines_of(its)) == 1:
            dd = sum(chs[k].d for k in range(a, b)) - EN_BASE * m
            ss = sum(x.syl for x in its)
            d, s, n = d + dd, s + ss, n + 1
            if its[0].lab:
                acc = per.setdefault(its[0].lab, [0.0, 0])
                acc[0] += dd
                acc[1] += ss
    if n < 2 or s < 8:
        return None, {}
    r = d / s
    return r, {lab: min(0.42, max(0.15, (dd + RATE_K * r) / (ss + RATE_K))) for lab, (dd, ss) in per.items()}


SPK = 5.0  # 목소리가 다른 줄에 덩어리를 넣을 때 비용 (여섯 회차로 견줘 보고 정했어요)
SPK_FULL = 0.5  # 이 길이(초)보다 짧은 덩어리는 목소리를 덜 믿어요
SPK_POW = 1.0
REFIT = True  # 한 번 맞춘 뒤 쉼 길이 분포를 이 음원에 맞게 다시 재요


def _centroids(chs, items, path, F, S):
    """맞춘 결과로 이 문항의 목소리(남자, 여자 ...)마다 평균 결을 재요"""
    acc = {}
    for (i, m, a, b) in path:
        its = items[i:i + m]
        labs = {x.lab for x in its}
        if its[0].kind != 'en' or len(labs) != 1 or None in labs:
            continue
        lab = its[0].lab
        for k in range(a, b):
            if chs[k].d >= 0.3 and chs[k].fx < 0.5:
                acc.setdefault(lab, []).append(F[chs[k].k])
    return {lab: np.mean(v, axis=0) for lab, v in acc.items() if len(v) >= 2}


def _label_costs(chs, F, S, C):
    """덩어리마다 목소리별 비용: 가장 가까운 목소리보다 얼마나 먼지 (짧은 덩어리는 덜 믿어요)"""
    if len(C) < 2:
        return None
    out = []
    labs = list(C)
    M = np.stack([C[l] for l in labs])
    for c in chs:
        if c.fx >= 0.5 or c.d < 0.15:
            out.append({})
            continue
        d = (((F[c.k][None, :] - M) / S[None, :]) ** 2).mean(axis=1)
        w = SPK * min(1.0, c.d / SPK_FULL) ** SPK_POW
        dm = float(d.min())
        out.append({l: w * (float(d[j]) - dm) for j, l in enumerate(labs)})
    return out


def _fit_group(chs, units, qs, pre_free, post_free, gaps, ko_rate, en_rate0, spk=None):
    """한 문항 덩어리 안에서 맞추기. 말 빠르기와 목소리를 재서 몇 번 다시 맞춰요"""
    best = None
    has_set = any(u['set'] for _, u in units)
    for reps_try in ([2, 1] if has_set else [1]):
        items = []
        for ui, u in units:
            items += _unit_items(u, ui, qs, reps_try if u['set'] else 1)
        rate = en_rate0
        lrates = {}
        C = dict(spk['C']) if spk else {}
        lc = None
        cost, path, last = float('inf'), [], None
        for it_n in range(5):
            for it in items:
                it.expect(lrates.get(it.lab, rate), ko_rate)
            if spk:
                lc = _label_costs(chs, spk['F'], spk['S'], C)
            cost, path = _dp(chs, items, pre_free, post_free or has_set, gaps, lc)
            if cost == float('inf'):
                break
            r2, l2 = _rate(items, path, chs)
            changed = path != last
            last = path
            if spk:
                C2 = _centroids(chs, items, path, spk['F'], spk['S'])
                C = dict(spk['C'])
                C.update(C2)
            if r2:
                r2 = min(0.42, max(0.15, r2))
            if (not r2 or abs(r2 - rate) / rate < 0.02) and not changed:
                break
            if r2:
                rate = r2
                lrates = l2
        if cost < float('inf'):
            res = (cost, items, path, rate, C)
            if best is None:
                best = res
            if reps_try == 2:  # 두 번 들려주는 세트는 두 번 다 맞으면 그걸로
                break
    return best


def _map_blocks(blocks, units, qs, en_rate, ko_rate):
    """긴 쉼으로 나눈 문항 덩어리(blocks)에 단위(units)를 차례로 짝지어요"""
    B, U = len(blocks), len(units)
    D = [b['speech'] for b in blocks]
    E = []
    for u in units:
        if not u['lines']:
            E.append(None)
            continue
        en = sum(syllables(s) * en_rate + EN_BASE for l in u['lines'] if not _is_fx(l.get('en')) for s in _sentences(l.get('en')))
        e = (hangul(qs[u['qis'][0]].get('ask')) + 3) * ko_rate + en
        if u['set']:
            e = 24 * ko_rate + 2 * en + 9 * ko_rate
        E.append(e)
    INF = float('inf')
    dp = [[INF] * (B + 1) for _ in range(U + 1)]
    bp = [[None] * (B + 1) for _ in range(U + 1)]
    dp[0][0] = 0.0
    for u in range(U + 1):
        for b in range(B + 1):
            c0 = dp[u][b]
            if c0 == INF:
                continue
            if b < B:  # 문항이 아닌 덩어리 (처음 안내, 끝 안내, 세트 뒤 발문)
                cj = 0.0 if u in (0, U) else 1.0 + 0.4 * D[b]
                if c0 + cj < dp[u][b + 1]:
                    dp[u][b + 1] = c0 + cj
                    bp[u][b + 1] = (u, b, 0, 0)
            if u == U:
                continue
            for g in (1, 2, 3):
                if u + g > U:
                    break
                for h in (1, 2, 3):
                    if b + h > B:
                        break
                    dsum = sum(D[b:b + h])
                    es = [E[x] for x in range(u, u + g)]
                    if any(x is None for x in es):
                        cost = 0.5 if 3 <= dsum <= 240 else 6.0
                        if any(x is not None for x in es):
                            cost += 4.0
                    else:
                        z = math.log(max(dsum, 0.5) / sum(es))
                        if z > 0 and (u == 0 or u + g == U or units[u + g - 1]['set']):
                            z = max(0.0, z - 1.5) if u == 0 else max(0.0, z - 0.7)  # 처음 안내, 끝 안내가 붙어 있어도 돼요
                        cost = 0.5 * (z / 0.25) ** 2
                    cost += 4.0 * (g - 1) + 3.0 * (h - 1)
                    if c0 + cost < dp[u + g][b + h]:
                        dp[u + g][b + h] = c0 + cost
                        bp[u + g][b + h] = (u, b, g, h)
    if dp[U][B] == INF:
        return INF, []
    out = []
    u, b = U, B
    while u > 0 or b > 0:
        pu, pb, g, h = bp[u][b]
        if g:
            out.append((pu, g, pb, h))
        u, b = pu, pb
    out.reverse()
    return dp[U][B], out


def _quality(qs, fits, spk):
    """문항마다 맞춘 결과가 믿을 만한지 봐요: 말하는 시간 어림과 얼마나 맞는지, 두 줄을 한 덩어리로 나눈 곳,
    목소리가 다른 사람 줄에 들어간 덩어리. {문항 번호: 문제 이유}"""
    bad = {}
    for grp, sub, fit in fits:
        _, items, path, rate, C = fit
        lc = _label_costs(sub, spk['F'], spk['S'], C) if spk else None
        for ui, u in grp:
            rs, cross, odd, total = [], 0, 0.0, 0.0
            for (i, m, a, b) in path:
                its = items[i:i + m]
                if its[0].unit != ui or its[0].kind != 'en' or its[0].rep != 0:
                    continue
                D = sum(sub[k].d for k in range(a, b))
                rs.append(abs(math.log(D / sum(x.E for x in its))))
                if len(_lines_of(its)) > 1:
                    cross += 1
                labs = {x.lab for x in its if x.lab}
                for k in range(a, b):
                    total += sub[k].d
                    if lc and labs and min(lc[k].get(x, 0.0) for x in labs) > 1.5:
                        odd += sub[k].d
            why = []
            if not rs:
                why.append('시간 못 찾음')
            else:
                if float(np.median(rs)) > 0.17:
                    why.append('길이 차이')
                if cross >= 2:
                    why.append('줄 경계')
                if total and odd / total > 0.2:
                    why.append('목소리')
            if why:
                for qi in u['qis']:
                    bad[qs[qi].get('no')] = ', '.join(why)
    return bad


def _write(qs, fits, e):
    """맞춘 결과를 대본 줄 't' 와 문항 'seg' 로 써요 (두 번 들려주면 처음 쪽)"""
    for grp, sub, fit in fits:
        _, items, path, rate, _ = fit
        sentences, repeated = _sentence_candidates(grp, sub, items, path)
        spans = {}

        def put(unit, li, fa, fb):
            t = spans.setdefault(unit, {}).setdefault('lines', {}).get(li)
            spans[unit]['lines'][li] = [min(t[0], fa), max(t[1], fb)] if t else [fa, fb]

        for (i, m, a, b) in path:
            its = items[i:i + m]
            if its[0].kind == 'ko':
                spans.setdefault(its[0].unit, {}).setdefault('ko', sub[b - 1].e)  # 첫 안내가 끝난 때
                continue
            if its[0].rep != 0:
                continue
            keys = []
            for x in its:
                if not keys or keys[-1][0] != (x.unit, x.li):
                    keys.append([(x.unit, x.li), 0.0])
                keys[-1][1] += x.E
            parts = [(sub[a].a, sub[b - 1].b)] if len(keys) == 1 else _split(sub, a, b, [w for _, w in keys], e)
            for ((unit, li), _), (fa, fb) in zip(keys, parts):
                put(unit, li, fa / FPS, fb / FPS)
        used = set()
        for (i, m, a, b) in path:
            used.update(range(a, b))
        junk = [sub[k] for k in range(len(sub)) if k not in used]
        for ui, u in grp:
            sp = spans.get(ui, {})
            got = sp.get('lines') or {}
            if not got:
                continue
            ts = [got.get(li) for li in range(len(u['lines']))]
            out = []
            for li, t in enumerate(ts):
                if not t:
                    out.append(None)
                    continue
                s0, s1 = t[0] - 0.08, t[1] + 0.12  # 앞뒤로 조금 여유 (옆 줄과 겹치지 않게)
                prev = next((ts[j] for j in range(li - 1, -1, -1) if ts[j]), None)
                nxt = next((ts[j] for j in range(li + 1, len(ts)) if ts[j]), None)
                if prev:
                    s0 = max(s0, (prev[1] + t[0]) / 2)
                if nxt:
                    s1 = min(s1, (t[1] + nxt[0]) / 2)
                out.append([round(max(0.0, s0), 2), round(s1, 2)])
            first = next(t for t in ts if t)
            last = next(t for t in reversed(ts) if t)
            ko_end = sp.get('ko')
            seg0 = first[0] - 0.6
            before = [c for c in junk if (ko_end is None or c.s >= ko_end) and c.e <= first[0] + 0.01 and first[0] - c.e < 3.0 and c.fx >= 0.3]
            if before:  # 대화 앞 효과음(전화벨 같은)은 문항 듣기에 넣어요
                seg0 = min(seg0, before[0].s - 0.3)
            if ko_end is not None:
                seg0 = max(seg0, ko_end + 0.1)
            seg1 = last[1] + 0.6
            after = [c for c in junk if c.s >= last[1] - 0.01]
            if after:  # 끝 종소리 전까지
                seg1 = min(seg1, after[0].s - 0.05)
            for qi in u['qis']:
                q = qs[qi]
                for li, l in enumerate(q.get('script') or []):
                    if li < len(out) and out[li] and (l is u['lines'][li] or _same([l], [u['lines'][li]])):
                        l['t'] = out[li]
                        # Fuzzy matching keeps the legacy line time, but exact
                        # text is required before sharing sentence offsets.
                        rows = sentences.get((ui, li))
                        if rows and l.get('en') == u['lines'][li].get('en'):
                            _apply_sentence_candidates(l, rows)
                q['seg'] = [round(max(0.0, seg0), 2), round(max(seg1, seg0 + 1), 2)]
                source = qs[u['qis'][0]]
                if (ui in repeated and source.get('no') == 16 and q.get('no') == 17
                        and not q.get('script') and not q.get('from')):
                    q['from'] = 16


def align(wav, qs, log=None):
    """qs 의 대본 줄마다 't' 와 문항 'seg' 를 채워요. 결과 요약 dict 를 돌려줘요"""
    x, sr = _load(wav)
    e = _energy(x, sr)
    thr = _threshold(e)
    raw = _chunks(e, thr)
    f0, ap = _pitch(x, sr, raw, len(e))
    F, flat = _mel(x, sr, raw)
    del x
    chs = [_Chunk(a, b, _fx_prob(f0, ap, a, b, float(flat[k])), (a - raw[k - 1][1]) / FPS if k else 99.0, k) for k, (a, b) in enumerate(raw)]
    units = _units(qs)
    summary = {'method': 'gap', 'lines': sum(len(q.get('script') or []) for q in qs), 'timed': 0,
               'qs': sum(1 for q in qs if q.get('script')), 'qs_timed': 0, 'rate': None}
    if not chs or not any(u['lines'] for u in units):
        return summary
    # 긴 쉼으로 문항 덩어리 나누기 (덩어리가 단위보다 적으면 기준을 낮춰요)
    best_map = None
    for long_gap in (LONG_GAP, 3.0, 2.4):
        blocks = []
        start = 0
        for k in range(1, len(chs) + 1):
            if k == len(chs) or chs[k].gap >= long_gap:
                blocks.append({'a': start, 'b': k, 'speech': sum(c.d for c in chs[start:k] if c.fx < 0.5)})
                start = k
        if len(blocks) < len(units) and long_gap > 2.4:
            continue
        for rate in (0.19, 0.21, 0.23, 0.25, 0.28):
            cost, mp = _map_blocks(blocks, units, qs, rate, KO_RATE)
            if mp and (best_map is None or cost < best_map[0]):
                best_map = (cost, mp, blocks)
        if best_map:
            break
    if not best_map:
        return summary
    _, mp, blocks = best_map
    groups = []
    for (u, g, b, h) in mp:
        grp = [(ui, units[ui]) for ui in range(u, u + g) if units[ui]['lines']]
        if grp:
            groups.append((grp, chs[blocks[b]['a']:blocks[b + h - 1]['b']], u == 0, u + g == len(units)))
    good = np.array([c.fx < 0.5 and c.d >= 0.3 for c in chs])
    S = (F[good].std(axis=0) if good.sum() > 10 else np.ones(F.shape[1], np.float32)) + 0.3
    gaps, ko_rate, en_rate = dict(GAPS), KO_RATE, EN_RATE
    fits = []
    spk = None
    for rnd in range(2):
        fits = []
        for grp, sub, pre, post in groups:
            fit = _fit_group(sub, grp, qs, pre, post, gaps, ko_rate, en_rate, spk)
            if fit:
                fits.append((grp, sub, fit))
        if rnd == 1 or not fits:
            break
        # 1차 결과로 쉼, 말 빠르기, 안내 목소리를 다시 재요
        results = [(sub, fit[1], fit[2]) for _, sub, fit in fits]
        gaps = _fit_gaps(results) if REFIT else dict(GAPS)
        en_rate = float(np.median([fit[3] for _, _, fit in fits]))
        kr, kv = [], []
        for sub, items, path in results:
            for (i, m, a, b) in path:
                it = items[i]
                if it.kind == 'ko' and it.sd < 0.4 and it.syl >= 10:
                    kr.append(sum(sub[k].d for k in range(a, b)) / it.syl)
                if it.kind == 'ko':
                    kv += [F[sub[k].k] for k in range(a, b) if sub[k].d >= 0.3 and sub[k].fx < 0.5]
        if len(kr) >= 3:
            ko_rate = min(0.3, max(0.15, float(np.median(kr))))
        if len(kv) >= 4:
            spk = {'F': F, 'S': S, 'C': {'KO': np.median(np.stack(kv), axis=0)}}
    _write(qs, fits, e)
    done = {qi for grp, _, _ in fits for _, u in grp for qi in u['qis']}
    summary['check'] = _quality(qs, fits, spk)
    for u in units:
        if u['lines'] and not any(qi in done for qi in u['qis']):
            for qi in u['qis']:
                summary['check'][qs[qi].get('no')] = '시간 못 찾음'
    summary['timed'] = sum(1 for q in qs for l in (q.get('script') or []) if l.get('t'))
    summary['qs_timed'] = sum(1 for q in qs if q.get('script') and q.get('seg'))
    summary['rate'] = round(float(np.median([fit[3] for _, _, fit in fits])), 3) if fits else None
    return summary
