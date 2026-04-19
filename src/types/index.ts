export type Gender = 'male' | 'female';
export type RelationType = 'hard_ng' | 'soft_ng' | 'must_together';
export type EvalMark = '' | '◎' | '○' | '△';

export interface RelationLabels {
    hard_ng: string;
    soft_ng: string;
    must_together: string;
}

export interface Student {
    id: string;
    name: string;
    furigana: string;
    gender: Gender;
    studentNumber: number;
    academicMark: EvalMark;
    lifeMark: EvalMark;
    leaderMark: '' | '○';
    needsCare: boolean;
    supportNeeds: string;
    previousClass: string;
    tags: string[];
    customFields: Record<string, string>;
    locked?: boolean;  // 部分ロック: trueならスワップ対象外
}

export function markToScore(mark: EvalMark): number {
    switch (mark) {
        case '◎': return 3;
        case '○': return 2;
        case '△': return 1;
        default: return 2; // 未入力('')は中央値（普通）として扱う
    }
}

export function leaderMarkToScore(mark: '' | '○'): number {
    return mark === '○' ? 1 : 0;
}

const CLASS_COLORS = [
    { bg: 'bg-rose-100', border: 'border-rose-300', text: 'text-rose-700', dot: 'bg-rose-400' },
    { bg: 'bg-sky-100', border: 'border-sky-300', text: 'text-sky-700', dot: 'bg-sky-400' },
    { bg: 'bg-amber-100', border: 'border-amber-300', text: 'text-amber-700', dot: 'bg-amber-400' },
    { bg: 'bg-emerald-100', border: 'border-emerald-300', text: 'text-emerald-700', dot: 'bg-emerald-400' },
    { bg: 'bg-violet-100', border: 'border-violet-300', text: 'text-violet-700', dot: 'bg-violet-400' },
    { bg: 'bg-orange-100', border: 'border-orange-300', text: 'text-orange-700', dot: 'bg-orange-400' },
    { bg: 'bg-cyan-100', border: 'border-cyan-300', text: 'text-cyan-700', dot: 'bg-cyan-400' },
    { bg: 'bg-pink-100', border: 'border-pink-300', text: 'text-pink-700', dot: 'bg-pink-400' },
];

export function getPreviousClassColor(previousClass: string, allClasses: string[]) {
    if (!previousClass) return null;
    const idx = allClasses.indexOf(previousClass);
    if (idx < 0) return null;
    return CLASS_COLORS[idx % CLASS_COLORS.length];
}

export interface Relationship {
    id: string;
    studentA: string;
    studentB: string;
    type: RelationType;
    reason: string;
}

export interface ClassData {
    id: string;
    name: string;
    studentIds: string[];
}

export interface BoardData {
    students: Record<string, Student>;
    classes: Record<string, ClassData>;
    classOrder: string[];
    relationships: Relationship[];
    relationLabels?: RelationLabels;
    conditionWeights: ConditionWeights;
}

export interface ConditionWeights {
    gender: number;
    academic: number;
    leader: number;
    life: number;
    care: number;
    previousClass: number;  // 旧クラス分散の重み
}

/** スコア内訳（説明可能性のため） */
export interface ScoreBreakdown {
    total: number;
    gender: number;
    academicAvg: number;
    academicDist: number;   // 学力帯の分布均等
    leader: number;
    life: number;
    care: number;
    previousClass: number;
    softNg: number;
    softNgViolations?: number; // ←これを追加
    sizeBalance: number;
    hardNgViolations: number;
    mustTogetherViolations: number;
}

/** 実現可能性チェックの結果 */
export interface FeasibilityResult {
    feasible: boolean;
    errors: string[];
    warnings: string[];
}

/** 監査レポート用：違反ペア情報 */
export interface ViolationPair {
    studentAId: string;
    studentAName: string;
    studentBId: string;
    studentBName: string;
    classId: string;
    className: string;
}

/** 監査レポート用：各クラスの集計情報 */
export interface ClassSummaryAudit {
    classId: string;
    className: string;
    size: number;
    male: number;
    female: number;
    care: number;
    academic: Record<string, number>;
    previousClass: Record<string, number>;
}

/** 監査レポート用：偏差（最大値-最小値）サマリー */
export interface DeviationSummaryAudit {
    gender: number;
    care: number;
    previousClass: Record<string, number>;
}

/** 監査レポート（Audit Report） */
export interface AuditReport {
    hardViolations: {
        hardNg: number;
        mustTogetherBreak: number;
        lockedMoved: number;
    };
    softViolations: {
        count: number;
        pairs: ViolationPair[];
    };
    classSummaries: Record<string, ClassSummaryAudit>;
    deviationSummary: DeviationSummaryAudit;
    scoreBreakdown: ScoreBreakdown;
}
