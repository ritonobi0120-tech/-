import type { BoardData, Student, Relationship, ConditionWeights } from '../types';

// --- ダミー生徒データ ---
export const initialStudents: Record<string, Student> = {};

// --- ダミー関係性 ---
export const initialRelationships: Relationship[] = [];

// --- デフォルトの重み ---
export const defaultWeights: ConditionWeights = {
    gender: 80,
    academic: 70,
    leader: 50,
    life: 40,
    care: 90,
    previousClass: 60,
};

// --- 初期ボードデータ ---
export function createInitialBoardData(): BoardData {
    return {
        students: initialStudents,
        classes: {
            class1: { id: 'class1', name: '1組', studentIds: [] },
            class2: { id: 'class2', name: '2組', studentIds: [] },
            class3: { id: 'class3', name: '3組', studentIds: [] },
            unassigned: { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: [] },
        },
        classOrder: ['class1', 'class2', 'class3', 'unassigned'],
        relationships: initialRelationships,
        conditionWeights: defaultWeights,
    };
}
