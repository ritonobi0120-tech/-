import { autoAssign } from './autoAssign';
import type { AssignResult } from './autoAssign';
import type { Student, Relationship, ConditionWeights, ClassData, ScoreBreakdown, AuditReport } from '../types';

export interface AssignmentPlan {
    id: string;
    label: string;
    classes: Record<string, ClassData>;
    classOrder: string[];
    scores: ScoreBreakdown;
    seed: number;
    executedIterations: number;
    audit: AuditReport;
    weightVariationLabel?: string; // 👈 追加
}

export function generateMultiplePlans(
    students: Record<string, Student>,
    numClasses: number,
    relationships: Relationship[],
    weights: ConditionWeights,
    planCount: number = 3,
    onProgress?: (current: number, total: number) => void,
    maxMillis?: number,
): AssignmentPlan[] {
    const labels = ['案A', '案B', '案C', '案D', '案E'];
    const plans: AssignmentPlan[] = [];

    for (let i = 0; i < planCount; i++) {
        if (onProgress) onProgress(i + 1, planCount);

        const seed = (i + 1) * 7919; // 異なるシードで異なる結果

        // ユーザーが分かりやすい意図的なバリエーションに変更
        let variedWeights: ConditionWeights;
        let weightVariationLabel = '';
        let planLabel = labels[i] || `案${i + 1}`;

        if (i === 0) {
            variedWeights = weights;
            planLabel = '案A';
            weightVariationLabel = '【基準】いつものバランス';
        } else if (i === 1) {
            variedWeights = { ...weights, previousClass: 100 };
            planLabel = '案B';
            weightVariationLabel = '【旧クラス重視】旧クラスを均等に散らす';
        } else if (i === 2) {
            variedWeights = { ...weights, care: 100 };
            planLabel = '案C';
            weightVariationLabel = '【配慮重視】配慮必要な児童の偏りを減らす';
        } else {
            variedWeights = {
                gender: clamp(weights.gender + randomVariation(15)),
                academic: clamp(weights.academic + randomVariation(15)),
                leader: clamp(weights.leader + randomVariation(15)),
                life: clamp(weights.life + randomVariation(15)),
                care: clamp(weights.care + randomVariation(10)),
                previousClass: clamp(weights.previousClass + randomVariation(10)),
            };
            weightVariationLabel = '【バリエーション】条件の微細な調整';
        }

        let result: AssignResult | null = null;
        let selectedSeed = seed;
        for (let attempt = 0; attempt < 5; attempt++) {
            const candidateSeed = seed + attempt * 104729;
            const candidate = autoAssign(students, numClasses, relationships, variedWeights, candidateSeed, undefined, maxMillis);
            if (!candidate.feasibility.feasible) continue;
            result = candidate;
            selectedSeed = candidateSeed;
            break;
        }

        if (!result) continue;

        const classes: Record<string, ClassData> = {};
        const classOrder: string[] = [];

        for (let c = 0; c < numClasses; c++) {
            const classId = `class${c + 1}`;
            classes[classId] = { id: classId, name: `${c + 1}組`, studentIds: result.classes[classId] || [] };
            classOrder.push(classId);
        }

        const assignedIds = new Set(Object.values(result.classes).flat());
        const unassignedIds = Object.keys(students).filter(id => !assignedIds.has(id));
        classes['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: unassignedIds };
        classOrder.push('unassigned');

        plans.push({
            id: `plan_${i}`,
            label: planLabel,
            classes,
            classOrder,
            scores: result.breakdown,
            seed: selectedSeed,
            executedIterations: result.executedIterations,
            audit: result.audit,
            weightVariationLabel,
        });
    }

    plans.sort((a, b) => a.scores.total - b.scores.total);
    return plans;
}

function randomVariation(range: number): number {
    return Math.floor(Math.random() * range * 2) - range;
}

function clamp(v: number): number {
    return Math.max(0, Math.min(100, v));
}
