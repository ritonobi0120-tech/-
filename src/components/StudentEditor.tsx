import { useState, useCallback, useRef } from 'react';
import type { Student, Gender } from '../types';
import { downloadTemplate, parseSpreadsheetFile, rowsToStudents } from '../utils/exportUtils';

interface StudentEditorProps {
    students: Record<string, Student>;
    onUpdate: (students: Record<string, Student>) => void;
    onNext?: () => void;
    onBack?: () => void;
    onNextLabel?: string;
}

export function StudentEditor({ students, onUpdate, onNext, onBack, onNextLabel }: StudentEditorProps) {
    const [showGuide, setShowGuide] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const studentList = Object.values(students).sort((a, b) => a.studentNumber - b.studentNumber);

    const normalizeText = (text: string) => {
        if (!text) return '';
        // 全角英数字を半角に変換、前後の空白除去、大文字化
        return text.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)).trim().toUpperCase();
    };

    const handleImportClick = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            const rows = await parseSpreadsheetFile(file);
            const defaultMapping = {
                name: '氏名', furigana: 'ふりがな', gender: '性別', studentNumber: '番号',
                score: '学力', lifeScore: '生活', leaderScore: 'リーダー', needsCare: '配慮',
                previousClass: '旧クラス'
            };
            const importedStudents = rowsToStudents(rows, defaultMapping);
            const validStudents = importedStudents.filter(s => s.name.trim() !== '');

            if (validStudents.length === 0) {
                alert('データが見つかりませんでした。テンプレートの列名と合っているか確認してください。');
                return;
            }

            const isOverwrite = window.confirm(`[上書き確認]\n「OK」を押すと既存の全データを消去して上書きします。\n「キャンセル」を押すと現在のデータに「追加（マージ）」します。`);

            const nextStudents = isOverwrite ? {} : { ...students };
            let maxNum = isOverwrite ? 0 : (studentList.length > 0 ? Math.max(...studentList.map(s => s.studentNumber)) : 0);

            validStudents.forEach((s) => {
                const newId = `s_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                maxNum++;
                // 番号と旧クラスの正規化
                const normalizedPrevClass = normalizeText(s.previousClass).slice(0, 2);
                const finalNumber = Number.isNaN(s.studentNumber) ? maxNum : s.studentNumber;
                nextStudents[newId] = { ...s, id: newId, studentNumber: finalNumber, previousClass: normalizedPrevClass };
            });

            onUpdate(nextStudents);
            alert(`${validStudents.length}名分のデータを読み込みました`);
        } catch (err) {
            alert('ファイルの読み込みに失敗しました。');
            console.error(err);
        } finally {
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    }, [students, studentList, onUpdate]);

    const handleFieldChange = useCallback((id: string, field: keyof Student, value: string | boolean) => {
        let finalValue = value;
        // 旧クラス等の半角正規化
        if (field === 'previousClass' && typeof value === 'string') {
            finalValue = normalizeText(value).slice(0, 2);
        } else if (typeof value === 'string' && field !== 'name' && field !== 'furigana') {
            finalValue = value.trim();
        }

        onUpdate({
            ...students,
            [id]: { ...students[id], [field]: finalValue },
        });
    }, [students, onUpdate]);

    const handleAddStudent = useCallback(() => {
        const newId = `s_${Date.now()} `;
        const maxNum = studentList.length > 0 ? Math.max(...studentList.map(s => s.studentNumber)) : 0;
        const newStudent: Student = {
            id: newId,
            name: '',
            furigana: '',
            gender: 'male',
            studentNumber: maxNum + 1,
            academicMark: '',
            lifeMark: '',
            leaderMark: '',
            needsCare: false,
            supportNeeds: '',
            previousClass: '',
            tags: [],
            customFields: {},
        };
        onUpdate({ ...students, [newId]: newStudent });
    }, [students, studentList, onUpdate]);

    const handleDeleteStudent = useCallback((id: string) => {
        const next = { ...students };
        delete next[id];
        onUpdate(next);
    }, [students, onUpdate]);

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-violet-50 flex flex-col">
            {/* ヘッダー */}
            <header className="bg-white/80 backdrop-blur-sm border-b border-gray-200 px-6 py-4">
                <div className="max-w-5xl mx-auto flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        {onBack && (
                            <button onClick={onBack} className="text-gray-500 hover:text-gray-800 text-sm font-medium px-3 py-1.5 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">← 前の画面へ戻る</button>
                        )}
                        <h1 className="text-lg font-bold text-gray-800 sm:ml-2">児童情報の設定</h1>
                    </div>
                    <span className="text-sm text-gray-500 px-2 py-1 bg-blue-50 text-blue-600 rounded font-medium">{studentList.length}人</span>
                </div>
            </header>

            {/* メイン */}
            <main className="flex-1 overflow-auto p-6">
                <div className="max-w-5xl mx-auto">
                    <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800">児童の情報を確認・編集</h2>
                            <p className="text-sm text-gray-500 mt-1">行をクリックすると編集できます。</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button onClick={downloadTemplate}
                                className="px-3 py-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-300 rounded-lg hover:bg-green-100 transition-colors">
                                📥 名簿テンプレDL
                            </button>
                            <input
                                title="名簿ファイルのインポート"
                                type="file"
                                ref={fileInputRef}
                                onChange={handleFileChange}
                                accept=".xlsx,.csv"
                                className="hidden"
                            />
                            <button onClick={handleImportClick}
                                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-300 rounded-lg hover:bg-blue-100 transition-colors">
                                📤 インポート
                            </button>
                            <button onClick={() => setShowGuide(!showGuide)}
                                className={`px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors ${showGuide
                                    ? 'text-blue-700 bg-blue-50 border-blue-300'
                                    : 'text-gray-600 bg-white border-gray-300 hover:bg-gray-50'
                                    }`}>
                                💡 入力のめやす
                            </button>
                            <button onClick={handleAddStudent}
                                className="px-4 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors">
                                ＋ 児童を追加
                            </button>
                        </div>
                    </div>

                    {/* ===== ◎○△ 基準ガイド ===== */}
                    {showGuide && (
                        <div className="mb-4 bg-white border border-blue-200 rounded-xl p-4 shadow-sm">
                            <div className="flex items-center gap-2 mb-3">
                                <span className="text-base">💡</span>
                                <h3 className="text-sm font-bold text-gray-800">入力のめやす（先生間で基準をそろえるために）</h3>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {/* 学力 */}
                                <div className="bg-blue-50 rounded-lg p-3">
                                    <div className="text-xs font-bold text-blue-700 mb-2">📝 学力</div>
                                    <div className="space-y-1.5 text-xs text-gray-700">
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-blue-600 font-bold shrink-0">◎</span>
                                            <span>テストで常に上位・理解が早い</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-green-600 font-bold shrink-0">○</span>
                                            <span>平均的・授業についていける</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-amber-600 font-bold shrink-0">△</span>
                                            <span>つまずきが多い・個別対応が必要</span>
                                        </div>
                                        <div className="flex items-start gap-1.5 text-gray-400">
                                            <span className="font-bold shrink-0">—</span>
                                            <span>どちらとも言えない（空欄＝普通）</span>
                                        </div>
                                    </div>
                                </div>

                                {/* 生活面 */}
                                <div className="bg-green-50 rounded-lg p-3">
                                    <div className="text-xs font-bold text-green-700 mb-2">🏠 生活面</div>
                                    <div className="space-y-1.5 text-xs text-gray-700">
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-blue-600 font-bold shrink-0">◎</span>
                                            <span>模範的・クラスの手本になる</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-green-600 font-bold shrink-0">○</span>
                                            <span>特に問題なし</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="text-amber-600 font-bold shrink-0">△</span>
                                            <span>立ち歩き・忘れ物が多い等</span>
                                        </div>
                                        <div className="flex items-start gap-1.5 text-gray-400">
                                            <span className="font-bold shrink-0">—</span>
                                            <span>どちらとも言えない（空欄）</span>
                                        </div>
                                    </div>
                                </div>

                                {/* その他 */}
                                <div className="bg-amber-50 rounded-lg p-3">
                                    <div className="text-xs font-bold text-amber-700 mb-2">その他の項目</div>
                                    <div className="space-y-1.5 text-xs text-gray-700">
                                        <div className="flex items-start gap-1.5">
                                            <span className="font-bold text-gray-600 shrink-0">👑 リーダー</span>
                                            <span>学級委員タイプの子に ○</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="font-bold text-gray-600 shrink-0">🛡 配慮</span>
                                            <span>通級・支援計画のある子にチェック</span>
                                        </div>
                                        <div className="flex items-start gap-1.5">
                                            <span className="font-bold text-gray-600 shrink-0">🔀 旧クラス</span>
                                            <span>現在のクラス名（A, B, 1, 2 等）</span>
                                        </div>
                                    </div>
                                    <div className="mt-2 pt-2 border-t border-amber-200 text-[10px] text-amber-600">
                                        ※ 分からない項目は空欄でOKです。<br />
                                        あとから編集・追加もできます。
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[900px]">
                                <thead>
                                    <tr className="bg-gray-50 border-b border-gray-200">
                                        <th className="px-3 py-2.5 text-left text-xs font-bold text-gray-500 w-12">No.</th>
                                        <th className="px-3 py-2.5 text-left text-xs font-bold text-gray-500 min-w-[120px]">氏名</th>
                                        <th className="px-3 py-2.5 text-left text-xs font-bold text-gray-500 min-w-[120px]">ふりがな</th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-[72px]">性別</th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-[84px]">
                                            <span title="テストで常に上位＝◎、平均的＝○、つまずきが多い＝△">学力</span>
                                        </th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-[84px]">
                                            <span title="模範的＝◎、特に問題なし＝○、立ち歩き等＝△">生活</span>
                                        </th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-[72px]">
                                            <span title="学級委員タイプの子に○">リーダー</span>
                                        </th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-16">
                                            <span title="通級・支援計画のある子にチェック">配慮</span>
                                        </th>
                                        <th className="px-1 py-2.5 text-center text-xs font-bold text-gray-500 w-20">
                                            <span title="現在のクラス名（A, B, 1, 2等）">旧クラス</span>
                                        </th>
                                        <th className="px-2 py-2.5 w-10"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {studentList.map((student) => {
                                        return (
                                            <tr
                                                key={student.id}
                                                className={`border-b border-gray-100 hover:bg-gray-50 transition-colors ${!student.name ? 'bg-amber-50' : ''}`}
                                            >
                                                <td className="px-2 py-1 text-sm text-gray-400 text-center">{student.studentNumber}</td>
                                                {/* 氏名 */}
                                                <td className="px-2 py-1">
                                                    <input value={student.name}
                                                        onChange={e => handleFieldChange(student.id, 'name', e.target.value)}
                                                        className="w-full px-2 py-1.5 focus:bg-white bg-transparent border border-transparent hover:border-gray-300 focus:border-blue-400 focus:ring-1 focus:ring-blue-400 rounded text-sm outline-none transition-all placeholder-gray-300"
                                                        placeholder="名前を入力" />
                                                </td>
                                                {/* ふりがな */}
                                                <td className="px-2 py-1">
                                                    <input value={student.furigana}
                                                        onChange={e => handleFieldChange(student.id, 'furigana', e.target.value)}
                                                        className="w-full px-2 py-1.5 focus:bg-white bg-transparent border border-transparent hover:border-gray-300 focus:border-blue-400 focus:ring-1 focus:ring-blue-400 rounded text-sm outline-none transition-all placeholder-gray-300"
                                                        placeholder="ふりがな" />
                                                </td>
                                                {/* 性別 */}
                                                <td className="px-2 py-1 text-center">
                                                    <select value={student.gender}
                                                        onChange={e => handleFieldChange(student.id, 'gender', e.target.value as Gender)}
                                                        className={`w-full px-1 py-1.5 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-400 rounded text-sm outline-none cursor-pointer text-center font-bold ${student.gender === 'male' ? 'text-blue-600' : 'text-pink-600'}`}
                                                        title="性別">
                                                        <option value="male" className="text-blue-600">男</option>
                                                        <option value="female" className="text-pink-600">女</option>
                                                    </select>
                                                </td>
                                                {/* 学力 */}
                                                <td className="px-1 py-1 text-center">
                                                    <select value={student.academicMark}
                                                        title="学力"
                                                        onChange={e => handleFieldChange(student.id, 'academicMark', e.target.value)}
                                                        className={`w-full px-1 py-1.5 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-400 rounded text-sm font-bold outline-none cursor-pointer text-center ${student.academicMark === '◎' ? 'text-blue-600' : student.academicMark === '△' ? 'text-amber-600' : 'text-gray-400'}`}>
                                                        <option value="" className="text-gray-800">—</option>
                                                        <option value="◎" className="text-gray-800 text-left">◎(高)</option>
                                                        <option value="△" className="text-gray-800 text-left">△(低)</option>
                                                    </select>
                                                </td>
                                                {/* 生活 */}
                                                <td className="px-1 py-1 text-center">
                                                    <select value={student.lifeMark}
                                                        title="生活"
                                                        onChange={e => handleFieldChange(student.id, 'lifeMark', e.target.value)}
                                                        className={`w-full px-1 py-1.5 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-400 rounded text-sm font-bold outline-none cursor-pointer text-center ${student.lifeMark === '◎' ? 'text-blue-600' : student.lifeMark === '△' ? 'text-amber-600' : 'text-gray-400'}`}>
                                                        <option value="" className="text-gray-800">—</option>
                                                        <option value="◎" className="text-gray-800 text-left">◎(特記)</option>
                                                        <option value="△" className="text-gray-800 text-left">△(注意)</option>
                                                    </select>
                                                </td>
                                                {/* リーダー */}
                                                <td className="px-1 py-1 text-center">
                                                    <select value={student.leaderMark}
                                                        title="リーダー"
                                                        onChange={e => handleFieldChange(student.id, 'leaderMark', e.target.value as '' | '○')}
                                                        className={`w-full px-1 py-1.5 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-400 rounded text-sm font-bold outline-none cursor-pointer text-center ${student.leaderMark === '○' ? 'text-purple-600' : 'text-gray-400'}`}>
                                                        <option value="" className="text-gray-800">—</option>
                                                        <option value="○" className="text-gray-800 text-left">○(有)</option>
                                                    </select>
                                                </td>
                                                {/* 配慮 */}
                                                <td className="px-2 py-1 text-center">
                                                    <input type="checkbox" checked={student.needsCare}
                                                        onChange={e => handleFieldChange(student.id, 'needsCare', e.target.checked)}
                                                        title="配慮"
                                                        aria-label="配慮"
                                                        className="w-4 h-4 text-amber-500 rounded border-gray-300 focus:ring-amber-400 cursor-pointer" />
                                                </td>
                                                {/* 旧クラス */}
                                                <td className="px-1 py-1 text-center">
                                                    <input value={student.previousClass}
                                                        onChange={e => handleFieldChange(student.id, 'previousClass', e.target.value)}
                                                        title="旧クラス"
                                                        placeholder="例:A"
                                                        className="w-full px-1 py-1.5 focus:bg-white bg-transparent border border-transparent hover:border-gray-300 focus:border-blue-400 focus:ring-1 focus:ring-blue-400 rounded text-sm text-center outline-none transition-all placeholder-gray-300 uppercase"
                                                        maxLength={4} />
                                                </td>
                                                {/* 削除 */}
                                                <td className="px-2 py-1 text-center">
                                                    <button onClick={() => handleDeleteStudent(student.id)}
                                                        className="text-gray-300 hover:text-red-500 text-sm p-1 rounded transition-colors" title="削除">✕</button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {studentList.length === 0 && (
                                        <tr>
                                            <td colSpan={10} className="text-center py-12 text-gray-400">
                                                まだ児童が登録されていません。<br />
                                                <button onClick={handleAddStudent} className="text-blue-500 hover:underline mt-2 inline-block">＋ 児童を追加する</button>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* 凡例（コンパクト版） */}
                    <div className="mt-3 flex items-center gap-4 text-[10px] text-gray-400 flex-wrap pb-4">
                        <span>◎○△ の意味が分からないときは「💡 入力のめやす」を押してください</span>
                        <span>│</span>
                        <span>学力・生活：<b className="text-blue-600">◎</b>特記すべき事項あり/高い <b className="text-amber-600">△</b>要注意/配慮 <span className="text-gray-400">—</span>普通（未入力）</span>
                    </div>
                </div>
            </main>

            {/* ===== フッター追加アクション ===== */}
            <div className="sticky bottom-0 p-4 bg-white border-t border-gray-200 z-10 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                <div className="flex gap-2">
                    <button onClick={handleAddStudent} className="flex-1 py-3 border-2 border-dashed border-gray-300 text-gray-500 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors font-medium text-sm flex items-center justify-center gap-2">
                        <span>➕ 1名追加 (手入力)</span>
                        <span className="text-xs font-normal text-gray-400">Ctrl+Enter</span>
                    </button>
                    {(onNext || onBack) && (
                        <div className="flex gap-2 ml-4">
                            {onBack && (
                                <button onClick={onBack} className="px-6 py-3 text-sm font-medium text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                                    戻る
                                </button>
                            )}
                            {onNext && (
                                <button onClick={onNext}
                                    disabled={studentList.length === 0}
                                    className="px-6 py-3 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                                    {onNextLabel || '次へ'}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

