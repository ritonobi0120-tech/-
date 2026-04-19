/**
 * useProjectState – P0 (永続化) + P3 (Undo/Redo) を統合したカスタムフック
 *
 * - useReducer で全状態をアクション駆動で管理
 * - history stack (最大50手) で Undo/Redo
 * - localStorage に 1秒 throttle で自動保存
 * - JSON エクスポート/インポートで端末間持ち運び
 */
import { useReducer, useCallback, useEffect, useRef, useMemo, useState } from 'react';
import type { Student, Relationship, ClassData, ConditionWeights, ScoreBreakdown, RelationLabels } from '../types';
import { getPresetWeights } from '../presets';
import type { PresetKey } from '../presets';
import type { AssignmentPlan } from '../utils/planGenerator';
import { DEFAULT_RELATION_LABELS, normalizeRelationLabels } from '../utils/relationLabels';

// ============================================================
// ProjectState: 永続化対象の全データ
// ============================================================
export const CURRENT_SCHEMA_VERSION = 2;

interface ProjectState {
    schemaVersion: number;
    screen: 'home' | 'setup' | 'workspace' | 'students' | 'relationships' | 'weights';
    numClasses: number;
    students: Record<string, Student>;
    relationships: Relationship[];
    relationLabels: RelationLabels;
    selectedPreset: PresetKey;
    conditionWeights: ConditionWeights;
    activeTab: 'students' | 'relationships' | 'weights'; // 左ペインの現在タブ
    // Board 状態
    classes: Record<string, ClassData>;
    classOrder: string[];
    scoreBreakdown: ScoreBreakdown | null;
    // 比較案
    plans: AssignmentPlan[];
    showPlanComparison: boolean;
}

// ============================================================
// Action types (Undo/Redo 対象 = undoable フラグ付き)
// ============================================================
type ProjectAction =
    | { type: 'SET_SCREEN'; screen: ProjectState['screen'] }
    | { type: 'SET_TAB'; tab: ProjectState['activeTab'] }
    | { type: 'SET_NUM_CLASSES'; numClasses: number }
    // 生徒
    | { type: 'SET_STUDENTS'; students: Record<string, Student> }
    // 関係性
    | { type: 'SET_RELATIONSHIPS'; relationships: Relationship[] }
    | { type: 'SET_RELATION_LABELS'; relationLabels: RelationLabels }
    // 重み
    | { type: 'SET_PRESET'; preset: PresetKey; weights: ConditionWeights }
    | { type: 'SET_WEIGHTS'; weights: ConditionWeights }
    // ボード初期化
    | { type: 'INIT_BOARD'; classes: Record<string, ClassData>; classOrder: string[] }
    // ★ Undoable な操作
    | { type: 'AUTO_ASSIGN'; classes: Record<string, ClassData>; classOrder: string[]; breakdown: ScoreBreakdown }
    | { type: 'SELECT_PLAN'; classes: Record<string, ClassData>; classOrder: string[]; breakdown: ScoreBreakdown }
    | { type: 'SWAP_STUDENTS'; studentA: string; studentB: string; classA: string; classB: string }
    | { type: 'MOVE_STUDENT'; studentId: string; fromClass: string; toClass: string }
    | { type: 'DND_UPDATE_CLASSES'; classes: Record<string, ClassData> }
    | { type: 'SET_SCORE_BREAKDOWN'; breakdown: ScoreBreakdown | null }
    | { type: 'LOCK_STUDENT'; studentId: string }
    | { type: 'UNLOCK_STUDENT'; studentId: string }
    | { type: 'REBUILD_CLASSES'; numClasses: number }
    // 比較案
    | { type: 'SET_PLANS'; plans: AssignmentPlan[]; showPlanComparison: boolean }
    | { type: 'CLOSE_PLAN_COMPARISON' }
    // Undo/Redo
    | { type: 'UNDO' }
    | { type: 'REDO' }
    // ファイルからの復元
    | { type: 'RESTORE'; state: ProjectState }
    ;

// Undoable アクション判定
function isUndoable(action: ProjectAction): boolean {
    return ['AUTO_ASSIGN', 'SELECT_PLAN', 'SWAP_STUDENTS', 'MOVE_STUDENT', 'DND_UPDATE_CLASSES', 'LOCK_STUDENT', 'UNLOCK_STUDENT', 'REBUILD_CLASSES'].includes(action.type);
}

