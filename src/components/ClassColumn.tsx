import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { StudentCard } from './StudentCard';
import type { ClassData, Student, Relationship, RelationLabels } from '../types';
import { getPreviousClassColor } from '../types';
import { getRelationLabel } from '../utils/relationLabels';

const collator = new Intl.Collator('ja', {
    usage: 'sort',
    sensitivity: 'base',
    ignorePunctuation: true,
    numeric: true,
});

const normalizeKana = (s: string) =>
    (s ?? '')
        .normalize('NFKC')
        .replace(/[ \u3000]/g, '')
        .trim();

const kanaKey = (st: { furigana?: string; name?: string }) => normalizeKana(String(st.furigana || st.name || ''));
const cmpKana = (a: { furigana?: string; name?: string }, b: { furigana?: string; name?: string }) => collator.compare(kanaKey(a), kanaKey(b));

interface ClassColumnProps {
    classData: ClassData;
    students: Record<string, Student>;
    relationships: Relationship[];
    relationLabels: RelationLabels;
    allPreviousClasses: string[];
    onStudentLockToggle?: (studentId: string) => void;
    onRenameClass?: (classId: string, name: string) => void;
    onReorderClass?: (classId: string, newStudentIds: string[]) => void;
    isCalculating?: boolean;
    isDndEnabled?: boolean;
    displayDensity?: 'normal' | 'compact';
    showClassInfo?: boolean;
}

