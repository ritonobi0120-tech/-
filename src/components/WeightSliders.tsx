import { useState } from 'react';
import type { ConditionWeights } from '../types';
import { PRESETS, getPresetWeights } from '../presets';
import type { PresetKey } from '../presets';

// ============================================================
// コンポーネント
// ============================================================
interface WeightSlidersProps {
    weights: ConditionWeights;
    onChange: (weights: ConditionWeights) => void;
    selectedPreset: PresetKey;
    onPresetChange: (key: PresetKey) => void;
}

const WEIGHT_FIELDS: { key: keyof ConditionWeights; label: string; icon: string }[] = [
    { key: 'care', label: '配慮児童の分散', icon: '🛡' },
    { key: 'gender', label: '男女バランス', icon: '⚖️' },
    { key: 'academic', label: '学力バランス', icon: '📝' },
    { key: 'leader', label: 'リーダー性', icon: '👑' },
    { key: 'life', label: '生活面', icon: '🏠' },
    { key: 'previousClass', label: '旧クラス分散', icon: '🔀' },
];

function strengthLabel(value: number): { text: string; color: string } {
    if (value >= 80) return { text: '強い', color: 'text-blue-600 font-bold' };
    if (value >= 50) return { text: 'ふつう', color: 'text-gray-600' };
    return { text: '弱い', color: 'text-gray-400' };
}

export function WeightSliders({ weights, onChange, selectedPreset, onPresetChange }: WeightSlidersProps) {
    const [showAdvanced, setShowAdvanced] = useState(false);

    const handlePresetSelect = (key: PresetKey) => {
        onPresetChange(key);
        onChange(getPresetWeights(key));
    };

    const handleSliderChange = (key: keyof ConditionWeights, value: number) => {
        onChange({ ...weights, [key]: value });
    };

    return (
        <div className="space-y-4">
            {/* ===== かんたんモード: 3択プリセット ===== */}
            <div>
                <p className="text-sm text-gray-500 mb-3">編成のねらいを選んでください</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(Object.entries(PRESETS) as [PresetKey, typeof PRESETS[PresetKey]][]).map(([key, preset]) => {
                        const isSelected = selectedPreset === key;
                        return (
                            <button
                                key={key}
                                onClick={() => handlePresetSelect(key)}
                                className={`text-left p-4 rounded-xl border-2 transition-all ${isSelected
                                    ? 'border-blue-500 bg-blue-50 shadow-md ring-2 ring-blue-200'
                                    : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                                    }`}
                            >
                                <div className="flex items-center gap-2 mb-1.5">
                                    <span className="text-xl">{preset.emoji}</span>
                                    <span className={`text-sm font-bold ${isSelected ? 'text-blue-700' : 'text-gray-800'}`}>
                                        {preset.label}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-500 leading-relaxed">
                                    {isSelected ? preset.detail : preset.description}
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* ===== 折りたたみ: 詳細設定 ===== */}
            <div>
                <button
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    className="text-[11px] text-gray-400 hover:text-gray-600 transition-colors flex items-center gap-1"
                >
                    <span className={`transition-transform ${showAdvanced ? 'rotate-90' : ''}`}>▶</span>
                    詳細設定（上級者向け）
                </button>

                {showAdvanced && (
                    <div className="mt-3 pt-3 border-t border-gray-100 space-y-2.5">
                        {WEIGHT_FIELDS.map(field => {
                            const str = strengthLabel(weights[field.key]);
                            return (
                                <div key={field.key} className="flex items-center gap-3">
                                    <span className="text-sm w-5 text-center">{field.icon}</span>
                                    <span className="text-xs text-gray-700 w-24 shrink-0">{field.label}</span>
                                    <input
                                        type="range"
                                        min={0}
                                        max={100}
                                        value={weights[field.key]}
                                        onChange={e => handleSliderChange(field.key, parseInt(e.target.value))}
                                        className="flex-1 h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                        title={field.label}
                                    />
                                    <span className={`text-[11px] min-w-[3rem] text-right ${str.color}`}>
                                        {str.text}
                                    </span>
                                </div>
                            );
                        })}
                        <p className="text-[10px] text-gray-400 mt-1">
                            ※ スライダーを動かすと「カスタム」設定になります。プリセットを選び直すとリセットされます。
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