// ============================================================
// History を含む内部 State
// ============================================================
interface InternalState {
    current: ProjectState;
    past: ProjectState[];   // Undo stack
    future: ProjectState[]; // Redo stack
    lastSaved: number;      // 最終保存タイムスタンプ
}

const MAX_HISTORY = 50;
export const STORAGE_KEY = 'class-assignment-project';

// ============================================================
// デフォルト State
// ============================================================
function createDefaultState(): ProjectState {
    return {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screen: 'home',
        numClasses: 3,
        students: {},
        relationships: [],
        relationLabels: DEFAULT_RELATION_LABELS,
        selectedPreset: 'balanced',
        conditionWeights: getPresetWeights('balanced'),
        activeTab: 'students',
        classes: {},
        classOrder: [],
        scoreBreakdown: null,
        plans: [],
        showPlanComparison: false,
    };
}

function reconcileRelationships(
    relationships: Relationship[],
    students: Record<string, Student>,
): Relationship[] {
    const validIds = new Set(Object.keys(students));
    const seen = new Set<string>();

    return relationships.filter((rel) => {
        if (!validIds.has(rel.studentA) || !validIds.has(rel.studentB)) return false;
        if (rel.studentA === rel.studentB) return false;

        const [a, b] = rel.studentA < rel.studentB
            ? [rel.studentA, rel.studentB]
            : [rel.studentB, rel.studentA];
        const key = `${rel.type}:${a}:${b}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function reconcileClasses(
    classes: Record<string, ClassData>,
    classOrder: string[],
    students: Record<string, Student>,
): { classes: Record<string, ClassData>; classOrder: string[] } {
    if (Object.keys(classes).length === 0) {
        return { classes, classOrder };
    }

    const validIds = new Set(Object.keys(students));
    const assignedIds = new Set<string>();
    const orderedIds = classOrder.length > 0 ? [...classOrder] : Object.keys(classes);
    const remainingClassIds = Object.keys(classes).filter((id) => !orderedIds.includes(id));
    const nextOrder = [...orderedIds, ...remainingClassIds].filter((id) => id !== 'unassigned');
    const nextClasses: Record<string, ClassData> = {};

    for (const classId of nextOrder) {
        const classData = classes[classId];
        if (!classData) continue;

        const nextStudentIds = classData.studentIds.filter((id) => {
            if (!validIds.has(id) || assignedIds.has(id)) return false;
            assignedIds.add(id);
            return true;
        });

        nextClasses[classId] = {
            ...classData,
            studentIds: nextStudentIds,
        };
    }

    const unassignedIds = Object.keys(students).filter((id) => !assignedIds.has(id));
    nextClasses['unassigned'] = {
        id: 'unassigned',
        name: classes['unassigned']?.name || '一時置き場（仮置き）',
        studentIds: unassignedIds,
    };

    return {
        classes: nextClasses,
        classOrder: [...nextOrder, 'unassigned'],
    };
}

function reconcileStateForStudents(state: ProjectState, students: Record<string, Student>): ProjectState {
    const nextRelationships = reconcileRelationships(state.relationships, students);

    if (Object.keys(state.classes).length === 0) {
        return {
            ...state,
            students,
            relationships: nextRelationships,
            scoreBreakdown: null,
            plans: [],
            showPlanComparison: false,
        };
    }

    const { classes, classOrder } = reconcileClasses(state.classes, state.classOrder, students);
    return {
        ...state,
        students,
        relationships: nextRelationships,
        classes,
        classOrder,
        scoreBreakdown: null,
        plans: [],
        showPlanComparison: false,
    };
}

// ============================================================
// Reducer
// ============================================================
function projectReducer(state: InternalState, action: ProjectAction): InternalState {
    // UNDO
    if (action.type === 'UNDO') {
        if (state.past.length === 0) return state;
        const prev = state.past[state.past.length - 1];
        return {
            ...state,
            past: state.past.slice(0, -1),
            current: prev,
            future: [state.current, ...state.future].slice(0, MAX_HISTORY),
        };
    }

    // REDO
    if (action.type === 'REDO') {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        return {
            ...state,
            past: [...state.past, state.current].slice(-MAX_HISTORY),
            current: next,
            future: state.future.slice(1),
        };
    }

    // RESTORE (ファイルインポート時)
    if (action.type === 'RESTORE') {
        return {
            current: action.state,
            past: [],
            future: [],
            lastSaved: Date.now(),
        };
    }

    // 次の状態を計算
    const nextProject = applyAction(state.current, action);

    // Undoable なアクションの場合のみ履歴を保存
    if (isUndoable(action)) {
        return {
            past: [...state.past, state.current].slice(-MAX_HISTORY),
            current: nextProject,
            future: [],  // 新しいアクションが来たら Redo 消去
            lastSaved: state.lastSaved,
        };
    }

    return {
        ...state,
        current: nextProject,
    };
}

function applyAction(state: ProjectState, action: ProjectAction): ProjectState {
    switch (action.type) {
        case 'SET_SCREEN':
            return { ...state, screen: action.screen };

        case 'SET_TAB':
            return { ...state, activeTab: action.tab };

        case 'SET_NUM_CLASSES':
            return { ...state, numClasses: action.numClasses };

        case 'SET_STUDENTS':
            return reconcileStateForStudents(state, action.students);

        case 'SET_RELATIONSHIPS':
            return { ...state, relationships: action.relationships };

        case 'SET_RELATION_LABELS':
            return { ...state, relationLabels: normalizeRelationLabels(action.relationLabels) };

        case 'SET_PRESET':
            return { ...state, selectedPreset: action.preset, conditionWeights: action.weights };

        case 'SET_WEIGHTS':
            return { ...state, conditionWeights: action.weights };

        case 'INIT_BOARD':
            return { ...state, classes: action.classes, classOrder: action.classOrder };

        case 'AUTO_ASSIGN':
        case 'SELECT_PLAN':
            return {
                ...state,
                classes: action.classes,
                classOrder: action.classOrder,
                scoreBreakdown: action.breakdown,
            };

        case 'SWAP_STUDENTS': {
            const classAData = state.classes[action.classA];
            const classBData = state.classes[action.classB];
            if (!classAData || !classBData) return state;

            return {
                ...state,
                classes: {
                    ...state.classes,
                    [action.classA]: {
                        ...classAData,
                        studentIds: classAData.studentIds.map(id =>
                            id === action.studentA ? action.studentB : id
                        ),
                    },
                    [action.classB]: {
                        ...classBData,
                        studentIds: classBData.studentIds.map(id =>
                            id === action.studentB ? action.studentA : id
                        ),
                    },
                },
            };
        }

        case 'MOVE_STUDENT': {
            const fromData = state.classes[action.fromClass];
            const toData = state.classes[action.toClass];
            if (!fromData || !toData) return state;

            return {
                ...state,
                classes: {
                    ...state.classes,
                    [action.fromClass]: {
                        ...fromData,
                        studentIds: fromData.studentIds.filter(id => id !== action.studentId),
                    },
                    [action.toClass]: {
                        ...toData,
                        studentIds: [...toData.studentIds, action.studentId],
                    },
                },
            };
        }

        case 'DND_UPDATE_CLASSES':
            return { ...state, classes: action.classes };

        case 'SET_SCORE_BREAKDOWN':
            return { ...state, scoreBreakdown: action.breakdown };

        case 'LOCK_STUDENT':
            return {
                ...state,
                students: {
                    ...state.students,
                    [action.studentId]: { ...state.students[action.studentId], locked: true },
                },
            };

        case 'UNLOCK_STUDENT':
            return {
                ...state,
                students: {
                    ...state.students,
                    [action.studentId]: { ...state.students[action.studentId], locked: false },
                },
            };

        case 'SET_PLANS':
            return { ...state, plans: action.plans, showPlanComparison: action.showPlanComparison };

        case 'CLOSE_PLAN_COMPARISON':
            return { ...state, showPlanComparison: false };

        case 'REBUILD_CLASSES': {
            if (action.numClasses === state.numClasses) return state;

            const newClasses: Record<string, ClassData> = {};
            const allStudentIds = Object.keys(state.students);

            for (let i = 0; i < action.numClasses; i++) {
                const classId = `class${i + 1}`;
                newClasses[classId] = { id: classId, name: `${i + 1}組`, studentIds: [] };
            }
            // 全員を未割り当てにする
            newClasses['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: allStudentIds };

            const newClassOrder = [...Array.from({ length: action.numClasses }, (_, i) => `class${i + 1}`), 'unassigned'];

            return {
                ...state,
                numClasses: action.numClasses,
                classes: newClasses,
                classOrder: newClassOrder,
                scoreBreakdown: null, // 再構築したのでスコアはリセット
            };
        }

        default:
            return state;
    }
}

// ============================================================
// localStorage 永続化 と 互換性担保
// ============================================================
function migrateState(parsed: Partial<ProjectState>): ProjectState {
    const defaultState = createDefaultState();
    // 欠損フィールドをデフォルト値で補完
    return {
        ...defaultState,
        ...parsed,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        // ネストされたオブジェクトなどは必要ならここでマージや初期化を追加
        conditionWeights: parsed.conditionWeights || defaultState.conditionWeights,
        classes: parsed.classes || defaultState.classes,
        classOrder: parsed.classOrder || defaultState.classOrder,
        students: parsed.students || defaultState.students,
        relationships: parsed.relationships || defaultState.relationships,
        relationLabels: normalizeRelationLabels(parsed.relationLabels),
        plans: parsed.plans || defaultState.plans,
    } as ProjectState;
}

function loadFromStorage(): ProjectState | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        // 最低限のバリデーション
        if (parsed && typeof parsed.numClasses === 'number' && parsed.students) {
            return migrateState(parsed);
        }
    } catch {
        console.warn("Failed to load project state from localStorage");
    }
    return null;
}

function saveToStorage(state: ProjectState) {
    try {
        // 軽量化: plans内の詳細履歴や肥大化する可能性があるものは間引く
        const optimizedPlans = state.plans.map(p => ({
            ...p,
            // ログなどは保持せず classes と scores のみに絞る（Planの再生成でも構わないレベル）
            log: [],
        }));

        const stateToSave = {
            ...state,
            plans: optimizedPlans
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch (e) {
        console.warn("Storage quota exceeded or error on save", e);
    }
}

export function clearStoredProject() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
        console.warn("Failed to clear project state from localStorage", e);
    }
}

// ============================================================
// JSON ファイルエクスポート/インポート
// ============================================================
export function exportProjectJson(state: ProjectState) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `クラス編成_プロジェクト_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

export function importProjectJson(file: File): Promise<ProjectState> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target!.result as string);
                if (parsed && parsed.students) {
                    resolve(migrateState(parsed));
                } else {
                    reject(new Error('無効なプロジェクトファイルです'));
                }
            } catch {
                reject(new Error('ファイルの読み込みに失敗しました'));
            }
        };
        reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
        reader.readAsText(file);
    });
}

