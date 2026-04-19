import { useState } from 'react';
import type { AssignmentPlan } from '../utils/planGenerator';
import type { Student, ScoreBreakdown, RelationLabels } from '../types';
import { markToScore } from '../types';
import { getRelationLabel } from '../utils/relationLabels';

interface PlanComparisonProps {
    plans: AssignmentPlan[];
    students: Record<string, Student>;
    relationLabels: RelationLabels;
    onSelectPlan: (plan: AssignmentPlan) => void;
    onClose: () => void;
}

const SCORE_LABELS: { key: keyof ScoreBreakdown; label: string; icon: string }[] = [
    { key: 'gender', label: '男女バランス', icon: '⚖️' },
    { key: 'academicAvg', label: '学力平均', icon: '📝' },
    { key: 'academicDist', label: '学力帯分布', icon: '📊' },
    { key: 'leader', label: 'リーダー', icon: '👑' },
    { key: 'life', label: '生活面', icon: '🏠' },
    { key: 'care', label: '配慮分散', icon: '🛡' },
    { key: 'previousClass', label: '旧クラス分散', icon: '🔀' },
    { key: 'sizeBalance', label: '人数バランス', icon: '👥' },
];

export function PlanComparison({ plans, students, relationLabels, onSelectPlan, onClose }: PlanComparisonProps) {
    const [selectedIdx, setSelectedIdx] = useState(0);

    if (plans.length === 0) return null;

    const maxTotal = Math.max(...plans.map(p => p.scores.total), 0.01);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-xl max-w-5xl w-full mx-4 max-h-[85vh] overflow-hidden flex flex-col">
                {/* Header */}
                <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="text-lg font-bold text-gray-800">📊 振り分け案の比較</h2>
                            <p className="text-sm text-gray-500 mt-0.5">{plans.length}つの案を生成しました。各指標の偏差やNG件数が少ないほど均等でバランスが良いです。</p>
                        </div>
                        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
                    </div>
                </div>

                {/* Card Grid */}
                <div className="flex-1 overflow-auto p-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                        {plans.map((plan, idx) => {
                            const isSelected = selectedIdx === idx;
                            const qualityPct = Math.max(0, 100 - (plan.scores.total / maxTotal) * 100);
                            const isBest = idx === 0;
                            return (
                                <button
                                    key={plan.id}
                                    onClick={() => setSelectedIdx(idx)}
                                    className={`text-left p-4 rounded-xl border-2 transition-all ${isSelected
                                        ? 'border-blue-500 bg-blue-50 shadow-md ring-2 ring-blue-200'
                                        : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                                        }`}
                                >
                                    <div className="flex flex-col mb-2">
                                        <div className="flex items-center justify-between">
                                            <span className="font-bold text-gray-800">{plan.label}</span>
                                            {isBest && <span className="text-[10px] font-bold bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">🏆 最適</span>}
                                        </div>
                                        {plan.weightVariationLabel && (
                                            <span className="text-[10px] text-gray-500 mt-1 truncate px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded self-start">
                                                {plan.weightVariationLabel}
                                            </span>
                                        )}
                                    </div>

                                    {/* バランス度バー */}
                                    <div className="mb-2">
                                        <div className="flex justify-between text-[10px] text-gray-500 mb-0.5">
                                            <span>バランス度</span>
                                            <span className="font-bold">{qualityPct.toFixed(0)}%</span>
                                        </div>
                                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${qualityPct > 70 ? 'bg-green-500' : qualityPct > 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                                                style={{ width: `${qualityPct}%` }}
                                            />
                                        </div>
                                    </div>

                                    {/* 詳細スコア */}
                                    <div className="space-y-1 text-xs">
                                        {SCORE_LABELS.map(({ key, label, icon }) => (
                                            <ScoreRow key={key} label={label} value={plan.scores[key] as number} icon={icon} />
                                        ))}
                                        {plan.scores.softNgViolations !== undefined && (
                                            <div className="flex justify-between items-center py-0.5 mt-1 border-t border-gray-100">
                                                <span className="flex items-center gap-1.5 text-gray-600 text-[11px]"><span className="w-4 text-center">⚠</span>{getRelationLabel(relationLabels, 'soft_ng')}同組</span>
                                                <span className={`font-bold ${plan.scores.softNgViolations === 0 ? 'text-green-600' : 'text-amber-600'}`}>{plan.scores.softNgViolations}件</span>
                                            </div>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* 選択中の案の詳細 */}
                    <div className="border border-gray-200 rounded-xl p-4">
                        <h3 className="text-sm font-bold text-gray-700 mb-3">
                            {plans[selectedIdx].label} のクラス内訳
                        </h3>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            {plans[selectedIdx].classOrder
                                .filter(id => id !== 'unassigned')
                                .map(classId => {
                                    const cls = plans[selectedIdx].classes[classId];
                                    const ss = cls.studentIds.map(id => students[id]).filter(Boolean);
                                    const maleCount = ss.filter(s => s.gender === 'male').length;
                                    const femaleCount = ss.filter(s => s.gender === 'female').length;
                                    const avgScore = ss.length > 0
                                        ? (ss.reduce((a, s) => a + markToScore(s.academicMark), 0) / ss.length).toFixed(1) : '—';
                                    const leaderCount = ss.filter(s => s.leaderMark === '○').length;
                                    const careCount = ss.filter(s => s.needsCare).length;

                                    return (
                                        <div key={classId} className="bg-white rounded-lg border border-gray-200 p-3">
                                            <div className="flex justify-between items-center mb-1">
                                                <span className="text-sm font-bold">{cls.name}</span>
                                                <span className="text-xs text-gray-500">{ss.length}人</span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-1 text-[10px] text-gray-600">
                                                <span>男女 <b className="text-blue-600">{maleCount}</b>:<b className="text-pink-600">{femaleCount}</b></span>
                                                <span>学力 <b>{avgScore}</b></span>
                                                <span>リーダー <b>{leaderCount}</b>人</span>
                                                <span className={careCount > 0 ? 'text-amber-600 font-bold' : ''}>配慮 {careCount}人</span>
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t bg-gray-50 flex justify-between">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 text-sm text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                    >キャンセル</button>
                    <button
                        onClick={() => onSelectPlan(plans[selectedIdx])}
                        className="px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                    >
                        {plans[selectedIdx].label} を採用する
                    </button>
                </div>
            </div>
        </div>
    );
}

function ScoreRow({ label, value, icon }: { label: string; value: number; icon: string }) {
    const pct = Math.min(1, value) * 100;
    const color = pct < 20 ? 'bg-green-400' : pct < 50 ? 'bg-amber-400' : 'bg-red-400';
    return (
        <div className="flex items-center gap-1.5">
            <span className="w-4 text-center text-[10px]">{icon}</span>
            <span className="text-[10px] text-gray-600 w-20">{label}</span>
            <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[10px] text-gray-400 w-8 text-right">{(value * 100).toFixed(0)}</span>
        </div>
    );
}