export function ClassColumn({
    classData,
    students,
    relationships,
    relationLabels,
    allPreviousClasses,
    onStudentLockToggle,
    onRenameClass,
    onReorderClass,
    isCalculating,
    isDndEnabled,
    displayDensity,
    showClassInfo = false,
}: ClassColumnProps) {
    const { setNodeRef, isOver } = useDroppable({ id: classData.id });

    const classStudents = classData.studentIds.map(id => students[id]).filter(Boolean);
    const maleCount = classStudents.filter(s => s.gender === 'male').length;
    const femaleCount = classStudents.filter(s => s.gender === 'female').length;
    const leaderCount = classStudents.filter(s => s.leaderMark === '○').length;
    const careCount = classStudents.filter(s => s.needsCare).length;
    const needsCareCount = classStudents.filter(s => s.needsCare || (s.tags && s.tags.length > 0)).length;

    // 学力・生活マーク別の人数集計
    const academicHigh = classStudents.filter(s => s.academicMark === '◎').length;
    const academicLow = classStudents.filter(s => s.academicMark === '△').length;
    const lifeHigh = classStudents.filter(s => s.lifeMark === '◎').length;
    const lifeLow = classStudents.filter(s => s.lifeMark === '△').length;

    // クラス内の NG 違反をチェック
    const ngWarnings = new Map<string, { type: 'hard_ng' | 'soft_ng'; partnerName: string }>();
    for (const rel of relationships) {
        if (rel.type === 'must_together') continue;
        const aInClass = classData.studentIds.includes(rel.studentA);
        const bInClass = classData.studentIds.includes(rel.studentB);
        if (aInClass && bInClass) {
            const warnType = rel.type as 'hard_ng' | 'soft_ng';
            if (!ngWarnings.has(rel.studentA) || warnType === 'hard_ng') {
                ngWarnings.set(rel.studentA, { type: warnType, partnerName: students[rel.studentB]?.name || '' });
            }
            if (!ngWarnings.has(rel.studentB) || warnType === 'hard_ng') {
                ngWarnings.set(rel.studentB, { type: warnType, partnerName: students[rel.studentA]?.name || '' });
            }
        }
    }

    const hardNgCount = new Set(
        [...ngWarnings.entries()].filter(([, w]) => w.type === 'hard_ng').map(([id]) => id)
    ).size;
    const softNgCount = new Set(
        [...ngWarnings.entries()].filter(([, w]) => w.type === 'soft_ng').map(([id]) => id)
    ).size;

    // 旧クラスの分布
    const prevClassCounts = new Map<string, number>();
    for (const s of classStudents) {
        if (s.previousClass) {
            prevClassCounts.set(s.previousClass, (prevClassCounts.get(s.previousClass) || 0) + 1);
        }
    }

    const isUnassigned = classData.id === 'unassigned';

    // クラス別2列トグル: auto（20人超で2列） / single / double
    const [columnMode, setColumnMode] = useState<'auto' | 'single' | 'double'>('auto');
    const useDoubleColumn = columnMode === 'double' || (columnMode === 'auto' && classStudents.length > 20);

    const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
    const sortButtonRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const handleToggleSortMenu = useCallback(() => {
        setIsSortMenuOpen(prev => !prev);
    }, []);

    // 外側クリックで閉じる
    useEffect(() => {
        if (!isSortMenuOpen) return;
        const handleClick = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node) &&
                sortButtonRef.current && !sortButtonRef.current.contains(e.target as Node)) {
                setIsSortMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [isSortMenuOpen]);

    const sortedByIdIds = useMemo(() => {
        return [...classData.studentIds].sort((aId, bId) => {
            const a = students[aId];
            const b = students[bId];
            if (!a && !b) return 0;
            if (!a) return 1;
            if (!b) return -1;
            const k = cmpKana(a, b);
            if (k !== 0) return k;
            return String(a.id).localeCompare(String(b.id));
        });
    }, [classData.studentIds, students]);

    const sortedByPrevClassIds = useMemo(() => {
        return [...classData.studentIds].sort((aId, bId) => {
            const a = students[aId];
            const b = students[bId];
            if (!a && !b) return 0;
            if (!a) return 1;
            if (!b) return -1;
            const aPrev = String(a.previousClass || '');
            const bPrev = String(b.previousClass || '');
            if (aPrev !== bPrev) return aPrev.localeCompare(bPrev, 'ja', { numeric: true });
            const k = cmpKana(a, b);
            if (k !== 0) return k;
            return String(a.id).localeCompare(String(b.id));
        });
    }, [classData.studentIds, students]);

    const isSortedById = classData.studentIds.length > 1 && classData.studentIds.every((id, i) => id === sortedByIdIds[i]);
    const isSortedByPrevClass = classData.studentIds.length > 1 && !isSortedById && classData.studentIds.every((id, i) => id === sortedByPrevClassIds[i]);

    const renderStudentCard = (id: string) => {
        const student = students[id];
        if (!student) return null;
        const warning = ngWarnings.get(id);
        return (
            <div key={id} className="min-w-0">
                <StudentCard
                    student={student}
                    warningType={warning?.type}
                    ngPartnerName={warning?.partnerName}
                    relationLabels={relationLabels}
                    allPreviousClasses={allPreviousClasses}
                    onLockToggle={() => onStudentLockToggle?.(id)}
                    isCalculating={isCalculating}
                    isDndEnabled={isDndEnabled}
                    displayDensity={displayDensity}
                />
            </div>
        );
    };

    return (
        <div className={`flex flex-col rounded-xl border transition-colors flex-1 min-w-[260px] max-w-[420px] ${isOver ? 'bg-blue-50 border-blue-300' :
            isUnassigned ? 'bg-gray-50 border-dashed border-gray-300 print:hidden' :
                'bg-white border-gray-200'
            } print:w-[48%] print:shrink-0 print:break-inside-avoid print:border-gray-300`}>
            {/* ヘッダー */}
            <div className="px-3 py-2 border-b border-gray-100 group">
                {/* 1行目: クラス名 + 並び替え + 人数 */}
                <div className="flex items-center gap-2 justify-between">
                    <span
                        className={`text-sm font-bold text-gray-800 flex items-center gap-1 truncate ${!isUnassigned && onRenameClass ? 'cursor-text hover:bg-gray-100 px-1 -ml-1 rounded transition-colors' : ''}`}
                        onClick={() => {
                            if (isUnassigned || !onRenameClass) return;
                            const newName = prompt('クラス名を入力してください', classData.name);
                            if (newName && newName.trim()) {
                                onRenameClass(classData.id, newName.trim());
                            }
                        }}
                        title={!isUnassigned && onRenameClass ? 'クリックしてクラス名を変更' : undefined}
                    >
                        {classData.name}
                        {!isUnassigned && onRenameClass && (
                            <span className="text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity text-xs" aria-hidden="true">✏️</span>
                        )}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                        {!isUnassigned && classStudents.length > 0 && onReorderClass && (
                            <div className="relative">
                                <button
                                    ref={sortButtonRef}
                                    onClick={handleToggleSortMenu}
                                    className={`text-[10px] font-bold border outline-none shrink-0 rounded px-1.5 py-0.5 transition-colors shadow-sm flex items-center gap-1 whitespace-nowrap ${isSortedById || isSortedByPrevClass ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-gray-100 border-gray-200 text-gray-700 hover:bg-gray-200'}`}
                                >
                                    <span>↕</span>
                                    {isSortedByPrevClass ? '旧組→50音 ▼' : isSortedById ? '出席番号（50音）▼' : 'カスタム順 ▼'}
                                </button>
                                {isSortMenuOpen && (
                                    <div
                                        ref={menuRef}
                                        className="absolute top-full right-0 mt-1 z-50 w-[180px] rounded-lg border border-gray-200 bg-white shadow-xl py-1"
                                    >
                                        <button
                                            className={`w-full text-left px-3 py-2 text-sm bg-white text-gray-900 hover:bg-gray-50 active:bg-gray-100 transition-colors border-b border-gray-100 ${isSortedByPrevClass ? 'font-bold text-indigo-700 !bg-indigo-50' : ''}`}
                                            onClick={() => {
                                                onReorderClass(classData.id, sortedByPrevClassIds);
                                                setIsSortMenuOpen(false);
                                            }}
                                        >
                                            旧クラス→50音
                                        </button>
                                        <button
                                            className={`w-full text-left px-3 py-2 text-sm bg-white text-gray-900 hover:bg-gray-50 active:bg-gray-100 transition-colors ${isSortedById ? 'font-bold text-indigo-700 !bg-indigo-50' : ''}`}
                                            onClick={() => {
                                                onReorderClass(classData.id, sortedByIdIds);
                                                setIsSortMenuOpen(false);
                                            }}
                                        >
                                            出席番号（50音）
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                        <span className="text-xs font-medium text-gray-500">{classStudents.length}人</span>
                        {!isUnassigned && classStudents.length > 0 && (
                            <button
                                onClick={() => setColumnMode(prev => prev === 'auto' ? 'double' : prev === 'double' ? 'single' : 'auto')}
                                className="text-[10px] px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 transition-colors shrink-0"
                                title={`列表示: ${columnMode === 'auto' ? '自動' : columnMode === 'single' ? '1列固定' : '2列固定'}`}
                            >
                                {columnMode === 'auto' ? '≡自動' : columnMode === 'double' ? '⫼2列' : '|1列'}
                            </button>
                        )}
                    </div>
                </div>

                {/* 2行目（標準表示）: 旧クラスバッジ + NGバッジ（男女はヘッダーには出さず構成サマリに委ねる）*/}
                {displayDensity !== 'compact' && !isUnassigned && classStudents.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                        {Array.from(prevClassCounts.entries()).sort().map(([cls, count]) => {
                            const color = getPreviousClassColor(cls, allPreviousClasses);
                            return (
                                <span key={cls} className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shadow-sm ${color ? `${color.bg} ${color.text} ${color.border}` : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                    旧{cls}: {count}
                                </span>
                            );
                        })}
                        {hardNgCount > 0 && (
                            <span className="text-[10px] font-bold text-red-700 bg-red-200 px-2 py-0.5 rounded border border-red-400 shadow-sm animate-pulse">
                                🚫 {getRelationLabel(relationLabels, 'hard_ng')} {hardNgCount}
                            </span>
                        )}
                        {softNgCount > 0 && (
                            <span className="text-[9px] font-bold text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200">
                                ⚠ {getRelationLabel(relationLabels, 'soft_ng')} {softNgCount}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* 構成サマリ（showClassInfo=true の場合のみ表示） */}
            {showClassInfo && !isUnassigned && classStudents.length > 0 && (
                <div className="border-b border-blue-100 bg-blue-50/50 px-3 py-2 text-[11px] text-gray-700">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">男 / 女</span>
                            <span className="font-bold">
                                <span className="text-blue-600">{maleCount}</span>
                                <span className="text-gray-400 mx-0.5">/</span>
                                <span className="text-pink-600">{femaleCount}</span>
                            </span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">リーダー</span>
                            <span className="font-bold text-indigo-700">{leaderCount}人</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">配慮</span>
                            <span className={`font-bold ${needsCareCount > 0 ? 'text-amber-600' : 'text-gray-600'}`}>{needsCareCount}人</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">要配慮</span>
                            <span className={`font-bold ${careCount > 0 ? 'text-red-600' : 'text-gray-600'}`}>{careCount}人</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">学力 ◎/△</span>
                            <span className="font-bold">
                                <span className="text-blue-600">{academicHigh}</span>
                                <span className="text-gray-400 mx-0.5">/</span>
                                <span className="text-amber-600">{academicLow}</span>
                            </span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-gray-500">生活 ◎/△</span>
                            <span className="font-bold">
                                <span className="text-blue-600">{lifeHigh}</span>
                                <span className="text-gray-400 mx-0.5">/</span>
                                <span className="text-amber-600">{lifeLow}</span>
                            </span>
                        </div>
                    </div>
                    {(hardNgCount > 0 || softNgCount > 0) && (
                        <div className="mt-1.5 pt-1.5 border-t border-blue-100 flex gap-2">
                            {hardNgCount > 0 && (
                                <span className="text-[10px] font-bold text-red-600 bg-red-100 px-1.5 py-0.5 rounded">🚫 {getRelationLabel(relationLabels, 'hard_ng')} {hardNgCount}件</span>
                            )}
                            {softNgCount > 0 && (
                                <span className="text-[10px] font-bold text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded">⚠ {getRelationLabel(relationLabels, 'soft_ng')} {softNgCount}件</span>
                            )}
                        </div>
                    )}
                    <div className="mt-1.5 pt-1.5 border-t border-blue-100 flex flex-wrap gap-1">
                        {Array.from(prevClassCounts.entries())
                            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                            .map(([pc, count]) => (
                                <span key={pc} className="bg-white/80 border border-blue-200 px-1.5 py-0.5 rounded text-[10px] text-gray-700">
                                    旧{pc}組: {count}人
                                </span>
                            ))}
                    </div>
                </div>
            )}

            {/* カードリスト */}
            <div
                ref={setNodeRef}
                className={`flex-1 overflow-y-auto print:overflow-visible min-h-[120px] transition-colors ${displayDensity === 'compact' ? 'p-0.5' : 'p-2'}`}
            >
                {displayDensity === 'compact' && useDoubleColumn ? (
                    <div className="grid grid-cols-2 gap-x-1 gap-y-[1px]">
                        <SortableContext items={classData.studentIds} strategy={verticalListSortingStrategy}>
                            {classData.studentIds.map(id => renderStudentCard(id))}
                        </SortableContext>
                    </div>
                ) : useDoubleColumn ? (
                    <div className="grid grid-cols-2 gap-x-1 gap-y-1">
                        <SortableContext items={classData.studentIds} strategy={verticalListSortingStrategy}>
                            {classData.studentIds.map(id => renderStudentCard(id))}
                        </SortableContext>
                    </div>
                ) : (
                    <div className={displayDensity === 'compact' ? 'space-y-[1px]' : 'space-y-1.5'}>
                        <SortableContext items={classData.studentIds} strategy={verticalListSortingStrategy}>
                            {classData.studentIds.map(id => renderStudentCard(id))}
                        </SortableContext>
                    </div>
                )}

                {classData.studentIds.length === 0 && (
                    <div className="text-center text-xs text-gray-400 py-8">
                        生徒をここにドロップ
                    </div>
                )}
            </div>
        </div>
    );
}