// ============================================================
// カスタムフック
// ============================================================
export function useProjectState(isCalculating: boolean = false) {
    const [now] = useState(() => Date.now());

    const initialState = useMemo((): InternalState => {
        // Date.now() などの副作用は useMemo 外または初期化のタイミングで行う
        const saved = loadFromStorage();
        return {
            current: saved || createDefaultState(),
            past: [],
            future: [],
            lastSaved: saved ? now : 0,
        };
    }, [now]);

    const [internal, dispatch] = useReducer(projectReducer, initialState);

    // ---- localStorage への自動保存 (1秒 throttle) ----
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastSavedRef = useRef<number>(internal.lastSaved);

    useEffect(() => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveToStorage(internal.current);
            lastSavedRef.current = Date.now();
        }, 1000);

        return () => {
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        };
    }, [internal]);

    // ---- リロード時の強制保存 ----
    useEffect(() => {
        const handleBeforeUnload = () => {
            saveToStorage(internal.current);
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [internal]);

    // ---- Ctrl+Z / Ctrl+Y ショートカット ----
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isCalculating) return; // 計算中はUIからのUndo/Redoブロック
            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                dispatch({ type: 'UNDO' });
            }
            if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
                e.preventDefault();
                dispatch({ type: 'REDO' });
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isCalculating]);

    // ---- 公開API ----
    const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
    const redo = useCallback(() => dispatch({ type: 'REDO' }), []);
    const canUndo = internal.past.length > 0;
    const canRedo = internal.future.length > 0;

    return {
        state: internal.current,
        dispatch,
        undo,
        redo,
        canUndo,
        canRedo,
        historySize: internal.past.length,
    };
}
