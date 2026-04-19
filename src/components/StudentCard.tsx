import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { RelationLabels, Student } from '../types';
import { getPreviousClassColor } from '../types';
import { getRelationLabel } from '../utils/relationLabels';

interface StudentCardProps {
    student: Student;
    warningType?: 'hard_ng' | 'soft_ng';
    ngPartnerName?: string;
    relationLabels: RelationLabels;
    allPreviousClasses: string[];
    onLockToggle?: () => void;
    isCalculating?: boolean; // 👈 計算中ブロック用
    isDndEnabled?: boolean;
    displayDensity?: 'normal' | 'compact';
}

export function StudentCard({ student, warningType, ngPartnerName, relationLabels, allPreviousClasses, onLockToggle, isCalculating, isDndEnabled, displayDensity }: StudentCardProps) {
    const isLocked = student.locked === true;

    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: student.id, disabled: isLocked || !isDndEnabled });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    const prevClassColor = getPreviousClassColor(student.previousClass, allPreviousClasses);

    // 境界線のスタイル
    const borderClass = isLocked
        ? 'border-amber-400 bg-amber-50/50 ring-1 ring-amber-200'
        : warningType === 'hard_ng' ? 'border-red-500 bg-red-50 ring-2 ring-red-400 shadow-red-200 shadow-md'
            : warningType === 'soft_ng' ? 'border-amber-400 bg-amber-50'
                : 'border-gray-200 hover:shadow-md hover:border-blue-300';

    const tooltipText = `${student.name || '(未入力)'} (${student.gender === 'male' ? '男子' : student.gender === 'female' ? '女子' : '不明'})\n` +
        `旧クラス: ${student.previousClass || '-'}\n` +
        (student.academicMark ? `学力: ${student.academicMark}\n` : '') +
        (student.lifeMark ? `生活: ${student.lifeMark}\n` : '') +
        (student.leaderMark === '○' ? `リーダー\n` : '') +
        (student.needsCare ? `配慮必要\n` : '');

    return (
        <div
            ref={setNodeRef}
            style={style}
            title={displayDensity === 'compact' ? tooltipText : undefined}
            className={`relative rounded border bg-white shadow-sm transition-all flex flex-col justify-center overflow-hidden group select-none ${isLocked ? 'cursor-default' : isDndEnabled ? 'cursor-grab active:cursor-grabbing hover:border-blue-300' : ''} ${borderClass} ${displayDensity === 'compact' ? 'h-[18px] border-b-gray-200 border-t-0 border-x-0 rounded-none shadow-none text-[10px]' : ''}`}
            {...(isDndEnabled && !isLocked ? { ...attributes, ...listeners } : {})}
        >
            {/* ロック状態のオーバーレイマーク */}
            {isLocked && (
                <div className="absolute -top-1 -left-1 w-5 h-5 bg-amber-500 rounded-full flex items-center justify-center text-white text-[10px] z-10">
                    🔒
                </div>
            )}

            {/* 旧クラスの色帯（左端・ハンドルより内側） */}
            {prevClassColor && (
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${prevClassColor.dot}`} />
            )}

            <div className="flex w-full items-stretch">
                <div className={`flex-1 min-w-0 ${displayDensity === 'compact' ? 'px-1.5 py-0' : ''}`}>
                    {displayDensity === 'compact' ? (
                        /* コンパクトモード: 極限まで切り詰め、詳細はホバーで */
                        <div className="flex items-center justify-between gap-1 leading-none h-full">
                            <div className="flex items-center gap-1 min-w-0 flex-1">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${student.gender === 'male' ? 'bg-blue-400' : 'bg-pink-400'}`} />
                                <span className="text-[11px] font-medium text-gray-800 truncate leading-none pt-[1px]">{student.name || '(未入力)'}</span>
                            </div>
                            <div className="flex items-center shrink-0">
                                {onLockToggle && (
                                    <button
                                        onClick={(e) => { e.stopPropagation(); if (isCalculating) return; onLockToggle(); }}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        disabled={isCalculating}
                                        className={`shrink-0 flex items-center justify-center w-[16px] h-[16px] rounded transition-all ${isLocked ? 'text-amber-500 bg-amber-100' : 'text-gray-300 hover:text-gray-600 opacity-0 group-hover:opacity-100'} ${isCalculating ? 'opacity-50 cursor-not-allowed' : ''}`}
                                        title={isLocked ? 'ロック解除' : 'ロック'}
                                    >
                                        {isLocked ? (
                                            <svg className="w-[11px] h-[11px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                                        ) : (
                                            <svg className="w-[11px] h-[11px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"></path></svg>
                                        )}
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        /* 標準モード: 既存の表示形式 */
                        <div className="px-3 py-2 pl-4">
                            {/* 上段: 性別ドット + 名前 + ロック + マーク */}
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${student.gender === 'male' ? 'bg-blue-400' : 'bg-pink-400'}`} />
                                    <span className="text-sm font-medium text-gray-800 truncate">{student.name || '(未入力)'}</span>
                                    {onLockToggle && (
                                        <button
                                            onClick={(e) => { e.stopPropagation(); if (isCalculating) return; onLockToggle(); }}
                                            onPointerDown={(e) => e.stopPropagation()}
                                            disabled={isCalculating}
                                            className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border transition-all ${isLocked ? 'text-amber-700 bg-amber-100 border-amber-300 font-bold' : 'text-gray-500 bg-gray-50 border-gray-200 hover:bg-gray-100'} ${isCalculating ? 'opacity-50 cursor-not-allowed' : ''}`}
                                            title={isLocked ? 'ロックを解除して移動可能にする' : 'このクラスに固定する'}
                                        >
                                            {isLocked ? '🔒 固定中' : '🔓 固定する'}
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    {student.academicMark && (
                                        <span className={`text-[10px] font-bold px-1 rounded ${student.academicMark === '◎' ? 'text-blue-600 bg-blue-50' :
                                            student.academicMark === '○' ? 'text-green-600 bg-green-50' :
                                                'text-amber-600 bg-amber-50'
                                            }`}>学{student.academicMark}</span>
                                    )}
                                    {student.lifeMark && (
                                        <span className={`text-[10px] font-bold px-1 rounded ${student.lifeMark === '◎' ? 'text-blue-600 bg-blue-50' :
                                            student.lifeMark === '○' ? 'text-green-600 bg-green-50' :
                                                'text-amber-600 bg-amber-50'
                                            }`}>生{student.lifeMark}</span>
                                    )}
                                </div>
                            </div>

                            {/* 下段: 旧クラス・リーダー・ふりがな・配慮 */}
                            <div className="mt-1 flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1 min-w-0">
                                    <span className={`text-xs px-1.5 py-0.5 rounded ${prevClassColor?.bg || 'bg-gray-100'} ${prevClassColor?.text || 'text-gray-600'} shrink-0`} title="旧クラス">
                                        {student.previousClass || '-'}組
                                    </span>
                                    {student.leaderMark === '○' && (
                                        <span className="text-xs text-indigo-500 font-bold shrink-0" title="リーダー素質あり">👑</span>
                                    )}
                                    <span className="text-[10px] text-gray-400 truncate hidden sm:block">
                                        {student.furigana}
                                    </span>
                                </div>
                                {((student.tags && student.tags.length > 0) || student.needsCare) && (
                                    <span className="text-xs shrink-0" title={student.supportNeeds || '配慮事項あり'}>⚠️</span>
                                )}
                            </div>
                        </div>
                    )}

                    {/* NG警告 */}
                    {warningType && ngPartnerName && (
                        <div className={`mt-1 font-bold ${warningType === 'hard_ng' ? 'text-xs text-red-700 bg-red-100 px-2 py-0.5 rounded' : 'text-[10px] text-amber-600'
                            }`}>
                            {warningType === 'hard_ng' ? '🚫' : '⚠'} {ngPartnerName} と{getRelationLabel(relationLabels, warningType)}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ドラッグ中のオーバーレイ用
export function StudentCardOverlay({ student, allPreviousClasses }: { student: Student; allPreviousClasses: string[] }) {
    const prevClassColor = getPreviousClassColor(student.previousClass, allPreviousClasses);
    return (
        <div className="relative rounded-lg border border-blue-400 bg-white shadow-xl px-3 py-2 pl-4 w-64">
            {prevClassColor && (
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 rounded-l-lg ${prevClassColor.dot}`} />
            )}
            <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${student.gender === 'male' ? 'bg-blue-400' : 'bg-pink-400'}`} />
                <span className="text-sm font-medium text-gray-800">{student.name || '(未入力)'}</span>
            </div>
        </div>
    );
}
