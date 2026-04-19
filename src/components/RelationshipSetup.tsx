import { useMemo, useState } from 'react';
import Select from 'react-select';
import type { RelationLabels, Relationship, RelationType, Student } from '../types';
import { RELATION_VISUALS, normalizeRelationLabels } from '../utils/relationLabels';

interface RelationshipSetupProps {
    students: Record<string, Student>;
    relationships: Relationship[];
    relationLabels: RelationLabels;
    onUpdate: (relationships: Relationship[]) => void;
    onRelationLabelsChange: (relationLabels: RelationLabels) => void;
    onNext?: () => void;
    onBack?: () => void;
    onNextLabel?: string;
}

interface ViewEntry {
    rel: Relationship;
    partnerId: string;
}

interface StudentOption {
    value: string;
    label: string;
    searchName: string;
    searchFurigana: string;
    searchNumber: string;
}

export function RelationshipSetup({
    students,
    relationships,
    relationLabels,
    onUpdate,
    onRelationLabelsChange,
    onNext,
    onBack,
    onNextLabel,
}: RelationshipSetupProps) {
    const [selectedA, setSelectedA] = useState('');
    const [selectedB, setSelectedB] = useState('');
    const [selectedType, setSelectedType] = useState<RelationType>('hard_ng');
    const [reason, setReason] = useState('');
    const [listFilter, setListFilter] = useState<RelationType | 'all'>('all');
    const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());

    const normalizedLabels = useMemo(() => normalizeRelationLabels(relationLabels), [relationLabels]);

    const typeConfig = useMemo(() => ({
        hard_ng: { ...RELATION_VISUALS.hard_ng, label: normalizedLabels.hard_ng },
        soft_ng: { ...RELATION_VISUALS.soft_ng, label: normalizedLabels.soft_ng },
        must_together: { ...RELATION_VISUALS.must_together, label: normalizedLabels.must_together },
    }), [normalizedLabels]);

    const studentList = useMemo(() => {
        return Object.values(students).sort((a, b) => {
            const numA = a.studentNumber;
            const numB = b.studentNumber;
            if (numA != null && numB == null) return -1;
            if (numA == null && numB != null) return 1;
            if (numA != null && numB != null && numA !== numB) return numA - numB;
            return a.name.localeCompare(b.name, 'ja');
        });
    }, [students]);

    const studentOptions = useMemo<StudentOption[]>(() => {
        return studentList.map((student) => ({
            value: student.id,
            label: `${student.studentNumber != null ? `${student.studentNumber} ` : ''}${student.name}${student.furigana ? ` (${student.furigana})` : ''}${student.studentNumber == null ? ' [番号未入力]' : ''}`,
            searchName: student.name || '',
            searchFurigana: student.furigana || '',
            searchNumber: student.studentNumber != null ? String(student.studentNumber) : '',
        }));
    }, [studentList]);

    const customFilterOption = (
        option: { data: StudentOption },
        inputValue: string,
    ) => {
        const q = inputValue.toLowerCase().trim();
        if (!q) return true;
        return (
            option.data.searchName.toLowerCase().includes(q) ||
            option.data.searchFurigana.includes(q) ||
            option.data.searchNumber.startsWith(q) ||
            option.data.label.toLowerCase().includes(q)
        );
    };

    const getFilteredBOptions = () => {
        if (!selectedA) return studentOptions.filter((option) => option.value !== selectedA);
        const existingPairIds = new Set(
            relationships
                .filter((relation) => relation.studentA === selectedA || relation.studentB === selectedA)
                .map((relation) => relation.studentA === selectedA ? relation.studentB : relation.studentA),
        );
        return studentOptions.filter((option) => option.value !== selectedA && !existingPairIds.has(option.value));
    };

    const isAlreadyRegistered = useMemo(() => {
        if (!selectedA || !selectedB) return false;
        const [normA, normB] = selectedA < selectedB ? [selectedA, selectedB] : [selectedB, selectedA];
        return relationships.some((relation) => {
            const [relA, relB] = relation.studentA < relation.studentB
                ? [relation.studentA, relation.studentB]
                : [relation.studentB, relation.studentA];
            return relA === normA && relB === normB;
        });
    }, [selectedA, selectedB, relationships]);

    const hasMissingNumber = useMemo(() => studentList.some((student) => student.studentNumber == null), [studentList]);

    const handleAdd = () => {
        if (!selectedA || !selectedB || selectedA === selectedB) return;

        const [normA, normB] = selectedA < selectedB ? [selectedA, selectedB] : [selectedB, selectedA];
        const exists = relationships.some((relation) => {
            const [relA, relB] = relation.studentA < relation.studentB
                ? [relation.studentA, relation.studentB]
                : [relation.studentB, relation.studentA];
            return relA === normA && relB === normB;
        });
        if (exists) return;

        onUpdate([
            ...relationships,
            {
                id: `rel_${crypto.randomUUID()}`,
                studentA: selectedA,
                studentB: selectedB,
                type: selectedType,
                reason: reason.trim(),
            },
        ]);

        setSelectedA('');
        setSelectedB('');
        setReason('');
    };

    const handleDelete = (id: string) => {
        onUpdate(relationships.filter((relation) => relation.id !== id));
    };

    const handleUpdateRelationship = (id: string, updates: Partial<Pick<Relationship, 'type' | 'reason'>>) => {
        onUpdate(relationships.map((relation) => relation.id === id ? { ...relation, ...updates } : relation));
    };

    const handleLabelChange = (type: 'hard_ng' | 'soft_ng', value: string) => {
        onRelationLabelsChange({
            ...normalizedLabels,
            [type]: value,
        });
    };

    const groupedByType: Record<RelationType, Relationship[]> = {
        hard_ng: relationships.filter((relation) => relation.type === 'hard_ng'),
        soft_ng: relationships.filter((relation) => relation.type === 'soft_ng'),
        must_together: relationships.filter((relation) => relation.type === 'must_together'),
    };

    const tabs: { key: RelationType | 'all'; label: string; icon: string; count: number }[] = [
        { key: 'all', label: 'すべて', icon: '📋', count: relationships.length },
        { key: 'hard_ng', label: normalizedLabels.hard_ng, icon: typeConfig.hard_ng.icon, count: groupedByType.hard_ng.length },
        { key: 'soft_ng', label: normalizedLabels.soft_ng, icon: typeConfig.soft_ng.icon, count: groupedByType.soft_ng.length },
        { key: 'must_together', label: normalizedLabels.must_together, icon: typeConfig.must_together.icon, count: groupedByType.must_together.length },
    ];

    const filteredRelationships = listFilter === 'all'
        ? relationships
        : relationships.filter((relation) => relation.type === listFilter);

    const grouped = useMemo(() => {
        const map = new Map<string, ViewEntry[]>();
        const ensureGroup = (id: string) => {
            if (!map.has(id)) map.set(id, []);
        };

        for (const relation of filteredRelationships) {
            ensureGroup(relation.studentA);
            ensureGroup(relation.studentB);
            map.get(relation.studentA)!.push({ rel: relation, partnerId: relation.studentB });
            map.get(relation.studentB)!.push({ rel: relation, partnerId: relation.studentA });
        }

        return [...map.entries()].sort(([aId], [bId]) => {
            const a = students[aId];
            const b = students[bId];
            return (a?.furigana || a?.name || '').localeCompare(b?.furigana || b?.name || '', 'ja');
        });
    }, [filteredRelationships, students]);

    return (
        <div className="flex flex-col h-full bg-white">
            {(onNext || onBack) && (
                <div className="max-w-4xl mx-auto flex items-center justify-between w-full py-2">
                    <div className="flex items-center gap-3">
                        <button onClick={onBack} className="text-gray-500 hover:text-gray-800 text-sm font-medium px-3 py-1.5 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">← 児童一覧へ戻る</button>
                    </div>
                    <span className="text-sm text-gray-500 px-2 py-1 bg-gray-100 rounded font-medium">{relationships.length}件の関係性</span>
                </div>
            )}

            <main className="flex-1 overflow-auto p-4">
                <div className="max-w-4xl mx-auto">
                    <div className="mb-4">
                        <h2 className="text-xl font-bold text-gray-800">児童同士の関係性を設定</h2>
                        <p className="text-sm text-gray-500 mt-1">
                            離したい組み合わせや一緒にしたい組み合わせを登録してください。<br />
                            <span className="text-gray-400">理由メモや関係の種類は、一覧からあとでいつでも直せます。</span>
                        </p>
                    </div>

                    {hasMissingNumber && (
                        <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2 text-amber-800 text-sm">
                            <span className="text-amber-500">⚠️</span>
                            <div>
                                <p className="font-bold">出席番号が未入力の児童がいます。</p>
                                <p className="text-amber-700 text-xs mt-0.5">リストの末尾に表示されています。正確な番号順にするには児童情報画面で出席番号を入力してください。</p>
                            </div>
                        </div>
                    )}

                    <div className="bg-slate-50 rounded-xl shadow-sm border border-slate-200 p-5 mb-6">
                        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                            <div>
                                <h3 className="text-sm font-bold text-gray-800">呼び方を学校向けに調整</h3>
                                <p className="text-xs text-gray-500 mt-1">印刷や一覧で見える名前だけ変更できます。内部の判定ルールは変わりません。</p>
                            </div>
                            <span className="text-[11px] text-gray-500 bg-white border border-slate-200 rounded-full px-2.5 py-1">例: 親NG / 教師NG</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-medium text-gray-700">強い禁止の名前</label>
                                <input
                                    type="text"
                                    value={normalizedLabels.hard_ng}
                                    onChange={(event) => handleLabelChange('hard_ng', event.target.value)}
                                    placeholder="例: 親NG"
                                    className="p-2 border border-red-200 rounded-lg bg-white text-gray-800 focus:ring-2 focus:ring-red-400 focus:border-red-400"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-medium text-gray-700">弱い禁止の名前</label>
                                <input
                                    type="text"
                                    value={normalizedLabels.soft_ng}
                                    onChange={(event) => handleLabelChange('soft_ng', event.target.value)}
                                    placeholder="例: 教師NG"
                                    className="p-2 border border-amber-200 rounded-lg bg-white text-gray-800 focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-6">
                        <h3 className="text-sm font-bold text-gray-700 mb-3">新しい関係性を追加</h3>
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
                            <div className="flex flex-col gap-1.5 w-full relative z-20">
                                <label className="text-sm font-medium text-gray-700">児童 A</label>
                                <Select
                                    value={studentOptions.find((option) => option.value === selectedA) || null}
                                    onChange={(option) => setSelectedA(option?.value || '')}
                                    options={studentOptions}
                                    filterOption={customFilterOption}
                                    placeholder="名前・ふりがな・番号で検索..."
                                    isClearable
                                    className="text-base"
                                    styles={{
                                        control: (base) => ({
                                            ...base,
                                            minHeight: '42px',
                                            borderColor: '#d1d5db',
                                            boxShadow: 'none',
                                            '&:hover': { borderColor: '#9ca3af' },
                                        }),
                                    }}
                                />
                            </div>

                            <div className="flex justify-center md:mt-6 text-gray-400">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 hidden md:block">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5-7.5" />
                                </svg>
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 md:hidden transform rotate-90">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5-7.5" />
                                </svg>
                            </div>

                            <div className="flex flex-col gap-1.5 w-full relative z-10">
                                <label className="text-sm font-medium text-gray-700">児童 B</label>
                                <Select
                                    value={studentOptions.find((option) => option.value === selectedB) || null}
                                    onChange={(option) => setSelectedB(option?.value || '')}
                                    options={getFilteredBOptions()}
                                    filterOption={customFilterOption}
                                    placeholder="名前・ふりがな・番号で検索..."
                                    isClearable
                                    className="text-base"
                                    styles={{
                                        control: (base) => ({
                                            ...base,
                                            minHeight: '42px',
                                            borderColor: '#d1d5db',
                                            boxShadow: 'none',
                                            '&:hover': { borderColor: '#9ca3af' },
                                        }),
                                    }}
                                />
                            </div>
                        </div>

                        {selectedA && selectedB && (
                            <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg text-center font-bold text-gray-800 text-lg shadow-sm mt-4">
                                {students[selectedA]?.name} <span className="text-gray-400 font-normal mx-2">と</span> {students[selectedB]?.name} <span className="text-gray-400 font-normal mx-2">のペアを...</span>
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr] items-start gap-4 mt-4">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-medium text-gray-700">どうする？（関係の種類）</label>
                                <select
                                    value={selectedType}
                                    onChange={(event) => setSelectedType(event.target.value as RelationType)}
                                    className={`p-2 border rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500 shadow-sm font-bold ${selectedType === 'hard_ng' ? 'bg-red-50 text-red-700 border-red-200' :
                                        selectedType === 'soft_ng' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                            'bg-blue-50 text-blue-700 border-blue-200'
                                        }`}
                                    title="関係の種類を選択"
                                >
                                    <option value="hard_ng">{typeConfig.hard_ng.icon} {normalizedLabels.hard_ng}</option>
                                    <option value="soft_ng">{typeConfig.soft_ng.icon} {normalizedLabels.soft_ng}</option>
                                    <option value="must_together">{typeConfig.must_together.icon} {normalizedLabels.must_together}</option>
                                </select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-medium text-gray-700">メモ（任意）</label>
                                <input
                                    type="text"
                                    value={reason}
                                    onChange={(event) => setReason(event.target.value)}
                                    placeholder="例：昨年度トラブルあり"
                                    className="p-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500 shadow-sm"
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') handleAdd();
                                    }}
                                />
                            </div>
                        </div>

                        <button
                            onClick={handleAdd}
                            disabled={!selectedA || !selectedB || selectedA === selectedB || isAlreadyRegistered}
                            className="mt-6 bg-blue-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm flex items-center justify-center gap-2 w-full"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                            </svg>
                            {isAlreadyRegistered ? '✅ このペアは登録済みです' : 'この関係を追加'}
                        </button>
                    </div>

                    {relationships.length === 0 ? (
                        <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
                            <div className="text-4xl mb-3">🔗</div>
                            <p className="text-gray-400 text-sm">関係性がまだ登録されていません</p>
                            <p className="text-gray-400 text-xs mt-1">上のフォームから追加するか、スキップして次に進めます</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
                                {tabs.map((tab) => (
                                    <button
                                        key={tab.key}
                                        onClick={() => setListFilter(tab.key)}
                                        className={`flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-md text-xs font-bold transition-colors ${listFilter === tab.key
                                            ? 'bg-white text-gray-800 shadow-sm'
                                            : 'text-gray-500 hover:text-gray-700'
                                            } ${tab.count === 0 ? 'opacity-40' : ''}`}
                                        disabled={tab.count === 0}
                                    >
                                        <span>{tab.icon}</span>
                                        <span className="hidden sm:inline truncate">{tab.label}</span>
                                        <span className="text-[10px] bg-gray-200 px-1.5 rounded-full">{tab.count}</span>
                                    </button>
                                ))}
                            </div>

                            {grouped.map(([studentId, entries]) => {
                                const studentName = students[studentId]?.name || '(不明)';
                                const isExpanded = expandedStudents.has(studentId);

                                return (
                                    <div key={studentId} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                                        <button
                                            onClick={() => {
                                                const next = new Set(expandedStudents);
                                                if (isExpanded) next.delete(studentId);
                                                else next.add(studentId);
                                                setExpandedStudents(next);
                                            }}
                                            className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                                        >
                                            <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
                                                <span>{studentName}</span>
                                                <span className="text-xs font-normal text-gray-500">({entries.length}件)</span>
                                            </div>
                                            <span className="text-gray-400 text-xs">{isExpanded ? '▲ 閉じる' : '▼ 開く'}</span>
                                        </button>

                                        {isExpanded && (
                                            <ul className="divide-y divide-gray-100 border-t border-gray-100">
                                                {entries.map((entry) => {
                                                    const config = typeConfig[entry.rel.type];
                                                    const partnerName = students[entry.partnerId]?.name || '(不明)';

                                                    return (
                                                        <li key={`${entry.rel.id}-${entry.partnerId}`} className="px-4 py-3 hover:bg-gray-50">
                                                            <div className="flex flex-wrap items-center gap-2 mb-2">
                                                                <span className={`text-xs font-bold px-2 py-0.5 rounded border ${config.color}`}>
                                                                    {config.icon} {config.label}
                                                                </span>
                                                                <span className="text-sm font-medium text-gray-800">{partnerName}</span>
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-[190px_1fr_auto] gap-2 items-center">
                                                                <select
                                                                    value={entry.rel.type}
                                                                    onChange={(event) => handleUpdateRelationship(entry.rel.id, { type: event.target.value as RelationType })}
                                                                    className={`p-2 border rounded-lg text-sm font-bold ${entry.rel.type === 'hard_ng' ? 'bg-red-50 text-red-700 border-red-200' :
                                                                        entry.rel.type === 'soft_ng' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                                                            'bg-blue-50 text-blue-700 border-blue-200'
                                                                        }`}
                                                                    title="関係の種類を変更"
                                                                >
                                                                    <option value="hard_ng">{typeConfig.hard_ng.icon} {normalizedLabels.hard_ng}</option>
                                                                    <option value="soft_ng">{typeConfig.soft_ng.icon} {normalizedLabels.soft_ng}</option>
                                                                    <option value="must_together">{typeConfig.must_together.icon} {normalizedLabels.must_together}</option>
                                                                </select>
                                                                <input
                                                                    type="text"
                                                                    value={entry.rel.reason || ''}
                                                                    onChange={(event) => handleUpdateRelationship(entry.rel.id, { reason: event.target.value })}
                                                                    placeholder="理由メモを後から入力"
                                                                    className="p-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
                                                                />
                                                                <button
                                                                    onClick={() => handleDelete(entry.rel.id)}
                                                                    className="text-red-500 hover:text-red-700 text-xs font-medium px-3 py-2 rounded-lg hover:bg-red-50 shrink-0"
                                                                    aria-label="削除"
                                                                >
                                                                    削除
                                                                </button>
                                                            </div>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </main>

            {(onNext || onBack) && (
                <div className="sticky bottom-0 w-full p-4 border-t border-gray-200 bg-white z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                    <div className="max-w-4xl mx-auto flex justify-between gap-3">
                        {onBack && (
                            <button
                                onClick={onBack}
                                className="px-6 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                            >
                                戻る
                            </button>
                        )}
                        <div className="flex-1" />
                        {onNext && (
                            <button
                                onClick={onNext}
                                className="px-6 py-2 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                            >
                                {onNextLabel || '次へ進む'}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
