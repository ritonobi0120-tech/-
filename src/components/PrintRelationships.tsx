import { useRef, useState } from 'react';
import type { Student, Relationship, ClassData, RelationLabels } from '../types';
import { getRelationLabel } from '../utils/relationLabels';

interface PrintRelationshipsProps {
    relationships: Relationship[];
    students: Record<string, Student>;
    classes: Record<string, ClassData>;
    classOrder: string[];
    relationLabels: RelationLabels;
    onClose: () => void;
}

const TYPE_ORDER = ['hard_ng', 'soft_ng', 'must_together'] as const;

export function PrintRelationships({ relationships, students, classes, classOrder, relationLabels, onClose }: PrintRelationshipsProps) {
    const printRef = useRef<HTMLDivElement>(null);
    const [includePrintedAt, setIncludePrintedAt] = useState(true);
    const [includeAppName, setIncludeAppName] = useState(false);
    const [includeAppLink, setIncludeAppLink] = useState(false);
    const printedAt = new Date();
    const appName = 'クラス編成メーカー';
    const appLink = window.location.href;

    // 児童がどのクラスに所属しているかのマップを構築
    const studentClassMap = new Map<string, string>();
    for (const classId of classOrder) {
        if (classId === 'unassigned') continue;
        const cls = classes[classId];
        if (!cls) continue;
        for (const sid of cls.studentIds) {
            studentClassMap.set(sid, cls.name);
        }
    }

    // NG違反チェック: 同じクラスにいるNGペア
    const isViolation = (r: Relationship): boolean => {
        if (r.type === 'must_together') {
            // 一緒にするペアが別クラスなら違反
            const clsA = studentClassMap.get(r.studentA);
            const clsB = studentClassMap.get(r.studentB);
            return !!clsA && !!clsB && clsA !== clsB;
        }
        // NG系: 同じクラスなら違反
        const clsA = studentClassMap.get(r.studentA);
        const clsB = studentClassMap.get(r.studentB);
        return !!clsA && !!clsB && clsA === clsB;
    };

    // typeごとにグルーピング
    const grouped = new Map<string, Relationship[]>();
    for (const type of TYPE_ORDER) {
        grouped.set(type, []);
    }
    for (const r of relationships) {
        const list = grouped.get(r.type);
        if (list) list.push(r);
    }

    // A側ふりがなで50音ソート
    const sortByA = (rels: Relationship[]): Relationship[] => {
        return [...rels].sort((a, b) => {
            const sa = students[a.studentA];
            const sb = students[b.studentA];
            const fa = sa?.furigana || sa?.name || '';
            const fb = sb?.furigana || sb?.name || '';
            return fa.localeCompare(fb, 'ja');
        });
    };

    // 印刷実行（visibility方式: 白紙にならない確実な印刷）
    const handlePrint = () => {
        const styleEl = document.createElement('style');
        styleEl.id = 'dynamic-print-rel-style';
        styleEl.textContent = `
            @media print {
                @page { size: A4 portrait; margin: 10mm; }
            }
        `;
        document.head.appendChild(styleEl);

        // bodyにクラスを付与 → @media print の visibility ルールが発動
        document.body.classList.add('print-overlay-active');

        const cleanup = () => {
            document.body.classList.remove('print-overlay-active');
            const el = document.getElementById('dynamic-print-rel-style');
            if (el) el.remove();
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        window.print();
    };

    const totalCount = relationships.length;
    const violationCount = relationships.filter(isViolation).length;

    return (
        <div id="print-rel-overlay" className="fixed inset-0 z-[300] bg-white flex flex-col">
            {/* 操作バー（印刷時は非表示） */}
            <div className="no-print bg-gray-800 text-white px-4 py-3 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-4 flex-wrap">
                    <h2 className="text-sm font-bold flex items-center gap-2">📋 関係性一覧 印刷プレビュー</h2>
                    <span className="text-xs text-gray-400">
                        全{totalCount}件
                        {violationCount > 0 && (
                            <span className="ml-2 text-red-400 font-bold">⚠ 違反 {violationCount}件</span>
                        )}
                    </span>
                </div>
                <div className="flex items-center gap-2">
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
                <div id="print-rel-content" ref={printRef}
                    className="bg-white mx-auto shadow-xl max-w-[210mm] p-8 print-area text-gray-900"
                >
                    {/* タイトル */}
                    <div className="text-center mb-4 pb-2 border-b-2 border-gray-500">
                        <h1 className="text-lg font-extrabold text-gray-900">関係性一覧表</h1>
                        <p className="text-xs text-gray-800 mt-1 font-semibold">
                            全{totalCount}件
                            {violationCount > 0 && (
                                <span className="ml-2 text-red-700 font-bold">（⚠ 違反 {violationCount}件）</span>
                            )}
                        </p>
                    </div>

                    {/* typeごとのセクション */}
                    {TYPE_ORDER.map(type => {
                        const rels = grouped.get(type) || [];
                        if (rels.length === 0) return null;
                        const sorted = sortByA(rels);

                        return (
                            <div key={type} className="mb-6">
                                <h2 className="text-sm font-extrabold text-gray-900 mb-2 pb-1 border-b-2 border-gray-500 flex items-center gap-2">
                                    {type === 'hard_ng' ? '🚫' : type === 'soft_ng' ? '⚠️' : '🤝'} {getRelationLabel(relationLabels, type)}
                                    <span className="text-xs font-semibold text-gray-700">({rels.length}件)</span>
                                </h2>

                                <table className="w-full text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-gray-200 text-gray-900">
                                            <th className="px-2 py-1 text-left border border-gray-500 w-6">#</th>
                                            <th className="px-2 py-1 text-left border border-gray-500">児童A</th>
                                            <th className="px-2 py-1 text-left border border-gray-500 w-16">配置先</th>
                                            <th className="px-2 py-1 text-left border border-gray-500">児童B</th>
                                            <th className="px-2 py-1 text-left border border-gray-500 w-16">配置先</th>
                                            <th className="px-2 py-1 text-left border border-gray-500">メモ</th>
                                            <th className="px-2 py-1 text-center border border-gray-500 w-12">状態</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {sorted.map((r, idx) => {
                                            const sa = students[r.studentA];
                                            const sb = students[r.studentB];
                                            const violated = isViolation(r);
                                            const clsA = studentClassMap.get(r.studentA) || '未配置';
                                            const clsB = studentClassMap.get(r.studentB) || '未配置';

                                                return (
                                                    <tr key={r.id}
                                                    className={`${violated ? 'bg-red-100' : idx % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}
                                                    style={{ breakInside: 'avoid' }}
                                                >
                                                    <td className={`px-2 py-1 border border-gray-500 text-gray-700 font-semibold ${violated ? 'border-red-400' : ''}`}>
                                                        {idx + 1}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 font-semibold ${violated ? 'text-red-900 border-red-400' : 'text-gray-900'}`}>
                                                        {sa?.name || r.studentA}
                                                        {sa?.furigana && <span className="ml-1 text-gray-700 text-[9px]">({sa.furigana})</span>}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 text-center ${violated ? 'text-red-800 font-bold border-red-400' : 'text-gray-800 font-semibold'}`}>
                                                        {clsA}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 font-semibold ${violated ? 'text-red-900 border-red-400' : 'text-gray-900'}`}>
                                                        {sb?.name || r.studentB}
                                                        {sb?.furigana && <span className="ml-1 text-gray-700 text-[9px]">({sb.furigana})</span>}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 text-center ${violated ? 'text-red-800 font-bold border-red-400' : 'text-gray-800 font-semibold'}`}>
                                                        {clsB}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 text-gray-900 ${violated ? 'border-red-400' : ''}`}>
                                                        {r.reason || ''}
                                                    </td>
                                                    <td className={`px-2 py-1 border border-gray-500 text-center ${violated ? 'border-red-400' : ''}`}>
                                                        {violated
                                                            ? <span className="text-red-700 font-bold">⚠違反</span>
                                                            : <span className="text-green-700 font-bold">✓</span>
                                                        }
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        );
                    })}

                    {totalCount === 0 && (
                        <div className="text-center text-gray-400 py-12">
                            <p className="text-lg mb-2">📋</p>
                            <p>関係性データがありません</p>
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
