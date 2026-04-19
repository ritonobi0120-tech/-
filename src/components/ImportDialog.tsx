import { useState, useRef, useCallback, useMemo } from 'react';
import { parseSpreadsheetFile, rowsToStudents, autoMapColumns, validateImportData } from '../utils/exportUtils';
import type { ImportWarning } from '../utils/exportUtils';
import type { Student } from '../types';

interface ImportDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onImport: (students: Student[]) => void;
}

const FIELD_OPTIONS = [
    { key: 'name', label: '氏名', required: true },
    { key: 'furigana', label: 'ふりがな' },
    { key: 'gender', label: '性別', required: true },
    { key: 'studentNumber', label: '出席番号' },
    { key: 'score', label: '学力（1-5）' },
    { key: 'leaderScore', label: 'リーダー性（1-5）' },
    { key: 'lifeScore', label: '生活面（1-5）' },
    { key: 'tags', label: '役割・タグ（カンマ区切り）' },
    { key: 'needsCare', label: '配慮（○/×）' },
    { key: 'supportNeeds', label: '配慮の詳細' },
    { key: 'previousClass', label: '旧クラス' },
];

export function ImportDialog({ isOpen, onClose, onImport }: ImportDialogProps) {
    const [step, setStep] = useState<'upload' | 'mapping'>('upload');
    const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
    const [columns, setColumns] = useState<string[]>([]);
    const [mapping, setMapping] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // マッピングが変わるたびに警告を再計算
    const importWarnings = useMemo<ImportWarning[]>(() => {
        if (rawRows.length === 0) return [];
        return validateImportData(rawRows, mapping);
    }, [rawRows, mapping]);

    const hasErrors = importWarnings.some(w => w.level === 'error');

    const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            setError(null);
            const rows = await parseSpreadsheetFile(file);
            if (rows.length === 0) {
                setError('シートにデータが見つかりません。1行目がヘッダー行になっているか確認してください。');
                return;
            }
            setRawRows(rows);
            const cols = Object.keys(rows[0]);
            setColumns(cols);

            // autoMapColumns で自動マッピング
            const autoMap = autoMapColumns(cols);
            setMapping(autoMap);
            setStep('mapping');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました。CSV または Excel (.xlsx) ファイルを選択してください。');
        }
    }, []);

    const handleSwapNameFurigana = () => {
        setMapping(prev => ({
            ...prev,
            name: prev['furigana'] || '',
            furigana: prev['name'] || '',
        }));
    };

    const handleImport = useCallback(() => {
        if (!mapping['name']) {
            setError('「氏名」の列は必須です。');
            return;
        }
        const students = rowsToStudents(rawRows, mapping);
        onImport(students);
        // リセット
        setStep('upload');
        setRawRows([]);
        setColumns([]);
        setMapping({});
        onClose();
    }, [rawRows, mapping, onImport, onClose]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col">
                {/* ヘッダー */}
                <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-800">
                            {step === 'upload' ? '📂 名簿ファイルの読み込み' : '🔗 列のマッピング'}
                        </h2>
                        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
                    </div>
                </div>

                {/* コンテンツ */}
                <div className="flex-1 overflow-y-auto p-6">
                    {error && (
                        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200">
                            ❌ {error}
                        </div>
                    )}

                    {step === 'upload' && (
                        <div className="text-center py-8">
                            <div className="text-6xl mb-4">📄</div>
                            <p className="text-gray-600 mb-6">
                                CSV または Excel (.xlsx) ファイルを選択してください。<br />
                                <span className="text-sm text-gray-400">1行目がヘッダー（列名）になっている必要があります。</span>
                            </p>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".csv,.xlsx,.xls"
                                onChange={handleFileSelect}
                                className="hidden"
                                aria-label="名簿ファイルを選択"
                            />
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
                            >
                                ファイルを選択
                            </button>
                        </div>
                    )}

                    {step === 'mapping' && (
                        <div>
                            <p className="text-sm text-gray-500 mb-4">
                                読み込んだファイルから <strong>{rawRows.length}件</strong> のデータが見つかりました。
                                各フィールドに対応する列を選択してください。
                            </p>

                            {/* 警告エリア */}
                            {importWarnings.length > 0 && (
                                <div className="mb-4 space-y-2">
                                    {importWarnings.map((w, i) => (
                                        <div key={i} className={`p-2.5 rounded-lg text-sm border flex items-start gap-2 ${w.level === 'error' ? 'bg-red-50 text-red-700 border-red-200' :
                                                w.level === 'warn' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                                    'bg-blue-50 text-blue-700 border-blue-200'
                                            }`}>
                                            <span className="shrink-0 mt-0.5">{
                                                w.level === 'error' ? '❌' :
                                                    w.level === 'warn' ? '⚠️' : 'ℹ️'
                                            }</span>
                                            <span>{w.message}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="space-y-3">
                                {FIELD_OPTIONS.map(field => (
                                    <div key={field.key} className="flex items-center gap-3">
                                        <label htmlFor={`mapping-${field.key}`} className="w-48 text-sm font-medium text-gray-700">
                                            {field.label}
                                            {field.required && <span className="text-red-500 ml-1">*</span>}
                                        </label>
                                        <select
                                            id={`mapping-${field.key}`}
                                            value={mapping[field.key] || ''}
                                            onChange={e => setMapping(prev => ({ ...prev, [field.key]: e.target.value }))}
                                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            <option value="">（未設定）</option>
                                            {columns.map(col => (
                                                <option key={col} value={col}>{col}</option>
                                            ))}
                                        </select>
                                    </div>
                                ))}
                            </div>

                            {/* プレビュー */}
                            <div className="mt-6">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="text-sm font-bold text-gray-600">プレビュー（先頭10件）</h3>
                                    <button
                                        onClick={handleSwapNameFurigana}
                                        className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-bold rounded shadow-sm transition-colors whitespace-nowrap border border-amber-300"
                                        title="氏名列とふりがな列の割り当てを交換します"
                                    >
                                        ⇅ 氏名とふりがなを入れ替える
                                    </button>
                                </div>
                                <div className="overflow-x-auto max-h-[300px] overflow-y-auto border border-gray-200 rounded">
                                    <table className="min-w-full text-xs">
                                        <thead className="bg-gray-50 sticky top-0 z-10 shadow-sm">
                                            <tr>
                                                {columns.slice(0, 8).map(col => (
                                                    <th key={col} className="px-2 py-1.5 border-b text-left font-medium text-gray-600">{col}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rawRows.slice(0, 10).map((row, i) => (
                                                <tr key={i} className="border-b hover:bg-gray-50">
                                                    {columns.slice(0, 8).map(col => (
                                                        <td key={col} className="px-2 py-1.5 text-gray-700">{row[col]}</td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* フッター */}
                {step === 'mapping' && (
                    <div className="px-6 py-4 border-t bg-gray-50 flex justify-between">
                        <button
                            onClick={() => setStep('upload')}
                            className="px-4 py-2 text-sm text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                        >
                            ← 戻る
                        </button>
                        <button
                            onClick={handleImport}
                            disabled={hasErrors}
                            className={`px-6 py-2 text-sm font-medium text-white rounded-lg ${hasErrors
                                    ? 'bg-gray-400 cursor-not-allowed'
                                    : 'bg-blue-600 hover:bg-blue-700'
                                }`}
                        >
                            インポート実行（{rawRows.length}件）
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
