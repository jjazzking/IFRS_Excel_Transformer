/** 우편번호 확인 규칙 점검. 실행: bun scripts/check_postcode.ts (네트워크를 쓰지 않는다) */
import assert from 'node:assert/strict';
import { JusoItem } from '../src/utils/landPrice';
import { buildPostcodeTable, judge, parsePastedPostcodes, trimDetail } from '../src/utils/postcode';
import { generateSheetClipboard } from '../src/utils/sheetExport';

for (const [raw, want] of [
  ['서울 관악구 가나로3길 40 (다라동, 마바아파트) 2동 603호', '서울 관악구 가나로3길 40'],
  ['서울 관악구 가나로3길 40 2동 603호', '서울 관악구 가나로3길 40'],
  ['서울 중구 세종대로 110, 3층', '서울 중구 세종대로 110'],
  ['서울 강남구 테헤란로 123번길 4-1 5층', '서울 강남구 테헤란로 123번길 4-1'],
  ['서울 강남구 강남대로 지하 396 1호', '서울 강남구 강남대로 지하 396'],
  ['서울 중구 태평로1가 31 시청', '서울 중구 태평로1가 31'],
  ['성남시 분당구 삼평동 681번지 101동 202호', '성남시 분당구 삼평동 681'],
  ['포천시 가산면 마산리 산 5-2 창고', '포천시 가산면 마산리 산 5-2'],
]) assert.equal(trimDetail(raw), want);

assert.deepEqual(
  parsePastedPostcodes('No\t우편번호\t주소\n1\t04524\t서울 중구 세종대로 110\n\n3\t서울 중구 세종대로 110\t4524\n(04524) 서울 중구 세종대로 110\n서울 중구 세종대로 110\t100-744'),
  [
    { address: '서울 중구 세종대로 110', zip: '04524' },
    { address: '', zip: '' },
    { address: '서울 중구 세종대로 110', zip: '4524' },
    { address: '서울 중구 세종대로 110', zip: '04524' },
    { address: '서울 중구 세종대로 110', zip: '100-744' },
  ]
);

const item = (roadAddrPart1: string, zipNo: string, o: Partial<JusoItem> = {}): JusoItem => ({
  roadAddrPart1, zipNo, jibunAddr: '', admCd: '', mtYn: '0', emdNm: '태평로1가', liNm: '', lnbrMnnm: '31', lnbrSlno: '0', ...o,
});
const hall = item('서울특별시 중구 세종대로 110', '04524');
const verdict = (address: string, zip: string, items: JusoItem[], total = items.length) =>
  judge({ address, zip }, trimDetail(address), items, total).status;
const A = '서울 중구 세종대로 110';
assert.equal(verdict(A, '04524', [hall]), 'ok');
assert.equal(verdict(A, '04525', [hall]), 'mismatch');
assert.equal(verdict(A, '4524', [hall]), 'format');
assert.equal(verdict(A, '100-744', [hall]), 'format');
assert.equal(verdict(A, '', [hall]), 'filled');
assert.equal(verdict(A, '04524', []), 'notFound');
assert.equal(verdict('서울 중구 태평로1가 31', '04524', [hall]), 'ok');
// 비슷한 번호가 섞여 와도 똑같은 번호만 본다
assert.equal(verdict('서울 중구 세종대로 11', '04500', [hall, item('서울특별시 중구 세종대로 11', '04500')]), 'ok');
// 같은 도로명이 여러 도시에 있으면 판정하지 않는다
assert.equal(verdict('중앙로 10', '11111', [item('가시 중앙로 10', '11111'), item('나시 중앙로 10', '22222')]), 'review');
assert.equal(verdict('서울 중구 세종대로 999', '04524', [hall]), 'review');

const html = generateSheetClipboard(
  buildPostcodeTable([judge({ address: A, zip: '4524' }, A, [hall], 1)]), 'audit_gray').html;
assert.match(html, /@&quot;;[^>]*>04524</);
console.log('우편번호 점검 통과');
