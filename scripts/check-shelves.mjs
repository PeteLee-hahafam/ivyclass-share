// 아이비 보카 자료 칸 (voca/shelves.js)과 엑셀 칸 짐작 (voca/excel.js): 11/25 자료 넣기 개편
import assert from 'node:assert/strict';
import { SHELVES, SHELF, ASK, shelfOf, shelfName, metaName, metaLine, parseSentLines, parseLines } from '../public/assets/voca/shelves.js';
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { guessCols, toLines, isSheet, isOldXls, readSheet, sheetRows, sharedStrings, parseCsv, cellText, MAX_ROWS, openZip } from '../public/assets/voca/excel.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

// 칸마다 묻는 것은 ASK 에 있어야 해요
for (const s of SHELVES) for (const k of s.ask || []) eq(!!ASK[k], true, `${s.id} 의 ${k}`);
eq(SHELVES.map((s) => s.id), ['ivy', 'tbw', 'tbs', 'school', 'mock', 'syn', 'wr', 'etc'], '칸 차례');

// 세트의 칸: 넣을 때 정한 칸 → 출처로 짐작
eq(shelfOf({ id: 'mine-1', kind: 'mine', shelf: 'tbw' }), 'tbw', '정한 칸');
eq(shelfOf({ id: 'mine-2', kind: 'mine', shelf: 'zzz' }), 'etc', '모르는 칸은 기타');
eq(shelfOf({ id: 'mine-3', kind: 'mine' }), 'etc', '칸 없이 직접 넣은 옛 세트');
eq(shelfOf({ id: 'mock-1', kind: 'mock' }), 'mock', '모의고사 단어');
eq(shelfOf({ id: 'cc-19915248', kind: 'cc' }), 'ivy', '2.0 세트 번호는 아이비 보카');
eq(shelfOf({ id: 'cc-123', kind: 'cc' }), 'cc', '나머지 클래스카드는 옛 자료');
eq(shelfOf(null), 'etc', '빈 세트');
eq(shelfName('cc'), '클래스카드 옛 자료', '옛 자료 이름');
eq(shelfName('syn'), '구문책 문장', '칸 이름');

// 기본 이름
eq(metaName('tbw', { grade: '중2', pub: '동아(윤정미)', unit: '5과' }, ''), '중2 동아(윤정미) 5과', '교과서 단어 이름');
eq(metaName('school', { school: '송산중', grade: '중2', exam: '2학기 기말' }, '문장'), '송산중 중2 2학기 기말 문장', '학교 시험 이름');
eq(metaName('tbw', {}, ''), '교과서 단어', '적은 것이 없으면 칸 이름');
eq(metaName('school', { grade: ' ' }, '단어'), '학교 시험 문장 단어', '둘 다 받는 칸은 무엇인지 붙여요');
eq(metaLine({ meta: { unit: '5과', grade: '중2' } }), '중2 · 5과', '목록 한 줄 (ASK 차례)');
eq(metaLine({}), '', '칸 정보 없음');

// 문장 줄 읽기
const S = parseSentLines('Tom and Sora are in the same class.\t톰과 소라는 같은 반이다.\n\nThey like to play soccer after school.\n그들은 방과 후에 축구하는 것을 좋아한다.\n3. What do you want to be?\nWhat do you want to be?\n안녕\n오늘은 비\nHi.');
eq(S.map((x) => x.en), ['Tom and Sora are in the same class.', 'They like to play soccer after school.', 'What do you want to be?', 'Hi.'], '문장 (번호 떼고, 겹친 것 빼고)');
eq(S.map((x) => [x.ko, x.alt || []]), [['톰과 소라는 같은 반이다.', []], ['그들은 방과 후에 축구하는 것을 좋아한다.', []], ['안녕', ['오늘은 비']], ['', []]], '해석 (탭, 아래 줄. 겹친 문장 뒤의 해석은 빈 칸을 채우고 다른 것은 alt)');

// 엑셀 칸 짐작
const rows = [['번호', '단어', '뜻'], ['1', 'allocate', '배분하다'], ['2', 'scarcity', '부족'], ['3', 'according to', '~에 따르면']];
const c = guessCols(rows);
eq([c.en, c.ko, c.head, c.n], [1, 2, 1, 3], '영어 칸, 뜻 칸, 머리줄');
eq(toLines(rows, c), 'allocate\t배분하다\nscarcity\t부족\naccording to\t~에 따르면', '탭 줄로');
eq(toLines(rows, { ...c, ko: -1 }), 'allocate\nscarcity\naccording to', '뜻 칸 없음');
const c2 = guessCols([['뜻', 'Word'], ['사과', 'apple'], ['바나나', 'banana']]);
eq([c2.en, c2.ko, c2.head], [1, 0, 1], '뜻 칸이 앞에 있어도, 머리줄이 Word 여도 알아봐요');
const c3 = guessCols([['apple', '사과'], ['banana', '바나나']]);
eq([c3.en, c3.ko, c3.head], [0, 1, 0], '머리줄 없는 표');
eq([isSheet({ name: 'a.XLSX' }), isSheet({ name: 'a.csv' }), isSheet({ name: 'a.pdf' }), isSheet({ name: 'a.xls' }), isOldXls({ name: 'a.xls' })], [true, true, false, false, true], '엑셀 파일 (옛 xls 는 따로 알려요)');

