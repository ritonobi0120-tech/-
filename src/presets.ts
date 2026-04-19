import type { ConditionWeights } from './types';

// ============================================================
// プリセット: 先生が選ぶ「ねらい」3択
// ============================================================
export type PresetKey = 'balanced' | 'care' | 'reset';

export const PRESETS: Record<PresetKey, {
    label: string;
    emoji: string;
    description: string;
    detail: string;
    weights: ConditionWeights;
}> = {
    balanced: {
        label: 'おまかせ（標準）',
        emoji: '✨',
        description: 'すべての条件をバランスよく',
        detail: '男女・学力・配慮・旧クラスをまんべんなく考慮して、偏りの少ないクラスを作ります。',
        weights: { gender: 75, academic: 70, leader: 55, life: 40, care: 70, previousClass: 60 },
    },
    care: {
        label: '配慮重視',
        emoji: '🛡',
        description: '配慮が必要な子の偏りを最優先で防ぐ',
        detail: '特別な配慮が必要な児童が1クラスに集中しないようにします。男女・学力は大きく崩れない範囲で調整します。',
        weights: { gender: 65, academic: 55, leader: 50, life: 45, care: 100, previousClass: 55 },
    },
    reset: {
        label: '関係リセット重視',
        emoji: '🔀',
        description: '旧クラスの偏りを強めに崩す',
        detail: '旧クラスの人間関係をリセットし、新しい関係を作りやすくします。旧同クラスの子が新クラスで固まらないように強く分散します。',
        weights: { gender: 65, academic: 60, leader: 50, life: 40, care: 70, previousClass: 100 },
    },
};

export function getPresetWeights(key: PresetKey): ConditionWeights {
    return { ...PRESETS[key].weights };
}
