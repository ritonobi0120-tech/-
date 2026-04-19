import { useState } from 'react';
import type { Student, Relationship, RelationType } from '../types';

interface RelationshipEditorProps {
    isOpen: boolean;
    onClose: () => void;
    students: Record<string, Student>;
    relationships: Relationship[];
    onUpdate: (relationships: Relationship[]) => void;
}

const TYPE_CONFIG: Record<RelationType, { label: string; color: string; icon: string }> = {
    hard_ng: { label: '絶対NG（Same = Block）', color: 'text-red-700 bg-red-100 border-red-300', icon: '🚫' },
    soft_ng: { label: '推奨NG（Same = Warning）', color: 'text-amber-700 bg-amber-100 border-amber-300', icon: '⚠' },
    must_together: { label: '一緒にする', color: 'text-green-700 bg-green-100 border-green-300', icon: '🤝' },
};

export function RelationshipEditor({ isOpen, onClose, students, relationships, onUpdate }: RelationshipEditorProps) {
    const [selectedA, setSelectedA] = useState('');
    const [selectedB, setSelectedB] = useState('');
    const [selectedType, setSelectedType] = useState<RelationType>('hard_ng');
    const [reason, setReason] = useState('');

    const studentList = Object.values(students).sort((a, b) => a.name.localeCompare(b.name, 'ja'));

    const handleAdd = () => {
        if (!selectedA || !selectedB || selectedA === selectedB) return;

        // 既存チェック
        const exists = relationships.some(r =>
            (r.studentA === selectedA && r.studentB === selectedB) ||
            (r.studentA === selectedB && r.studentB === selectedA)
        );
        if (exists) return;

        const newRel: Relationship = {
            id: `rel_${Date.now()}`,
            studentA: selectedA,
            studentB: selectedB,
            type: selectedType,
            reason: reason.trim(),
        };

        onUpdate([...relationships, newRel]);
        setSelectedA('');
        setSelectedB('');
        setReason('');
    };

    const handleDelete = (id: string) => {
        onUpdate(relationships.filter(r => r.id !== id));
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col">
                {/* ヘッダー */}
                <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-800">🔗 関係性ルール設定</h2>
                        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
                    </div>
                    <p className="text-sm text-gray-500 mt-1">
                        「絶対に離す」「できれば離す」「一緒にする」の関係性を設定できます。
                    </p>
                </div>

                {/* 新規追加フォーム */}
                <div className="p-4 border-b bg-gray-50">
                    <div className="flex flex-wrap gap-2 items-end">
                        <div className="flex-1 min-w-[140px]">
                            <label className="text-xs font-medium text-gray-600 block mb-1">生徒A</label>
                            <select
                                value={selectedA}
                                onChange={e => setSelectedA(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="">選択...</option>
                                {studentList.map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[180px]">
                            <label className="text-xs font-medium text-gray-600 block mb-1">関係</label>
                            <select
                                value={selectedType}
                                onChange={e => setSelectedType(e.target.value as RelationType)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            >
                                {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                                    <option key={key} value={key}>{cfg.icon} {cfg.label}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[140px]">
                            <label className="text-xs font-medium text-gray-600 block mb-1">生徒B</label>
                            <select
                                value={selectedB}
                                onChange={e => setSelectedB(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="">選択...</option>
                                {studentList.filter(s => s.id !== selectedA).map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <label className="text-xs font-medium text-gray-600 block mb-1">理由メモ</label>
                            <input
                                type="text"
                                value={reason}
                                onChange={e => setReason(e.target.value)}
                                placeholder="任意"
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            />
                        </div>

                        <button
                            onClick={handleAdd}
                            disabled={!selectedA || !selectedB || selectedA === selectedB}
                            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            追加
                        </button>
                    </div>
                </div>

                {/* 一覧 */}
                <div className="flex-1 overflow-y-auto p-4">
                    {relationships.length === 0 ? (
                        <div className="text-center text-gray-400 py-8">
                            関係性が設定されていません
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {relationships.map(rel => {
                                const cfg = TYPE_CONFIG[rel.type];
                                const sA = students[rel.studentA];
                                const sB = students[rel.studentB];
                                if (!sA || !sB) return null;

                                return (
                                    <div key={rel.id} className={`flex items-center justify-between p-3 rounded-lg border ${cfg.color}`}>
                                        <div className="flex items-center gap-2">
                                            <span className="text-lg">{cfg.icon}</span>
                                            <span className="font-medium text-sm">{sA.name}</span>
                                            <span className="text-xs text-gray-500">↔</span>
                                            <span className="font-medium text-sm">{sB.name}</span>
                                            <span className="text-xs px-2 py-0.5 rounded-full bg-white/50">
                                                {cfg.label}
                                            </span>
                                            {rel.reason && (
                                                <span className="text-xs text-gray-500">（{rel.reason}）</span>
                                            )}
                                        </div>
                                        <button
                                            onClick={() => handleDelete(rel.id)}
                                            className="text-gray-400 hover:text-red-500 text-sm"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