// GPT PR623: 칸 안 줄바꿈은 띄어쓰기로, 짝이 깨지지 않게
eq(cellText('We can\nwork together.'), 'We can work together.', '칸 안 줄바꿈');
const nl = toLines([['We can\nwork together.', '우리는\n함께 일할 수 있다.']], { en: 0, ko: 1, head: 0 });
eq(parseSentLines(nl).map((x) => [x.en, x.ko]), [['We can work together.', '우리는 함께 일할 수 있다.']], '엑셀 줄바꿈 칸 → 문장 한 짝');

// GPT PR623: 겹친 문장은 빈 해석을 채우고, 다른 해석은 alt 로
eq(parseSentLines('Hello.\nHello.\t안녕.').map((x) => [x.en, x.ko, x.alt || []]), [['Hello.', '안녕.', []]], '겹친 뒤 줄의 해석으로 채움');
eq(parseSentLines('Hello.\t안녕.\nHello.\t안녕하세요.').map((x) => [x.ko, x.alt]), [['안녕.', ['안녕하세요.']]], '다른 해석은 고르게');
eq(parseSentLines('Hello.\n안녕.\nHello.\n안녕하세요.').map((x) => [x.ko, x.alt]), [['안녕.', ['안녕하세요.']]], '아래 줄 해석도 같아요');
eq(parseSentLines('They like to play soccer after school.\n그들은 방과 후에\n축구하는 것을 좋아한다.').map((x) => x.ko), ['그들은 방과 후에 축구하는 것을 좋아한다.'], '접힌 해석 줄은 이어 붙여요');

// 시트 XML: 공유 글자(서식 조각, 읽기 조각 빼기), 칸 자리(r=), 인라인 글자, 엔티티
const sst = sharedStrings('<sst><si><t>apple</t></si><si><r><t>사</t></r><r><t xml:space="preserve">과 &amp; 배</t></r><rPh><t>x</t></rPh></si><si/></sst>');
eq(sst, ['apple', '사과 & 배', ''], '공유 글자');
const xml = '<sheetData><row r="1"><c r="B1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="A3"><v>7</v></c><c r="C3" t="inlineStr"><is><t>&lt;b&gt;</t></is></c></row><row r="4"><c r="A4" t="s"><v>2</v></c></row></sheetData>';
eq(sheetRows(xml, sst), { rows: [['', 'apple', '사과 & 배'], ['7', '', '<b>']], total: 2 }, '시트 줄 (빈 줄 빼기)');
// GPT PR623: 줄 제한을 넘으면 total 로 알려요
const many = `<sheetData>${Array.from({ length: 5 }, (_, i) => `<row><c t="inlineStr"><is><t>w${i}</t></is></c></row>`).join('')}</sheetData>`;
const cut = sheetRows(many, [], 3);
eq([cut.rows.length, cut.total], [3, 5], '앞 3줄만 읽고 전체 5줄');
eq(MAX_ROWS, 3000, '한 번에 3,000줄');

// csv: 따옴표 안 쉼표·줄바꿈
eq(parseCsv('﻿word,meaning\r\n"according to","~에 따르면, ~에 의하면"\n"We can\nwork.",우리는 할 수 있다\n,\n'), { rows: [['word', 'meaning'], ['according to', '~에 따르면, ~에 의하면'], ['We can\nwork.', '우리는 할 수 있다']], total: 3 }, 'csv');

