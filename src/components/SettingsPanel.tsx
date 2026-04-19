

interface SettingsPanelProps {
    isOpen: boolean;
    onClose: () => void;
    numClasses: number;
    onNumClassesChange: (n: number) => void;
}

export function SettingsPanel({ isOpen, onClose, numClasses, onNumClassesChange }: SettingsPanelProps) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-xl max-w-md w-full mx-4">
                <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
                    <div className="flex items-center justify-between">
                        <h2 className="text-lg font-bold text-gray-800">⚙️ クラス設定</h2>
                        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
                    </div>
                </div>

                <div className="p-6 space-y-6">
                    <div>
                        <label className="text-sm font-medium text-gray-700 block mb-2">クラス数</label>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => numClasses > 2 && onNumClassesChange(numClasses - 1)}
                                disabled={numClasses <= 2}
                                className="w-10 h-10 rounded-lg border border-gray-300 flex items-center justify-center text-lg font-bold hover:bg-gray-50 disabled:opacity-30"
                            >
                                −
                            </button>
                            <span className="text-3xl font-bold text-blue-600 min-w-[3rem] text-center">{numClasses}</span>
                            <button
                                onClick={() => numClasses < 8 && onNumClassesChange(numClasses + 1)}
                                disabled={numClasses >= 8}
                                className="w-10 h-10 rounded-lg border border-gray-300 flex items-center justify-center text-lg font-bold hover:bg-gray-50 disabled:opacity-30"
                            >
                                ＋
                            </button>
                        </div>
                        <p className="text-xs text-gray-400 mt-2">2〜8クラスまで設定できます</p>
                    </div>
                </div>

                <div className="px-6 py-4 border-t bg-gray-50 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                    >
                        OK
                    </button>
                </div>
            </div>
        </div>
    );
}
