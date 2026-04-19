import { useState, useCallback, useMemo } from 'react';
import {
    DndContext,
    DragOverlay,
    closestCorners,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import type {
    DragStartEvent,
    DragOverEvent,
    DragEndEvent
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { ClassColumn } from './ClassColumn';
import { StudentCardOverlay } from './StudentCard';
import type { ClassData, Student, Relationship, RelationLabels } from '../types';
import { getRelationLabel } from '../utils/relationLabels';
export type DisplayDensity = 'normal' | 'compact';

interface BoardProps {
    classes: Record<string, ClassData>;
    classOrder: string[];
    students: Record<string, Student>;
    relationships: Relationship[];
    relationLabels: RelationLabels;
    onClassesUpdate: (newClasses: Record<string, ClassData>, newClassOrder: string[]) => void;
    onLogAction: (action: string) => void;
    onStudentLockToggle?: (studentId: string) => void;
    isCalculating?: boolean;
    isDndEnabled?: boolean;
    displayDensity?: 'normal' | 'compact';
    showUnassigned?: boolean;
    showClassInfo?: boolean;
    twoRowLayout?: boolean;
}

export function Board({
    classes,
    classOrder,
    students,
    relationships,
    relationLabels,
    onClassesUpdate,
    onLogAction,
    isCalculating,
    isDndEnabled,
    onStudentLockToggle,
    displayDensity = 'normal',
    showUnassigned = true,
    showClassInfo = false,
    twoRowLayout = false,
}: BoardProps) {

    const [activeId, setActiveId] = useState<string | null>(null);
    const [blockMessage, setBlockMessage] = useState<string | null>(null);

    // boardDataをpropsから構築
    const boardData = useMemo(() => ({
        classes,
        classOrder,
        students,
        relationships,
    }), [classes, classOrder, students, relationships]);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    // 外部からの更新コールバックを呼ぶ（DnD完了時のみ利用）
    const commitBoardData = useCallback((newData: { classes: Record<string, ClassData>, classOrder: string[] }) => {
        onClassesUpdate(newData.classes, newData.classOrder);
        onLogAction('クラス編成を変更');
    }, [onClassesUpdate, onLogAction]);

    // 全旧クラスのリスト（色分け用）
    const allPreviousClasses = useMemo(() => {
        const set = new Set<string>();
        for (const s of Object.values(boardData.students)) {
            if (s.previousClass) set.add(s.previousClass);
        }
        return Array.from(set).sort();
    }, [boardData.students]);

    // --- Hard NG チェック ---
    const findClass = (studentId: string): string | null => {
        for (const [classId, classData] of Object.entries(boardData.classes)) {
            if (classData.studentIds.includes(studentId)) return classId;
        }
        return null;
    };

    const checkHardNg = (studentId: string, targetClassId: string): string | null => {
        const targetStudents = boardData.classes[targetClassId]?.studentIds || [];
        for (const rel of boardData.relationships) {
            if (rel.type !== 'hard_ng') continue;
            if (rel.studentA === studentId && targetStudents.includes(rel.studentB)) {
                return `🚫 ${boardData.students[studentId]?.name} と ${boardData.students[rel.studentB]?.name} は${getRelationLabel(relationLabels, 'hard_ng')}です`;
            }
            if (rel.studentB === studentId && targetStudents.includes(rel.studentA)) {
                return `🚫 ${boardData.students[studentId]?.name} と ${boardData.students[rel.studentA]?.name} は${getRelationLabel(relationLabels, 'hard_ng')}です`;
            }
        }
        return null;
    };

    // MustTogether 違反検出
    const getMustTogetherViolations = () => {
        const violations: { studentIds: [string, string]; classNames: [string, string] }[] = [];
        for (const rel of boardData.relationships) {
            if (rel.type !== 'must_together') continue;
            const classA = findClass(rel.studentA);
            const classB = findClass(rel.studentB);
            if (classA && classB && classA !== classB && classA !== 'unassigned' && classB !== 'unassigned') {
                violations.push({
                    studentIds: [rel.studentA, rel.studentB],
                    classNames: [boardData.classes[classA].name, boardData.classes[classB].name],
                });
            }
        }
        return violations;
    };

    // --- ドラッグ処理 ---
    const handleDragStart = (event: DragStartEvent) => {
        if (isCalculating || !isDndEnabled) return; // 計算中ガード
        setActiveId(event.active.id as string);
        setBlockMessage(null);
    };

    const handleDragOver = (event: DragOverEvent) => {
        if (isCalculating || !isDndEnabled) return; // 計算中ガード
        const { active, over } = event;
        if (!over) return;

        const activeStudentId = active.id as string;
        const overId = over.id as string;

        const activeClassId = findClass(activeStudentId);
        const overClassId = boardData.classes[overId] ? overId : findClass(overId);

        if (!activeClassId || !overClassId || activeClassId === overClassId) return;

        // Hard NG チェック
        const ngMessage = checkHardNg(activeStudentId, overClassId);
        if (ngMessage) {
            setBlockMessage(ngMessage);
            return;
        }
        setBlockMessage(null);

        // ドラッグオーバー中はローカルのstate（setBoardData）のみ更新し、
        // 親のヒストリー（onBoardDataChange）は汚さない
        // NOTE: ここでは直接propsのclassesを更新するのではなく、一時的な状態を保持する必要があるが、
        // 現在の設計では直接propsを更新する形になっているため、このロジックはhandleDragEndに統合されるべき。
        // または、ドラッグ中のプレビューはDndContextのDragOverlayで表現し、
        // 実際のデータ変更はDragEndで行うのが一般的。
        // ここでは、既存のロジックを維持しつつ、commitBoardDataを呼ばない形にする。
        // ただし、このhandleDragOverでのsetBoardDataは、親のpropsを直接変更しないため、
        // 実際には視覚的な変更は起きない。DragOverlayがその役割を担う。
        // この部分は、Dnd-kitのSortableContextと組み合わせることでより自然に実装できる。
        // 現状は、DragOverlayで視覚的なフィードバックを提供し、DragEndで実際のデータ変更を行う。
    };

    const handleDragEnd = (event: DragEndEvent) => {
        if (isCalculating || !isDndEnabled) return; // 計算中ガード
        const { active, over } = event;
        setActiveId(null);
        setTimeout(() => setBlockMessage(null), 2000);

        if (!over) return;

        const activeStudentId = active.id as string;
        const overId = over.id as string;

        if (activeStudentId === overId) return;

        const currentClasses = { ...boardData.classes };
        const activeClassId = findClass(activeStudentId);
        const overClassId = boardData.classes[overId] ? overId : findClass(overId);

        if (!activeClassId || !overClassId) return;

        // Hard NG チェック
        const ngMessage = checkHardNg(activeStudentId, overClassId);
        if (ngMessage) {
            setBlockMessage(ngMessage);
            return;
        }

        let newClasses = { ...currentClasses };
        const newClassOrder = [...boardData.classOrder];

        if (activeClassId === overClassId) {
            // 同じクラス内の並べ替え
            const targetClass = newClasses[activeClassId];
            const activeIndex = targetClass.studentIds.indexOf(activeStudentId);
            const overIndex = targetClass.studentIds.indexOf(overId);

            if (activeIndex !== overIndex && overIndex !== -1) {
                const newStudentIds = arrayMove(targetClass.studentIds, activeIndex, overIndex);
                newClasses = {
                    ...newClasses,
                    [activeClassId]: { ...targetClass, studentIds: newStudentIds },
                };
                commitBoardData({ ...boardData, classes: newClasses, classOrder: newClassOrder });
            }
        } else {
            // 異なるクラスへの移動
            const sourceClass = newClasses[activeClassId];
            const targetClass = newClasses[overClassId];

            const newSourceIds = sourceClass.studentIds.filter(id => id !== activeStudentId);
            const newTargetIds = [...targetClass.studentIds];

            const overIndex = targetClass.studentIds.indexOf(overId);
            const insertIndex = overIndex >= 0 ? overIndex : targetClass.studentIds.length;

            if (!newTargetIds.includes(activeStudentId)) {
                newTargetIds.splice(insertIndex, 0, activeStudentId);
            }

            newClasses = {
                ...newClasses,
                [activeClassId]: { ...sourceClass, studentIds: newSourceIds },
                [overClassId]: { ...targetClass, studentIds: newTargetIds },
            };
            commitBoardData({ ...boardData, classes: newClasses, classOrder: newClassOrder });
        }
    };

    const activeStudent = activeId ? boardData.students[activeId] : null;
    const mustTogetherViolations = getMustTogetherViolations();

    const [showSoftNgDetails, setShowSoftNgDetails] = useState(false);

    // --- Soft NG 違反計算 ---
    const getSoftNgViolations = () => {
        const violations: { studentIds: [string, string]; classNames: [string, string] }[] = [];
        for (const rel of boardData.relationships) {
            if (rel.type !== 'soft_ng') continue;

            let classA: string | null = null;
            let classB: string | null = null;
            for (const [cId, cData] of Object.entries(boardData.classes)) {
                if (cData.studentIds.includes(rel.studentA)) classA = cId;
                if (cData.studentIds.includes(rel.studentB)) classB = cId;
            }

            if (classA && classB && classA === classB && classA !== 'unassigned') {
                violations.push({
                    studentIds: [rel.studentA, rel.studentB],
                    classNames: [boardData.classes[classA].name, boardData.classes[classB].name],
                });
            }
        }
        return violations;
    };

    const softNgViolations = getSoftNgViolations();

    // クラスごとにグルーピング
    const softNgByClass = softNgViolations.reduce((acc, v) => {
        const cName = v.classNames[0];
        if (!acc[cName]) acc[cName] = [];
        acc[cName].push(v);
        return acc;
    }, {} as Record<string, typeof softNgViolations>);

    // --- Hard NG 違反計算（同じクラスに配置されたペア） ---
    const getHardNgViolations = () => {
        const violations: { studentIds: [string, string]; className: string }[] = [];
        for (const rel of boardData.relationships) {
            if (rel.type !== 'hard_ng') continue;
            for (const [cId, cData] of Object.entries(boardData.classes)) {
                if (cId === 'unassigned') continue;
                if (cData.studentIds.includes(rel.studentA) && cData.studentIds.includes(rel.studentB)) {
                    violations.push({
                        studentIds: [rel.studentA, rel.studentB],
                        className: cData.name,
                    });
                }
            }
        }
        return violations;
    };
    const hardNgViolations = getHardNgViolations();

    return (
        <div className="flex flex-col h-full bg-slate-50 relative">

            {/* HardNG違反 固定警告バー */}
            {hardNgViolations.length > 0 && (
                <div className="mx-4 mt-2 p-3 bg-red-100 border-2 border-red-500 rounded-lg shrink-0 animate-pulse">
                    <div className="flex items-center gap-2 text-red-800 font-bold text-sm">
                        <span className="text-lg">🚫</span>
                        <span>{getRelationLabel(relationLabels, 'hard_ng')}違反が {hardNgViolations.length}件 あります — 編成を採用する前に必ず解消してください</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {hardNgViolations.map((v, i) => (
                            <span key={i} className="bg-white px-2 py-1 rounded border border-red-300 shadow-sm text-sm text-red-800 font-medium whitespace-nowrap">
                                {boardData.students[v.studentIds[0]]?.name} と {boardData.students[v.studentIds[1]]?.name}
                                <span className="text-red-500 ml-1 text-xs">（{v.className}）</span>
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* isCalculating時に表示する薄いオーバーレイ */}
            {isCalculating && (
                <div className="absolute inset-x-0 bottom-0 top-[60px] bg-white/50 backdrop-blur-[1px] z-50 flex items-center justify-center pointer-events-none rounded-b-xl border border-white/50">
                    <div className="bg-white/90 px-6 py-4 rounded-2xl shadow-xl flex items-center gap-4 animate-fade-in border border-gray-100">
                        <div className="w-6 h-6 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <div className="font-bold text-gray-800 tracking-wide text-sm">
                            計算中...
                        </div>
                    </div>
                </div>
            )}

            {blockMessage && (
                <div className="mx-4 mt-2 p-3 bg-red-100 text-red-800 border border-red-300 rounded-lg text-sm font-medium animate-pulse">
                    {blockMessage}
                </div>
            )}

            {mustTogetherViolations.length > 0 && (
                <div className="mx-4 mt-2 p-3 bg-amber-50 text-amber-800 border border-amber-300 rounded-lg text-sm shrink-0">
                    <span className="font-bold">⚠ 「一緒にする」条件の違反:</span>
                    {mustTogetherViolations.map((v, i) => (
                        <span key={i} className="ml-2">
                            {boardData.students[v.studentIds[0]]?.name} と {boardData.students[v.studentIds[1]]?.name}
                            （{v.classNames[0]} / {v.classNames[1]}）
                        </span>
                    ))}
                </div>
            )}

            {softNgViolations.length > 0 && (
                <div className="mx-4 mt-2 bg-yellow-50 border border-yellow-300 rounded-lg overflow-hidden shrink-0">
                    <div
                        className="p-3 flex items-center justify-between cursor-pointer hover:bg-yellow-100 transition-colors"
                        onClick={() => setShowSoftNgDetails(!showSoftNgDetails)}
                    >
                        <div className="flex items-center gap-2 text-yellow-800 text-sm font-bold">
                            <span>⚠</span>
                            <span>{softNgViolations.length}件の{getRelationLabel(relationLabels, 'soft_ng')}ペアが同じクラスになっています</span>
                            <span className="text-xs font-normal text-yellow-700 ml-2 hidden sm:inline">（ソフト制約は許容設定です。あくまで参考としてご確認ください）</span>
                        </div>
                        <div className="text-yellow-800 text-sm font-medium">
                            {showSoftNgDetails ? '▲ 閉じる' : '▼ 一覧を見る'}
                        </div>
                    </div>
                    {showSoftNgDetails && (
                        <div className="p-3 border-t border-yellow-200 bg-white/60 text-sm text-yellow-900 grid gap-3">
                            {Object.entries(softNgByClass).map(([className, pairs]) => (
                                <div key={className} className="flex gap-2 items-start opacity-0 animate-[fadeIn_0.2s_ease-out_forwards]">
                                    <span className="font-bold w-12 shrink-0 pt-0.5">{className}:</span>
                                    <div className="flex flex-wrap gap-2">
                                        {pairs.map((p, i) => (
                                            <span key={i} className="bg-white px-2 py-1 rounded border border-yellow-200 shadow-sm whitespace-nowrap">
                                                {boardData.students[p.studentIds[0]]?.name} と {boardData.students[p.studentIds[1]]?.name}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}


            <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
            >
                <div className={`flex-1 p-4 overflow-x-auto print:flex-wrap print:overflow-visible print:p-0 print:gap-6 ${twoRowLayout
                    ? 'flex flex-wrap gap-4 content-start overflow-y-auto'
                    : 'flex gap-4'
                    }`}>
                    {(() => {
                        // 2段レイアウト用の計算（ループ外で1回だけ）
                        const realClassCount = boardData.classOrder.filter(c => c !== 'unassigned').length;
                        const colsPerRow = twoRowLayout ? Math.ceil(realClassCount / 2) : undefined;

                        return boardData.classOrder.map(classId => {
                            // 仮置き場を非表示にする設定の時はレンダリングしない
                            if (classId === 'unassigned' && !showUnassigned) return null;

                            const classData = boardData.classes[classId];
                            if (!classData) return null;

                            return (
                                <div
                                    key={classId}
                                    className={twoRowLayout && classId !== 'unassigned' ? 'shrink-0' : ''}
                                    style={twoRowLayout && classId !== 'unassigned' && colsPerRow ? {
                                        width: `calc((100% - ${(colsPerRow - 1) * 16}px) / ${colsPerRow})`,
                                        minWidth: '200px',
                                    } : undefined}
                                >
                                    <ClassColumn
                                        classData={classData}
                                        students={boardData.students}
                                        relationships={boardData.relationships}
                                        relationLabels={relationLabels}
                                        allPreviousClasses={allPreviousClasses}
                                        onStudentLockToggle={onStudentLockToggle}
                                        isCalculating={isCalculating}
                                        isDndEnabled={isDndEnabled}
                                        displayDensity={displayDensity}
                                        showClassInfo={showClassInfo}
                                        onRenameClass={(cId, newName) => {
                                            const nextClasses = {
                                                ...boardData.classes,
                                                [cId]: { ...boardData.classes[cId], name: newName }
                                            };
                                            commitBoardData({ ...boardData, classes: nextClasses });
                                        }}
                                        onReorderClass={(cId, newStudentIds) => {
                                            const nextClasses = {
                                                ...boardData.classes,
                                                [cId]: { ...boardData.classes[cId], studentIds: newStudentIds }
                                            };
                                            commitBoardData({ ...boardData, classes: nextClasses });
                                        }}
                                    />
                                </div>
                            );
                        });
                    })()}
                </div>

                <DragOverlay>
                    {activeStudent ? <StudentCardOverlay student={activeStudent} allPreviousClasses={allPreviousClasses} /> : null}
                </DragOverlay>
            </DndContext>
        </div>
    );
}
