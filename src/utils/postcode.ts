/**
 * 주소와 우편번호가 서로 맞는지 확인한다.
 * 행정안전부 도로명주소 검색 API 로 주소를 찾아, 돌아온 우편번호를 붙여넣은 번호와 비교한다.
 */
import { SheetTable } from '../types';
import { ADDRESS_LIKE, JusoItem, cleanAddress, searchAddress } from './landPrice';
import { parsePastedRows } from './pasteRows';

export type PostcodeStatus =
  | 'ok'
  | 'mismatch'
  | 'format'
  | 'review'
  | 'filled'
  | 'notFound'
  | 'error'
  | 'blank';

export const STATUS_LABEL: Record<PostcodeStatus, string> = {
  ok: '일치',
  mismatch: '불일치',
  format: '표기 수정',
  review: '확인 필요',
  filled: '번호 채움',
  notFound: '주소 없음',
  error: '오류',
  blank: '빈 줄',
};

export interface PostcodeInput {
  address: string;
  /** 붙여넣은 그대로. 없으면 '' */
  zip: string;
}

export interface PostcodeRow extends PostcodeInput {
  status: PostcodeStatus;
  foundZip?: string;
  foundAddr?: string;
  message?: string;
}

// 5자리(현행) → 옛 6자리 → 4자리(엑셀이 앞자리 0 을 지운 서울 번호) 순으로 우편번호 칸을 고른다.
const ZIP_CELLS = [/^\(?\d{5}\)?$/, /^\(?\d{3}-?\d{3}\)?$/, /^\d{4}$/];
/** '(04524) 서울…', '04524 서울…' 처럼 주소 칸 맨 앞에 붙은 번호 */
const ZIP_PREFIX = /^(?:\((\d{5}|\d{3}-?\d{3})\)|(\d{5}|\d{3}-\d{3})(?=\s))\s*/;

/** 엑셀에서 복사한 범위를 행마다 주소·우편번호로 나눈다. 행 순서와 중간 빈 행은 지킨다. */
export function parsePastedPostcodes(text: string): PostcodeInput[] {
  const rows = parsePastedRows(text);
  if (rows[0]?.some(c => /^우편\s*번호$/.test(c))) rows.shift(); // 머리글
  return rows.map(cells => {
    const zipCell = ZIP_CELLS.map(re => cells.find(c => re.test(c))).find(Boolean);
    const rest = cells.filter(c => c !== zipCell);
    const raw = rest.find(c => ADDRESS_LIKE.test(c)) ?? rest.reduce((a, b) => (b.length > a.length ? b : a), '');
    const prefix = raw.match(ZIP_PREFIX);
    return {
      address: prefix ? raw.slice(prefix[0].length) : raw,
      zip: (zipCell ?? prefix?.[1] ?? prefix?.[2] ?? '').replace(/[()]/g, ''),
    };
  });
}

const ROAD = /^.*?[가-힣\d](?:로|길)\s*(?:지하\s*)?\d+(?:-\d+)?(?=\s|$)/;
const JIBUN = /^.*?[가-힣\d](?:동|리|가)\s*(?:산\s*)?\d+(?:-\d+)?(?=\s|번지|$)/;

/** 건물 번호(번지) 뒤의 동·호수·건물 이름을 뗀다. 쉼표 없이 이어 쓴 상세주소가 검색을 막는다. */
export function trimDetail(raw: string): string {
  const s = cleanAddress(raw);
  return (s.match(ROAD) ?? s.match(JIBUN))?.[0] ?? s;
}

const squash = (s: string) => s.replace(/\s/g, '');

/** 검색은 비슷한 주소까지 돌려준다('세종대로 11' → 110 …). 번호까지 똑같은 후보를 가려낸다. */
function isExact(keyword: string, j: JusoItem): boolean {
  // 시·군·구를 줄여 써도 되도록 도로명+번호만 본다
  const road = keyword.match(/\S*(?:로|길)\s*(?:지하\s*)?\d+(?:-\d+)?$/)?.[0];
  if (road) return squash(j.roadAddrPart1).endsWith(squash(road));
  const slno = Number(j.lnbrSlno) ? `-${j.lnbrSlno}` : '';
  return squash(keyword).endsWith(`${j.liNm || j.emdNm}${j.mtYn === '1' ? '산' : ''}${j.lnbrMnnm}${slno}`);
}

/** 찾은 후보와 입력한 번호를 비교한다. 후보의 우편번호가 갈리면 판정하지 않는다. */
export function judge(input: PostcodeInput, keyword: string, items: JusoItem[], total: number): PostcodeRow {
  if (items.length === 0) return { ...input, status: 'notFound', message: '주소를 찾지 못함 — 오타나 없어진 주소' };
  const exact = items.filter(j => isExact(keyword, j));
  const pool = exact.length ? exact : items;
  const zips = [...new Set(pool.map(j => j.zipNo))];
  if (zips.length > 1 || (!exact.length && total > items.length)) {
    return { ...input, status: 'review', message: `후보 ${total}건, 우편번호 ${zips.slice(0, 3).join('·')}${zips.length > 3 ? ' 등' : ''} — 시·군·구까지 적어 다시 확인` };
  }
  const foundZip = zips[0];
  const found = { ...input, foundZip, foundAddr: pool[0].roadAddrPart1 };
  const zip = input.zip.replace('-', '');
  if (!exact.length) return { ...found, status: 'review', message: '번지까지 똑같은 주소가 없음 — 찾은 주소가 맞는지 확인' };
  if (!zip) return { ...found, status: 'filled', message: '입력한 우편번호 없음' };
  if (zip === foundZip) return { ...found, status: 'ok' };
  if (zip.length === 6) return { ...found, status: 'format', message: '옛 6자리 우편번호' };
  if (zip.padStart(5, '0') === foundZip) return { ...found, status: 'format', message: '앞자리 0 이 빠짐' };
  return { ...found, status: 'mismatch', message: `${foundZip} 이(가) 맞음` };
}

export async function checkPostcode(input: PostcodeInput): Promise<PostcodeRow> {
  const keyword = trimDetail(input.address);
  if (!keyword) return input.zip ? { ...input, status: 'notFound', message: '주소 칸이 비어 있음' } : { ...input, status: 'blank' };
  if (!/\d/.test(keyword)) return { ...input, status: 'notFound', message: '건물 번호나 번지가 없는 주소' };
  try {
    const { items, total } = await searchAddress(keyword, 100);
    return judge(input, keyword, items, total);
  } catch (e) {
    return { ...input, status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

export function buildPostcodeTable(rows: PostcodeRow[]): SheetTable {
  return {
    columns: [
      { key: 'address', label: '주소', width: 40 },
      { key: 'zip', label: '입력 우편번호', asText: true, width: 13 },
      { key: 'foundZip', label: '맞는 우편번호', asText: true, width: 13 },
      { key: 'status', label: '판정', width: 10 },
      { key: 'foundAddr', label: '찾은 도로명주소', width: 40 },
      { key: 'note', label: '비고', width: 34 },
    ],
    rows: rows.map(r => ({
      cells: [
        r.address,
        r.zip,
        r.foundZip ?? '',
        r.status === 'blank' ? '' : STATUS_LABEL[r.status],
        r.foundAddr ?? '',
        r.message ?? '',
      ],
      shades:
        r.status === 'ok' || r.status === 'blank' || r.status === 'filled'
          ? undefined
          : [null, null, 'soft', r.status === 'mismatch' ? 'strong' : 'soft', null, 'soft'],
    })),
    footnote: '출처: 행정안전부 도로명주소 (주소 검색 API)',
  };
}