// 실제 xlsx 파일 (SheetJS 로 만든 견본, 첫 시트 '본문'): 바깥 라이브러리 없이 읽어요
const buf = readFileSync(new URL('./fixtures/sheet-sample.xlsx', import.meta.url));
const file = { name: 'sheet-sample.xlsx', size: buf.length, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
const got = await readSheet(file);
eq(got.rows, [['No', 'English', 'Korean'], ['1', 'We can\nwork together.', '우리는\n함께 일할 수 있다.'], ['2', 'Tom & Jerry <run>.', '톰과 제리가 "달린다".'], ['3', '', ''], ['4', 'Hello.', '안녕.']], 'xlsx 첫 시트');
const gc = guessCols(got.rows);
eq([gc.en, gc.ko, gc.head], [1, 2, 1], 'xlsx 칸 짐작');
eq(parseSentLines(toLines(got.rows, gc)).map((x) => `${x.en}=${x.ko}`), ['We can work together.=우리는 함께 일할 수 있다.', 'Tom & Jerry <run>.=톰과 제리가 "달린다".', 'Hello.=안녕.'], 'xlsx → 문장 짝');

// ---- GPT PR623 7161953929 네 사례
// 1) 빈 공유 글자 <si /> 도 자리를 지켜요
eq(sharedStrings('<sst><si><t>apple</t></si><si /><si><t>사과</t></si><si><t xml:space="preserve"/></si><si><t>끝</t></si></sst>'), ['apple', '', '사과', '', '끝'], '<si /> 자리 보존');
// 2) 이름공간 접두사가 붙어도 같아요
const px = '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>사과</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>';
eq(sheetRows(px, sharedStrings('<x:sst><x:si><x:t>apple</x:t></x:si></x:sst>')), { rows: [['apple', '사과']], total: 1 }, '접두사 붙은 시트');
// 실제 zip: 견본의 모든 XML 태그에 접두사를 붙이고 <si> 를 <si /> 로 하나 바꿔 다시 묶어요 (저장 방식 0)
async function rezip(srcBuf, edit) {
  const z = openZip(srcBuf.buffer.slice(srcBuf.byteOffset, srcBuf.byteOffset + srcBuf.length));
  const names = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/styles.xml'].filter((n) => z.has(n));
  const parts = []; const cen = []; let off = 0;
  for (const n of names) {
    const data = Buffer.from(edit(n, new TextDecoder().decode(await z.read(n))), 'utf8');
    const nb = Buffer.from(n); const crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nb, data); cen.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(cen); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(names.length, 8); e.writeUInt16LE(names.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const pfx = (n, x) => (/\.xml$|\.rels$/.test(n) && n.startsWith('xl/') ? x.replace(/<(\/?)(?![?!])([A-Za-z])/g, '<$1q:$2').replace(/xmlns="/g, 'xmlns:q="') : x);
const z2 = await rezip(buf, (n, x) => pfx(n, n === 'xl/sharedStrings.xml' ? x.replace('<si><t></t></si>', '<si />') : x));
const got2 = await readSheet({ name: 'p.xlsx', size: z2.length, arrayBuffer: async () => z2.buffer.slice(z2.byteOffset, z2.byteOffset + z2.length) });
eq(got2.rows, got.rows, '접두사 + <si /> 로 다시 묶은 xlsx 도 같은 줄');
// GPT PR623 7162438252: 속성을 작은따옴표로 써도, = 앞뒤를 띄어도 같아요
const z3 = await rezip(buf, (n, x) => (n.startsWith('xl/') ? x.replace(/(\s[\w:.-]+)="([^"]*)"/g, "$1 = '$2'") : x));
const got3 = await readSheet({ name: 'q.xlsx', size: z3.length, arrayBuffer: async () => z3.buffer.slice(z3.byteOffset, z3.byteOffset + z3.length) });
eq(got3.rows, got.rows, "작은따옴표 속성으로 다시 묶은 xlsx 도 같은 줄");
eq(sheetRows("<sheetData><row><c r='B1' t='s'><v>0</v></c></row></sheetData>", ['apple']), { rows: [['', 'apple']], total: 1 }, '작은따옴표 칸');
// 3) 엑셀에서 온 탭 줄은 첫 칸을 그대로 (기호·숫자 단어)
const W = parseLines(toLines([['don’t', '~하지 않다'], ['look after sb/sth', '~을 돌보다'], ['B2B', '기업 간 거래'], ['apple', '사과']], { en: 0, ko: 1, head: 0 }));
eq(W.map((x) => [x.en, x.ko]), [['don’t', '~하지 않다'], ['look after sb/sth', '~을 돌보다'], ['B2B', '기업 간 거래'], ['apple', '사과']], '엑셀 단어 4줄 그대로');
eq(parseLines("look after sb/sth 돌보다\nB2B 기업 간 거래\n안녕\nallocate").map((x) => [x.en, x.ko]), [['look after sb/sth', '돌보다'], ['B2B', '기업 간 거래'], ['allocate', '']], '직접 입력도 기호·숫자');
eq(parseLines("look after sb/sth 돌보다\n안녕\n").skipped, [{ n: 2, line: '안녕' }], '읽지 못한 줄은 번호와 함께');
eq(parseSentLines('안녕\nHello.\t안녕.').skipped, [{ n: 1, line: '안녕' }], '문장도 읽지 못한 줄을 알려요');
eq(parseLines('apple\t사과\napple\t애플').map((x) => [x.ko, x.alt]), [['사과', ['애플']]], '단어 다른 뜻');

let code = '';
try { await readSheet({ name: 'old.xls', size: 10, arrayBuffer: async () => new ArrayBuffer(10) }); } catch (e) { code = e.code; }
eq(code, 'xls', '옛 xls 는 알려요');
try { await readSheet({ name: 'big.xlsx', size: 11 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) }); } catch (e) { code = e.code; }
eq(code, 'big', '10MB 넘는 파일은 읽기 전에 멈춰요');

console.log(`자료 칸 검사 ${checks}개 통과`);
