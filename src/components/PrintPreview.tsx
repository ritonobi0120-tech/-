import { useState, useRef } from 'react';
import type { Student, ClassData, Relationship, RelationLabels } from '../types';
import { getPreviousClassColor } from '../types';
import { getRelationLabel } from '../utils/relationLabels';

interface PrintPreviewProps {
    classes: Record<string, ClassData>;
    classOrder: string[];
    students: Record<string, Student>;
    relationships: Relationship[];
    relationLabels: RelationLabels;
    onClose: () => void;
}

type PaperSize = 'A4' | 'B4';
type Orientation = 'portrait' | 'landscape';
type InfoLevel = 'name_only' | 'name_with_marks';

export function PrintPreview({ classes, classOrder, students, relationships, relationLabels, onClose }: PrintPreviewProps) {
    const [paperSize, setPaperSize] = useState<PaperSize>('A4');
    const [orientation, setOrientation] = useState<Orientation>('landscape');
    const [infoLevel, setInfoLevel] = useState<InfoLevel>('name_with_marks');
    const [showClassSummary, setShowClassSummary] = useState(true);
    const [includePrintedAt, setIncludePrintedAt] = useState(true);
    const [includeAppName, setIncludeAppName] = useState(false);
    const [includeAppLink, setIncludeAppLink] = useState(false);
    const printRef = useRef<HTMLDivElement>(null);
    const printedAt = new Date();
    const appName = 'クラス編成メーカー';
    const appLink = window.location.href;

    // クラス数に応じて自動で向きを決定（初回のみ）
    const displayClasses = classOrder.filter(id => id !== 'unassigned' && classes[id]?.studentIds?.length > 0);
    const numClasses = displayClasses.length;

    // 全旧クラスリスト（色計算用）
    const allPreviousClasses = [...new Set(Object.values(students).map(s => s.previousClass).filter(Boolean))].sort();

    // 印刷実行（visibility方式: 白紙にならない確実な印刷）
    const handlePrint = () => {
        // @page用の動的スタイル（用紙サイズ・向き）
        const styleEl = document.createElement('style');
        styleEl.id = 'dynamic-print-page-style';
        styleEl.textContent = `
            @media print {
                @page {
                    size: ${paperSize === 'B4' ? '364mm 257mm' : '297mm 210mm'} ${orientation};
                    margin: 6mm;
                }
            }
        `;
        document.head.appendChild(styleEl);

        // bodyにクラスを付与 → @media print の visibility ルールが発動
        document.body.classList.add('print-overlay-active');

        const cleanup = () => {
            document.body.classList.remove('print-overlay-active');
            const el = document.getElementById('dynamic-print-page-style');
            if (el) el.remove();
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        window.print();
    };

    // グリッドのカラム数を自動決定
    const getGridCols = (): number => {
        if (orientation === 'portrait') {
            return numClasses <= 3 ? numClasses : numClasses <= 4 ? 2 : 3;
        }
        return numClasses <= 4 ? numClasses : numClasses <= 6 ? 3 : 4;
    };
    const gridCols = getGridCols();

    // 関係性マップ（HardNGチェック用）
    const hardNgMap = new Map<string, Set<string>>();
    for (const r of relationships) {
        if (r.type !== 'hard_ng') continue;
        if (!hardNgMap.has(r.studentA)) hardNgMap.set(r.studentA, new Set());
        if (!hardNgMap.has(r.studentB)) hardNgMap.set(r.studentB, new Set());
        hardNgMap.get(r.studentA)!.add(r.studentB);
        hardNgMap.get(r.studentB)!.add(r.studentA);
    }

    return (
        <div id="print-overlay" className="fixed inset-0 z-[300] bg-white flex flex-col">
            {/* 操作バー（印刷時は非表示） */}
            <div className="no-print bg-gray-800 text-white px-4 py-3 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-4 flex-wrap">
                    <h2 className="text-sm font-bold flex items-center gap-2">🖨 印刷プレビュー</h2>

                    {/* 用紙サイズ */}
                    <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">用紙:</span>
                        {(['A4', 'B4'] as PaperSize[]).map(s => (
                            <button key={s} onClick={() => setPaperSize(s)}
                                className={`px-2 py-0.5 text-xs rounded ${paperSize === s ? 'bg-blue-500 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                            >{s}</button>
                        ))}
                    </div>

                    {/* 向き */}
                    <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">向き:</span>
                        <button onClick={() => setOrientation('portrait')}
                            className={`px-2 py-0.5 text-xs rounded ${orientation === 'portrait' ? 'bg-blue-500 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                        >縦</button>
                        <button onClick={() => setOrientation('landscape')}
                            className={`px-2 py-0.5 text-xs rounded ${orientation === 'landscape' ? 'bg-blue-500 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                        >横</button>
                    </div>

                    {/* 表示内容 */}
                    <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">内容:</span>
                        <button onClick={() => setInfoLevel('name_only')}
                            className={`px-2 py-0.5 text-xs rounded ${infoLevel === 'name_only' ? 'bg-blue-500 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                        >名前のみ</button>
                        <button onClick={() => setInfoLevel('name_with_marks')}
                            className={`px-2 py-0.5 text-xs rounded ${infoLevel === 'name_with_marks' ? 'bg-blue-500 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                        >名前＋記号</button>
                    </div>

                    {/* クラスサマリ */}
                    <label className="flex items-center gap-1 text-xs text-gray-300 cursor-pointer">
                        <input type="checkbox" checked={showClassSummary} onChange={e => setShowClassSummary(e.target.checked)} className="rounded" />
                        ヘッダー情報
                    </label>
                    <label className="flex items-center gap-1 text-xs text-gray-300 cursor-pointer">
                        <input type="checkbox" checked={includePrintedAt} onChange={e => setIncludePrintedAt(e.target.checked)} className="rounded" />
                        日時
                    </label>
                    <label className="flex items-center gap-1 text-xs text-gray-300 cursor-pointer">
                        <input type="checkbox" checked={includeAppName} onChange={e => setIncludeAppName(e.target.checked)} className="rounded" />
                        アプリ名
                    </label>
                    <label className="flex items-center gap-1 text-xs text-gray-300 cursor-pointer">
                        <input type="checkbox" checked={includeAppLink} onChange={e => setIncludeAppLink(e.target.checked)} className="rounded" />
                        リンク
                    </label>
                </div>

                <div className="flex items-center gap-2">
                    <button onClick={handlePrint}
                        className="px-4 py-1.5 text-sm font-bold bg-blue-500 hover:bg-blue-600 rounded-lg transition-colors flex items-center gap-1.5"
                    >🖨 印刷 / PDF保存</button>
                    <button onClick={onClose}
                        className="px-3 py-1.5 text-sm bg-gray-600 hover:bg-gray-500 rounded-lg transition-colors"
                    >✕ 閉じる</button>
                </div>
            </div>

            {/* プレビューエリア */}
            <div className="flex-1 overflow-auto bg-gray-200 p-6 print-area-container">
                <div id="print-content-area" ref={printRef}
                    className="bg-white mx-auto shadow-xl print-preview-content print-area text-gray-900"
                    style={{
                        maxWidth: orientation === 'landscape'
                            ? (paperSize === 'B4' ? '364mm' : '297mm')
                            : (paperSize === 'B4' ? '257mm' : '210mm'),
                        padding: '8mm',
                    }}
                >
                    {/* タイトル行 */}
                    <div className="text-center mb-3 pb-2 border-b-2 border-gray-500">
                        <h1 className="text-base font-extrabold text-gray-900">クラス編成表</h1>
                        <p className="text-[10px] text-gray-700 mt-0.5 font-semibold">{numClasses}クラス ／ {Object.values(students).length}名</p>
                    </div>

                    {/* クラスグリッド */}
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${gridCols}, 1fr)`, gap: '6px' }}>
                        {displayClasses.map((classId, idx) => {
                            const cls = classes[classId];
                            const classStudents = (cls?.studentIds || []).map(id => students[id]).filter(Boolean);
                            const maleCount = classStudents.filter(s => s.gender === 'male').length;
                            const femaleCount = classStudents.filter(s => s.gender === 'female').length;
                            const careCount = classStudents.filter(s => s.needsCare).length;

                            return (
                                <div key={classId} className="border border-gray-500 rounded" style={{ breakInside: 'avoid' }}>
                                    {/* クラスヘッダー */}
                                    <div className="bg-gray-200 px-2 py-1 border-b border-gray-500">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-extrabold text-gray-900">{idx + 1}組</span>
                                            <span className="text-[9px] text-gray-800 font-semibold">{classStudents.length}名</span>
                                        </div>
                                        {showClassSummary && (
                                            <div className="flex gap-2 mt-0.5 text-[8px] text-gray-800 font-semibold">
                                                <span>♂{maleCount} ♀{femaleCount}</span>
                                                {careCount > 0 && <span>🛡{careCount}</span>}
                                            </div>
                                        )}
                                    </div>
                                    {/* 生徒リスト */}
                                    <div className="p-1">
                                        {classStudents.map((s, sIdx) => {
                                            // HardNG違反チェック
                                            const ngPeers = hardNgMap.get(s.id);
                                            const hasViolation = ngPeers && classStudents.some(other => other.id !== s.id && ngPeers.has(other.id));
                                            const prevColor = getPreviousClassColor(s.previousClass, allPreviousClasses);

                                            return (
                                                <div key={s.id}
                                                    className={`flex items-center gap-1 py-[1px] px-1 text-[10px] font-semibold ${hasViolation ? 'bg-red-200 text-red-900 font-bold' : 'text-gray-900'} ${sIdx % 2 === 0 ? '' : 'bg-gray-100'}`}
                                                    style={{ breakInside: 'avoid' }}
                                                >
                                                    <span className="text-[9px] text-gray-700 w-3 text-right shrink-0 font-semibold">{sIdx + 1}</span>
                                                    {infoLevel === 'name_with_marks' && prevColor && (
                                                        <span className={`w-1.5 h-3 rounded-sm shrink-0 ${prevColor.bg}`} title={s.previousClass}></span>
                                                    )}
                                                    <span className="flex-1 truncate">{s.name}</span>
                                                    {infoLevel === 'name_with_marks' && (
                                                        <span className="flex items-center gap-0.5 text-[9px] shrink-0 font-semibold">
                                                            {s.gender === 'male' ? <span className="text-blue-700">♂</span> : <span className="text-pink-600">♀</span>}
                                                            {s.academicMark === '◎' && <span className="text-blue-700" title="学力:上位">学◎</span>}
                                                            {s.academicMark === '△' && <span className="text-orange-700" title="学力:配慮">学△</span>}
                                                            {s.needsCare && <span className="bg-red-100 text-red-700 px-0.5 rounded border border-red-300 font-bold" title="要配慮">配慮</span>}
                                                            {s.leaderMark === '○' && <span className="text-amber-700" title="リーダー">👑</span>}
                                                        </span>
                                                    )}
                                                    {hasViolation && <span className="text-[8px]">🚫</span>}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* 凡例（印刷物だけ見ても記号の意味が分かるように） */}
                    {infoLevel === 'name_with_marks' && (
                        <div className="mt-4 pt-2 border-t border-gray-500">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-gray-800 font-semibold">
                                <span className="font-bold text-gray-900">【凡例】</span>
                                <span><span className="text-blue-700">♂</span> = 男子 ／ <span className="text-pink-600">♀</span> = 女子</span>
                                <span><span className="text-blue-700 font-bold">学◎</span> = 学力:上位</span>
                                <span><span className="text-orange-700 font-bold">学△</span> = 学力:配慮</span>
                                <span><span className="bg-red-100 text-red-700 px-0.5 rounded border border-red-300 font-bold">配慮</span> = 要配慮</span>
                                <span><span className="text-amber-700">👑</span> = リーダー</span>
                                <span>🚫 = {getRelationLabel(relationLabels, 'hard_ng')}違反</span>
                                {allPreviousClasses.length > 0 && (
                                    <span>色帯 = 旧クラス</span>
                                )}
                            </div>
                        </div>
                    )}

                    {(includePrintedAt || includeAppName || includeAppLink) && (
                        <div className="mt-4 pt-2 border-t border-gray-500 text-[9px] text-gray-800 flex flex-wrap gap-x-4 gap-y-1">
                            {includePrintedAt && <span>出力日時: {printedAt.toLocaleString('ja-JP')}</span>}
                            {includeAppName && <span>アプリ名: {appName}</span>}
                            {includeAppLink && <span>リンク: {appLink}</span>}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
