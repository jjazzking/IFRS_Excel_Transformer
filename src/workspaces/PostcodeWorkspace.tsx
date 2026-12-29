import React, { useMemo, useState } from 'react';
import { ArrowLeft, PanelRightClose, Search, Table } from 'lucide-react';
import { LoadingRing } from '../components/LoadingRing';
import { SheetPreview } from '../components/SheetPreview';
import { CollapsedRail, Splitter } from '../components/LayoutControls';
import { useResizableLayout } from '../hooks/useResizableLayout';
import { TableTheme } from '../types';
import { JUSO_READY, lookupAll } from '../utils/landPrice';
import {
  PostcodeRow,
  STATUS_LABEL,
  buildPostcodeTable,
  checkPostcode,
  parsePastedPostcodes,
} from '../utils/postcode';

interface PostcodeWorkspaceProps {
  onBackHome: () => void;
}

export default function PostcodeWorkspace({ onBackHome }: PostcodeWorkspaceProps) {
  const { containerRef, state: layout, dragging, startDrag, resetSide, toggleSide } =
    useResizableLayout({ storageKey: 'workpaper.layout.postcode.v1', hasLeft: false });

  const [text, setText] = useState('');
  const [rows, setRows] = useState<(PostcodeRow | null)[]>([]);
  const [running, setRunning] = useState(false);
  const [runStarted, setRunStarted] = useState(0);
  const [theme, setTheme] = useState<TableTheme>('audit_gray');

  const inputs = useMemo(() => parsePastedPostcodes(text), [text]);
  const done = useMemo(() => rows.filter((r): r is PostcodeRow => r !== null), [rows]);
  const table = useMemo(() => buildPostcodeTable(done), [done]);

  const run = async () => {
    setRunning(true);
    setRunStarted(Date.now());
    setRows(inputs.map(() => null));
    await lookupAll(inputs, checkPostcode, setRows);
    setRunning(false);
  };

  const counts = done.reduce<Partial<Record<PostcodeRow['status'], number>>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="h-screen bg-slate-100 flex flex-col text-slate-900 antialiased font-sans overflow-hidden">
      <PostcodeNavbar onBackHome={onBackHome} />

      <main ref={containerRef} className="flex-1 min-h-0 flex p-3">
        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-2 bg-white rounded-xl border border-slate-200 shadow-sm p-3">
          <label htmlFor="postcode-input" className="text-xs font-semibold text-slate-700">
            엑셀에서 주소 열과 우편번호 열을 함께 복사해 붙여넣으세요 (열 순서는 상관없습니다)
          </label>
          <textarea
            id="postcode-input"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={'04524\t서울특별시 중구 세종대로 110\n13494\t경기도 성남시 분당구 판교역로 235'}
            className="flex-1 min-h-0 w-full resize-none rounded-md border border-slate-300 p-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-postcode-run"
              onClick={run}
              disabled={!JUSO_READY || running || !text.trim()}
              className="flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <Search className="w-3.5 h-3.5" />
              {running ? `확인 중… ${done.length}/${rows.length}` : `${inputs.filter(i => i.address).length}건 확인`}
            </button>
            {running && <LoadingRing label="우편번호를 확인하는 중" started={runStarted} done={done.length} total={rows.length} />}
            <span className="text-[11px] text-slate-500">
              {Object.entries(counts)
                .map(([k, n]) => `${STATUS_LABEL[k as PostcodeRow['status']]} ${n}`)
                .join(' · ')}
            </span>
          </div>
          {!JUSO_READY && (
            <p className="text-[11px] text-rose-600">
              API 키가 빌드에 들어가지 않았습니다. 저장소 Secrets 에 JUSO_KEY 를 넣고 다시 배포하세요.
            </p>
          )}
          <p className="text-[11px] text-slate-500 leading-relaxed">
            주소는 행정안전부 도로명주소 서버로 전송됩니다. 밖으로 보내면 안 되는 주소는 넣지 마세요.
            동·호수는 떼고 건물 번호까지만 조회합니다. 후보마다 우편번호가 다르면 판정하지 않고
            &lsquo;확인 필요&rsquo;로 남깁니다. 우편번호 없이 주소만 넣으면 번호를 찾아 채웁니다.
          </p>
        </section>

        {layout.rightOpen ? (
          <>
            <Splitter
              label="조서 패널 폭"
              active={dragging === 'right'}
              onPointerDown={startDrag('right')}
              onDoubleClick={() => resetSide('right')}
            />
            <aside style={{ width: layout.right }} className="shrink-0 min-h-0 flex flex-col gap-2">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-3 py-2 shrink-0 flex items-center">
                <span className="text-[11px] text-slate-600">주소 · 우편번호 대조</span>
                <button
                  onClick={() => toggleSide('right')}
                  className="ml-auto p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="조서 패널 접기"
                >
                  <PanelRightClose className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <SheetPreview
                  table={table}
                  name="주소"
                  theme={theme}
                  onChangeTheme={setTheme}
                  onClearAll={() => setRows([])}
                  emptyHint="왼쪽에 주소와 우편번호를 붙여넣고 확인을 누르면, 붙여넣은 순서 그대로 판정 표가 여기에 나타납니다."
                  fileSuffix="우편번호확인"
                />
              </div>
            </aside>
          </>
        ) : (
          <>
            <div className="w-3 shrink-0" />
            <CollapsedRail
              icon={<Table className="w-4 h-4" />}
              label="조서 · 엑셀"
              onClick={() => toggleSide('right')}
            />
          </>
        )}
      </main>
    </div>
  );
}

const PostcodeNavbar: React.FC<{ onBackHome: () => void }> = ({ onBackHome }) => (
  <header className="bg-slate-900 text-white border-b border-slate-800 shrink-0">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3">
      <button
        id="btn-back-home"
        onClick={onBackHome}
        className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
        title="작업대 고르기로 돌아가기"
        aria-label="작업대 고르기로 돌아가기"
      >
        <ArrowLeft className="w-4.5 h-4.5 text-slate-300" />
      </button>
      <div className="min-w-0">
        <div className="flex items-center space-x-2">
          <button onClick={onBackHome} className="text-xs text-slate-400 hover:text-slate-200 transition cursor-pointer">
            찾붙머신
          </button>
          <span className="text-slate-600 text-xs">/</span>
          <h1 className="font-bold text-lg text-slate-100 tracking-tight truncate">우편번호 확인</h1>
        </div>
        <p className="text-xs text-slate-400 truncate">행정안전부 도로명주소</p>
      </div>
    </div>
  </header>
);
