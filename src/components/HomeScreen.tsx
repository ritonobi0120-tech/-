import { useRef, useState } from 'react';
import { downloadTemplate, downloadTemplateCsv } from '../utils/exportUtils';

interface HomeScreenProps {
    numClasses: number;
    onNumClassesChange: (n: number) => void;
    onImportFile: (file: File) => void; // Keep this as the UI still uses it
    onImportProject?: (file: File) => void;
    onStartWorkspace?: () => void;
    hasSavedData?: boolean;
    onResume?: () => void;
    onDeleteData?: () => void;
}

export function HomeScreen({
    numClasses,
    onNumClassesChange,
    onImportFile, // Keep this
    onImportProject,
    onStartWorkspace,
    hasSavedData,
    onResume,
    onDeleteData
}: HomeScreenProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const projectInputRef = useRef<HTMLInputElement>(null);
    const [showGuide, setShowGuide] = useState(false);
    const [showTerms, setShowTerms] = useState(false);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) onImportFile(file);
    };

    const handleProjectChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) onImportProject?.(file);
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-violet-50 flex items-center justify-center p-6">
            <div className="w-full max-w-2xl">
                {/* タイトル */}
                <div className="text-center mb-10">
                    <div className="text-5xl mb-4">📋</div>
                    <h1 className="text-3xl font-bold text-gray-800 mb-2">クラス編成メーカー</h1>
                    <p className="text-gray-500">
                        児童の情報を入力して、最適なクラス編成を作成しましょう
                    </p>
                </div>

                {/* メインカード */}
                <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
                    {/* 作業データ復帰エリア (データ保持時のみ) */}
                    {hasSavedData && onResume && (
                        <div className="p-6 border-b border-gray-100 bg-blue-50/40">
                            <h2 className="text-lg font-bold text-gray-800 mb-2 flex items-center gap-2">
                                <span className="text-xl">💾</span> 前回の作業データがあります
                            </h2>
                            <p className="text-sm text-gray-600 mb-3">
                                自動保存されたデータから、直前の状態に復帰できます。
                            </p>
                            <p className="text-xs text-gray-500 mb-4 bg-white/60 p-2.5 rounded border border-blue-100 flex items-start gap-1.5 align-middle">
                                <span className="text-blue-500 font-bold shrink-0 mt-0.5">※</span>
                                <div>
                                    <span className="font-bold text-gray-700">安心・安全: </span>
                                    自動保存データはこの端末（ブラウザ内）にのみ保存され、外部サーバーへは一切送信されません。
                                </div>
                            </p>
                            <div className="flex flex-col sm:flex-row gap-3">
                                <button
                                    onClick={onResume}
                                    className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-sm flex items-center justify-center gap-2"
                                >
                                    <span className="text-xl">▶️</span>
                                    続きから再開する
                                </button>
                                {onDeleteData && (
                                    <button
                                        onClick={onDeleteData}
                                        className="py-3 px-4 bg-white text-red-600 border border-red-200 hover:bg-red-50 rounded-xl font-bold transition-colors shadow-sm flex items-center justify-center gap-2 whitespace-nowrap"
                                        title="この端末に保存されているデータを完全に削除します"
                                    >
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                        データ削除
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ステップ 1: クラス数 */}
                    <div className="p-6 border-b border-gray-100">
                        <div className="flex items-start gap-4">
                            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold shrink-0 mt-0.5">1</div>
                            <div className="flex-1">
                                <h2 className="text-lg font-bold text-gray-800 mb-1">新しいクラスの数を選んでください</h2>
                                <p className="text-sm text-gray-500 mb-4">来年度のクラス数を設定します。あとから変更もできます。</p>
                                <div className="flex items-center gap-4">
                                    <button
                                        onClick={() => numClasses > 2 && onNumClassesChange(numClasses - 1)}
                                        disabled={numClasses <= 2}
                                        className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-lg font-bold text-gray-600 disabled:opacity-30 transition-colors"
                                    >−</button>
                                    <div className="text-center">
                                        <span className="text-4xl font-bold text-blue-600">{numClasses}</span>
                                        <span className="text-sm text-gray-400 ml-1">クラス</span>
                                    </div>
                                    <button
                                        onClick={() => numClasses < 8 && onNumClassesChange(numClasses + 1)}
                                        disabled={numClasses >= 8}
                                        className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-lg font-bold text-gray-600 disabled:opacity-30 transition-colors"
                                    >＋</button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ステップ 2: 名簿テンプレート */}
                    <div className="p-6 border-b border-gray-100">
                        <div className="flex items-start gap-4">
                            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold shrink-0 mt-0.5">2</div>
                            <div className="flex-1">
                                <h2 className="text-lg font-bold text-gray-800 mb-1">名簿テンプレートをダウンロード</h2>
                                <p className="text-sm text-gray-500 mb-3">
                                    下のボタンで雛形をダウンロードし、<b>お名前だけ</b>入力してください。<br />
                                    <span className="text-gray-400">性別・学力などは次の画面でかんたんに入力できます。</span>
                                </p>

                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        onClick={downloadTemplate}
                                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 text-white font-bold shadow-sm hover:shadow-md hover:from-green-600 hover:to-emerald-700 transition-all"
                                    >
                                        <span className="text-lg">📥</span>
                                        <div className="text-left">
                                            <div className="text-sm">Excel版をダウンロード</div>
                                            <div className="text-[10px] text-green-100 font-normal">.xlsx ファイル</div>
                                        </div>
                                    </button>
                                    <button
                                        onClick={downloadTemplateCsv}
                                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border-2 border-gray-200 text-gray-700 font-bold hover:border-gray-300 hover:bg-gray-50 transition-all"
                                    >
                                        <span className="text-lg">📄</span>
                                        <div className="text-left">
                                            <div className="text-sm">CSV版をダウンロード</div>
                                            <div className="text-[10px] text-gray-400 font-normal">Googleスプレッドシート向け</div>
                                        </div>
                                    </button>
                                </div>

                                <div className="mt-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5">
                                    <div className="flex items-start gap-2">
                                        <span className="text-sm mt-0.5">💡</span>
                                        <div className="text-xs text-amber-800 leading-relaxed">
                                            <b>使い方</b>：ダウンロードしたファイルを開き、サンプル行を消して
                                            学校の名簿から<b>氏名</b>をコピペするだけでOK。
                                            一度作れば、端末が変わっても使い回せます。
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ステップ 3: 読み込み or 手動入力 */}
                    <div className="p-6">
                        <div className="flex items-start gap-4">
                            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold shrink-0 mt-0.5">3</div>
                            <div className="flex-1">
                                <h2 className="text-lg font-bold text-gray-800 mb-1">名簿を読み込む</h2>
                                <p className="text-sm text-gray-500 mb-4">
                                    入力済みのテンプレートを読み込むか、手動で入力してください。
                                </p>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {/* ファイルインポート */}
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="group flex flex-col items-center gap-3 p-5 rounded-xl border-2 border-dashed border-gray-200 hover:border-blue-400 hover:bg-blue-50 transition-all"
                                    >
                                        <div className="text-3xl">📄</div>
                                        <div className="text-center">
                                            <div className="text-sm font-bold text-gray-700 group-hover:text-blue-600">テンプレートを読み込む</div>
                                            <div className="text-xs text-gray-400 mt-1">Excel / CSV / Googleスプレッドシート</div>
                                        </div>
                                    </button>

                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept=".csv,.xlsx,.xls"
                                        onChange={handleFileChange}
                                        className="hidden"
                                        aria-label="名簿ファイルを選択"
                                    />

                                    {/* 新しく始める */}
                                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 flex flex-col justify-center transform transition duration-300 hover:shadow-md hover:-translate-y-1 group">
                                        <div className="text-4xl mb-4 group-hover:scale-110 transition-transform">✍️</div>
                                        <h2 className="text-xl font-bold text-gray-800 mb-2">画面上で１から作成</h2>
                                        <p className="text-sm text-gray-600 mb-6">
                                            アプリ内で直接、児童の名前を入力して編成を始めます。後から一括登録も可能です。
                                        </p>
                                        <button
                                            onClick={onStartWorkspace}
                                            className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition-colors shadow-sm"
                                        >
                                            新しく始める
                                        </button>
                                    </div>
                                </div>

                                {/* プロジェクト復元 */}
                                <div className="mt-4 pt-3 border-t border-gray-100">
                                    <button
                                        onClick={() => projectInputRef.current?.click()}
                                        className="text-xs text-blue-600 hover:text-blue-800 font-medium underline flex items-center justify-center w-full gap-1"
                                    >
                                        📂 前回の作業を再開する（プロジェクトファイル）
                                    </button>
                                    <input
                                        ref={projectInputRef}
                                        type="file"
                                        accept=".json"
                                        onChange={handleProjectChange}
                                        className="hidden"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 使い方ガイド & 利用規約 */}
                <div className="mt-6 space-y-3">
                    {/* 使い方ガイド */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        <button
                            onClick={() => setShowGuide(!showGuide)}
                            className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <span className="text-2xl">📖</span>
                                <div className="text-left">
                                    <div className="text-sm font-bold text-gray-800">使い方ガイド</div>
                                    <div className="text-xs text-gray-400">初めての方はこちら（全体の流れ）</div>
                                </div>
                            </div>
                            <span className={`text-gray-400 text-xs transition-transform duration-200 ${showGuide ? 'rotate-180' : ''}`}>▼</span>
                        </button>
                        {showGuide && (
                            <div className="px-6 pb-6 border-t border-gray-100">
                                <div className="pt-5 space-y-4">
                                    {/* ステップカード */}
                                    {[
                                        {
                                            step: 1, icon: '📋', title: 'クラス数を決める',
                                            desc: '来年度のクラス数を選びます。あとから変更できるので、まずは気軽に設定してOKです。',
                                            color: 'bg-blue-50 border-blue-200 text-blue-700',
                                        },
                                        {
                                            step: 2, icon: '📥', title: '名簿を取り込む',
                                            desc: 'テンプレート（Excel/CSV）をダウンロードし、お名前だけ入力して読み込みます。手動入力もOKです。',
                                            color: 'bg-green-50 border-green-200 text-green-700',
                                        },
                                        {
                                            step: 3, icon: '⚙️', title: '児童情報 & 関係性を設定',
                                            desc: '性別・学力・配慮の有無などを入力し、離したい組み合わせや一緒にしたい組み合わせを登録します。呼び方は学校向けに自由に変えられます。',
                                            color: 'bg-amber-50 border-amber-200 text-amber-700',
                                        },
                                        {
                                            step: 4, icon: '🎯', title: '自動編成 → 手動調整',
                                            desc: '「自動編成」ボタンを押すとAIが最適なクラス分けを提案。ドラッグ＆ドロップで微調整し、結果をExcelに出力できます。',
                                            color: 'bg-violet-50 border-violet-200 text-violet-700',
                                        },
                                    ].map(item => (
                                        <div key={item.step} className={`flex items-start gap-4 p-4 rounded-xl border ${item.color}`}>
                                            <div className="flex flex-col items-center gap-1 shrink-0">
                                                <span className="text-2xl">{item.icon}</span>
                                                <span className="text-[10px] font-bold opacity-60">STEP {item.step}</span>
                                            </div>
                                            <div>
                                                <div className="text-sm font-bold mb-1">{item.title}</div>
                                                <div className="text-xs leading-relaxed opacity-80">{item.desc}</div>
                                            </div>
                                        </div>
                                    ))}

                                    {/* 補足 */}
                                    <div className="bg-gray-50 rounded-xl p-4 space-y-2">
                                        <div className="flex items-start gap-2">
                                            <span className="text-sm shrink-0">🔒</span>
                                            <p className="text-xs text-gray-600 leading-relaxed">
                                                <b>データの安全性</b>：すべてのデータはこの端末のブラウザ内にのみ保存されます。外部サーバーへの送信は一切ありません。
                                            </p>
                                        </div>
                                        <div className="flex items-start gap-2">
                                            <span className="text-sm shrink-0">💾</span>
                                            <p className="text-xs text-gray-600 leading-relaxed">
                                                <b>自動保存</b>：作業中のデータは自動的に保存されます。ブラウザを閉じても、次回アクセス時に復帰できます。
                                            </p>
                                        </div>
                                        <div className="flex items-start gap-2">
                                            <span className="text-sm shrink-0">📤</span>
                                            <p className="text-xs text-gray-600 leading-relaxed">
                                                <b>端末移行</b>：「設定・出力」メニューから「プロジェクト保存（JSON）」でファイルに書き出し、別の端末で「プロジェクト復元」から読み込めます。
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 利用規約 */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        <button
                            onClick={() => setShowTerms(!showTerms)}
                            className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <span className="text-2xl">📜</span>
                                <div className="text-left">
                                    <div className="text-sm font-bold text-gray-800">利用規約・プライバシー</div>
                                    <div className="text-xs text-gray-400">ご利用にあたっての注意事項</div>
                                </div>
                            </div>
                            <span className={`text-gray-400 text-xs transition-transform duration-200 ${showTerms ? 'rotate-180' : ''}`}>▼</span>
                        </button>
                        {showTerms && (
                            <div className="px-6 pb-6 border-t border-gray-100">
                                <div className="pt-5 space-y-5 text-xs text-gray-600 leading-relaxed">
                                    <section>
                                        <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] font-bold">1</span>
                                            サービスの概要
                                        </h3>
                                        <p>
                                            本ツール（以下「本サービス」）は、学校の教職員を対象としたクラス編成支援ツールです。
                                            児童生徒の情報を入力し、条件に基づいた自動クラス分けの提案と手動調整を行うことができます。
                                            本サービスは無料でご利用いただけます。
                                        </p>
                                    </section>

                                    <section>
                                        <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-green-100 text-green-600 flex items-center justify-center text-[10px] font-bold">2</span>
                                            プライバシーとデータの取扱い
                                        </h3>
                                        <ul className="list-none space-y-2">
                                            <li className="flex items-start gap-2">
                                                <span className="text-green-500 font-bold shrink-0 mt-0.5">✓</span>
                                                <span>入力されたすべてのデータ（児童名・関係性等）は、<b>お使いの端末のブラウザ内（localStorage）にのみ</b>保存されます。</span>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                <span className="text-green-500 font-bold shrink-0 mt-0.5">✓</span>
                                                <span>外部サーバーへのデータ送信は<b>一切行いません</b>。アカウント登録も不要です。</span>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                <span className="text-green-500 font-bold shrink-0 mt-0.5">✓</span>
                                                <span>ブラウザのデータを消去すると、保存されたデータも削除されます。重要なデータはプロジェクト保存（JSON）をご利用ください。</span>
                                            </li>
                                        </ul>
                                    </section>

                                    <section>
                                        <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-[10px] font-bold">3</span>
                                            免責事項
                                        </h3>
                                        <ul className="list-none space-y-2">
                                            <li className="flex items-start gap-2">
                                                <span className="text-amber-500 shrink-0 mt-0.5">⚠</span>
                                                <span>本サービスの自動編成結果はあくまで<b>参考案</b>です。最終的なクラス編成の判断は、必ず教職員の責任のもとで行ってください。</span>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                <span className="text-amber-500 shrink-0 mt-0.5">⚠</span>
                                                <span>本サービスの利用により生じたいかなる損害についても、開発者は責任を負いかねます。</span>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                <span className="text-amber-500 shrink-0 mt-0.5">⚠</span>
                                                <span>本サービスは予告なく機能変更・サービス停止を行う場合があります。</span>
                                            </li>
                                        </ul>
                                    </section>

                                    <section>
                                        <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center text-[10px] font-bold">4</span>
                                            個人情報の取扱いに関するお願い
                                        </h3>
                                        <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                                            <p>
                                                <b className="text-red-700">重要：</b>本ツールに入力する児童生徒の個人情報は、各学校・教育委員会の<b>個人情報保護方針</b>に従って管理してください。
                                                共有端末でのご利用後は、必ずブラウザのデータ消去またはホーム画面の「データ削除」を実行することをお勧めします。
                                            </p>
                                        </div>
                                    </section>

                                    <section>
                                        <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center gap-2">
                                            <span className="w-5 h-5 rounded-full bg-gray-200 text-gray-600 flex items-center justify-center text-[10px] font-bold">5</span>
                                            推奨環境
                                        </h3>
                                        <p>
                                            Google Chrome / Microsoft Edge / Safari の最新版を推奨します。
                                            スマートフォンでもご利用いただけますが、画面の広いPC・タブレット端末での操作を推奨します。
                                        </p>
                                    </section>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                <p className="text-center text-xs text-gray-400 mt-6">
                    無料で使えるクラス替え支援ツール &copy; 2026
                </p>
            </div>
        </div>
    );
}
