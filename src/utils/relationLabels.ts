import type { RelationLabels, RelationType } from '../types';

export const DEFAULT_RELATION_LABELS: RelationLabels = {
    hard_ng: '絶対NG',
    soft_ng: '推奨NG',
    must_together: '一緒にする',
};

export const RELATION_VISUALS: Record<RelationType, {
    icon: string;
    color: string;
    bgRow: string;
    desc: string;
}> = {
    hard_ng: {
        icon: '🚫',
        color: 'text-red-700 bg-red-100 border-red-300',
        bgRow: 'bg-red-50',
        desc: '同じクラスにしない（ブロック）',
    },
    soft_ng: {
        icon: '⚠',
        color: 'text-amber-700 bg-amber-100 border-amber-300',
        bgRow: 'bg-amber-50',
        desc: '同じクラスにすると警告表示',
    },
    must_together: {
        icon: '🤝',
        color: 'text-green-700 bg-green-100 border-green-300',
        bgRow: 'bg-green-50',
        desc: '必ず同じクラスにする',
    },
};

export function normalizeRelationLabels(labels?: Partial<RelationLabels> | null): RelationLabels {
    const next: RelationLabels = {
        ...DEFAULT_RELATION_LABELS,
        ...(labels || {}),
    };

    for (const key of Object.keys(DEFAULT_RELATION_LABELS) as RelationType[]) {
        const value = String(next[key] || '').trim();
        next[key] = value || DEFAULT_RELATION_LABELS[key];
    }

    return next;
}

export function getRelationLabel(labels: RelationLabels | undefined, type: RelationType): string {
    return normalizeRelationLabels(labels)[type];
}
