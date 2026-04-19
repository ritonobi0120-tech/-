import { useCallback, useRef } from 'react';
import { HomeScreen } from './components/HomeScreen';
import { StudentEditor } from './components/StudentEditor';
import { RelationshipSetup } from './components/RelationshipSetup';
import { Board } from './components/Board';
// import { RelationshipEditor } from './components/RelationshipEditor'; // Removed, integrated into tab
import { WeightSliders } from './components/WeightSliders';
import { getPresetWeights } from './presets';
import { PlanComparison } from './components/PlanComparison';
import { PrintPreview } from './components/PrintPreview';
import { PrintRelationships } from './components/PrintRelationships';
import { parseSpreadsheetFile, rowsToStudents, autoMapColumns, exportToExcel, exportToCsv, exportRelationshipsToExcel, exportRelationshipsToCsv } from './utils/exportUtils';
import type { AssignmentPlan } from './utils/planGenerator';
import { useProjectState, exportProjectJson, importProjectJson, clearStoredProject } from './hooks/useProjectState';
import type { Student, Relationship, ClassData, BoardData } from './types';
import { useState } from 'react';
import type { WorkerRequest, WorkerResponse } from './workers/assignWorker';

function App() {
  const { state, dispatch, undo, redo, canUndo, canRedo, historySize } = useProjectState();

  // UI-only state (永続化しない)
  const [showOptionMenu, setShowOptionMenu] = useState(false);

  const [showUnassigned, setShowUnassigned] = useState(true); // 仮置き場の表示切替
  const [isDndEnabled, setIsDndEnabled] = useState(true);
  const [twoRowLayout, setTwoRowLayout] = useState(false);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [showAllClassInfo, setShowAllClassInfo] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showPrintRelationships, setShowPrintRelationships] = useState(false);
  const [toast, setToast] = useState<{ message: string, isError: boolean } | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast(prev => {
      if (prev?.message === message && prev?.isError === isError) {
        if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
        toastTimeoutRef.current = window.setTimeout(() => setToast(null), 5000);
        return prev;
      }
      if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = window.setTimeout(() => setToast(null), 5000);
      return { message, isError };
    });
  }, []);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsCalculating(false);
  }, []);

  const projectFileRef = useRef<HTMLInputElement>(null);

  // ---- 便利なエイリアス ----
  const { screen, numClasses, students, relationships, relationLabels, selectedPreset, conditionWeights, classes, classOrder, scoreBreakdown, plans, showPlanComparison } = state;

  // ---- ホーム画面 ----
  const handleImportFile = useCallback(async (file: File) => {
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) return;

      const cols = Object.keys(rows[0]);
      const mapping = autoMapColumns(cols);

      const imported = rowsToStudents(rows, mapping);
      const studentMap: Record<string, Student> = {};
      for (const s of imported) studentMap[s.id] = s;
      dispatch({ type: 'SET_STUDENTS', students: studentMap });
      dispatch({ type: 'SET_SCREEN', screen: 'students' });
      showToast('ファイルをインポートしました');
    } catch {
      showToast('ファイルの読み込みに失敗しました。CSV または Excel ファイルを選択してください。', true);
    }
  }, [dispatch, showToast]);

  // ---- プロジェクト保存/復元 ----
  const handleExportProject = useCallback(() => {
    exportProjectJson(state);
    showToast('プロジェクトを保存しました');
  }, [state, showToast]);

  const handleImportProject = useCallback(async (file: File) => {
    try {
      const project = await importProjectJson(file);
      dispatch({ type: 'RESTORE', state: project });
      showToast('プロジェクトを復元しました');
    } catch (e) {
      showToast((e as Error).message, true);
    }
  }, [dispatch, showToast]);

  // ---- 編成画面（ワークスペース）への遷移 ----
  const handleGoToWorkspace = useCallback(() => {
    // クラスが未作成の場合は初期化する
    if (Object.keys(classes).length === 0) {
      const newClasses: Record<string, ClassData> = {};
      const allStudentIds = Object.keys(students);

      for (let i = 0; i < numClasses; i++) {
        const classId = `class${i + 1}`;
        newClasses[classId] = { id: classId, name: `${i + 1}組`, studentIds: [] };
      }
      newClasses['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: allStudentIds };

      const newClassOrder = [...Array.from({ length: numClasses }, (_, i) => `class${i + 1}`), 'unassigned'];

      dispatch({ type: 'INIT_BOARD', classes: newClasses, classOrder: newClassOrder });
    }
    dispatch({ type: 'SET_SCREEN', screen: 'workspace' });
  }, [students, numClasses, classes, dispatch]);

  // ホーム画面の「新しく始める」用: クラス初期化 → setup画面へ
  const handleStartSetup = useCallback(() => {
    if (Object.keys(classes).length === 0) {
      const newClasses: Record<string, ClassData> = {};
      const allStudentIds = Object.keys(students);

      for (let i = 0; i < numClasses; i++) {
        const classId = `class${i + 1}`;
        newClasses[classId] = { id: classId, name: `${i + 1}組`, studentIds: [] };
      }
      newClasses['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: allStudentIds };

      const newClassOrder = [...Array.from({ length: numClasses }, (_, i) => `class${i + 1}`), 'unassigned'];

      dispatch({ type: 'INIT_BOARD', classes: newClasses, classOrder: newClassOrder });
    }
    dispatch({ type: 'SET_SCREEN', screen: 'setup' });
  }, [students, numClasses, classes, dispatch]);

  // ---- 自動割り当て（V2, Web Worker） ----
  const handleAutoAssign = useCallback(() => {
    if (Object.keys(classes).length === 0) return;

    if (workerRef.current) terminateWorker();

    setIsCalculating(true);
    // setWorkerProgress('自動編成を実行中...'); // This line was not in the original code, but was in the diff. Removing it to be faithful.
    const worker = new Worker(new URL('./workers/assignWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const jobId = `autoAssign-${crypto.randomUUID()}`;

    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const { jobId: resJobId, requestType, type, result, error } = e.data;
      if (resJobId !== jobId) return;

      if (type === 'ERROR') {
        showToast(`エラーが発生しました: ${error}`, true);
        terminateWorker();
        return;
      }

      if (type === 'SUCCESS' && requestType === 'AUTO_ASSIGN') {
        const { feasibility } = result;
        // まず実現可能性チェックの結果を見る
        if (!feasibility.feasible) {
          showToast(`⚠️ 条件に矛盾があります: ${feasibility.errors[0]}...`, true);
          terminateWorker();
          return;
        }
        if (feasibility.warnings.length > 0) {
          showToast(`⚠️ 警告: ${feasibility.warnings[0]}...`, true);
          // 自動続行か、あるいはUIを止めないためそのまま通す。ここではUIブロックを避けるため通す。
        }

        const newClasses: Record<string, ClassData> = {};
        for (let i = 0; i < numClasses; i++) {
          const classId = `class${i + 1}`;
          newClasses[classId] = { id: classId, name: `${i + 1}組`, studentIds: result.classes[classId] || [] };
        }
        const assignedIds = new Set<string>(Object.values(result.classes).flat() as string[]);
        const unassignedIds = Object.keys(students).filter(id => !assignedIds.has(id));
        newClasses['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: unassignedIds };

        const newClassOrder = [...Array.from({ length: numClasses }, (_, i) => `class${i + 1}`), 'unassigned'];
        dispatch({ type: 'AUTO_ASSIGN', classes: newClasses, classOrder: newClassOrder, breakdown: result.breakdown });
        terminateWorker();
      }
    };

    worker.onerror = (err) => {
      showToast(`ワーカーエラーが発生しました: ${err.message}`, true);
      terminateWorker();
    };

    worker.onmessageerror = () => {
      showToast('ワーカー通信エラーが発生しました', true);
      terminateWorker();
    };

    const msg: WorkerRequest = {
      jobId,
      type: 'AUTO_ASSIGN',
      payload: { students, numClasses, relationships, weights: conditionWeights }
    };
    worker.postMessage(msg);
  }, [students, classes, numClasses, relationships, conditionWeights, dispatch, showToast, terminateWorker]);

  // ---- 3案比較 (Web Worker) ----
  const handleGeneratePlans = useCallback(() => {
    if (Object.keys(classes).length === 0) return;

    if (workerRef.current) terminateWorker();

    setIsCalculating(true);
    const worker = new Worker(new URL('./workers/assignWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const jobId = `generatePlans-${crypto.randomUUID()}`;

    // 案生成前にFeasibilityをチェックさせるためのメッセージ
    const msg: WorkerRequest = {
      jobId,
      type: 'CHECK_FEASIBILITY',
      payload: { students, numClasses, relationships }
    };

    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const { jobId: resJobId, requestType, type, result, error } = e.data;
      if (resJobId !== jobId) return;

      if (type === 'ERROR') {
        showToast(`エラーが発生しました: ${error}`, true);
        terminateWorker();
        return;
      }

      if (type === 'PROGRESS') {
        return;
      }

      if (type === 'SUCCESS') {
        if (requestType === 'CHECK_FEASIBILITY') {
          const feasibility = result;
          if (!feasibility.feasible) {
            showToast(`⚠️ 条件に矛盾があります: ${feasibility.errors[0]}...`, true);
            terminateWorker();
            return;
          }

          // 矛盾がなければプラン生成を要求
          const req: WorkerRequest = {
            jobId,
            type: 'GENERATE_PLANS',
            payload: { students, numClasses, relationships, weights: conditionWeights, planCount: 3 }
          };
          worker.postMessage(req);
        } else if (requestType === 'GENERATE_PLANS') {
          if (!Array.isArray(result) || result.length === 0) {
            showToast('条件を満たす比較案を作れませんでした。条件やロックを見直してください。', true);
            terminateWorker();
            return;
          }
          dispatch({ type: 'SET_PLANS', plans: result, showPlanComparison: true });
          terminateWorker();
        }
      }
    };

    worker.onerror = (err) => {
      showToast(`ワーカーエラーが発生しました: ${err.message}`, true);
      terminateWorker();
    };

    worker.onmessageerror = () => {
      showToast('ワーカー通信エラーが発生しました', true);
      terminateWorker();
    };

    worker.postMessage(msg);
  }, [students, classes, numClasses, relationships, conditionWeights, dispatch, showToast, terminateWorker]);

  const handleSelectPlan = useCallback((plan: AssignmentPlan) => {
    dispatch({ type: 'SELECT_PLAN', classes: plan.classes, classOrder: plan.classOrder, breakdown: plan.scores });
    dispatch({ type: 'CLOSE_PLAN_COMPARISON' });
  }, [dispatch]);

  // ---- 部分再最適化 (P4, Web Worker) ----
  const handleReOptimize = useCallback(() => {
    if (Object.keys(classes).length === 0) return;

    // ロック済み生徒のクラスマッピングを構築
    const lockedAssignments: Record<string, string> = {};
    for (const [classId, classData] of Object.entries(classes)) {
      if (classId === 'unassigned') continue;
      for (const sid of classData.studentIds) {
        if (students[sid]?.locked) {
          lockedAssignments[sid] = classId;
        }
      }
    }

    const lockedCount = Object.keys(lockedAssignments).length;
    if (lockedCount === 0) {
      showToast('🔒 ロックされた児童がいません。名前の横の🔒ボタンで固定したい児童をロックしてから使ってください。', true);
      return;
    }

    if (workerRef.current) terminateWorker();

    setIsCalculating(true);
    const worker = new Worker(new URL('./workers/assignWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const jobId = `reOptimize-${crypto.randomUUID()}`;

    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const { jobId: resJobId, requestType, type, result, error } = e.data;
      if (resJobId !== jobId) return;

      if (type === 'ERROR') {
        showToast(`エラーが発生しました: ${error}`, true);
        terminateWorker();
        return;
      }

      if (type === 'SUCCESS' && requestType === 'AUTO_ASSIGN') {
        const { feasibility } = result;
        if (!feasibility.feasible) {
          showToast(`⚠️ 条件に矛盾があります: ${feasibility.errors[0]}...`, true);
          terminateWorker();
          return;
        }
        if (feasibility.warnings.length > 0) {
          showToast(`⚠️ 警告: ${feasibility.warnings[0]}...`, true);
        }

        const newClasses: Record<string, ClassData> = {};
        for (let i = 0; i < numClasses; i++) {
          const classId = `class${i + 1}`;
          newClasses[classId] = { id: classId, name: `${i + 1}組`, studentIds: result.classes[classId] || [] };
        }
        const assignedIds = new Set<string>(Object.values(result.classes).flat() as string[]);
        const unassignedIds = Object.keys(students).filter(id => !assignedIds.has(id));
        newClasses['unassigned'] = { id: 'unassigned', name: '一時置き場（仮置き）', studentIds: unassignedIds };

        const newClassOrder = [...Array.from({ length: numClasses }, (_, i) => `class${i + 1}`), 'unassigned'];
        dispatch({ type: 'AUTO_ASSIGN', classes: newClasses, classOrder: newClassOrder, breakdown: result.breakdown });
        terminateWorker();
      }
    };

    worker.onerror = (err) => {
      showToast(`ワーカーエラーが発生しました: ${err.message}`, true);
      terminateWorker();
    };

    worker.onmessageerror = () => {
      showToast('ワーカー通信エラーが発生しました', true);
      terminateWorker();
    };

    const msg: WorkerRequest = {
      jobId,
      type: 'AUTO_ASSIGN',
      payload: { students, numClasses, relationships, weights: conditionWeights, seed: Date.now(), lockedAssignments }
    };
    worker.postMessage(msg);
  }, [students, classes, numClasses, relationships, conditionWeights, dispatch, showToast, terminateWorker]);

  // ---- ロック数 ----
  const lockedCount = Object.values(students).filter(s => s.locked).length;

  // ---- Board用のBoardData構築 ----
  // workspace画面なら、生徒が1人以上いればBoardを表示可能
  const boardData: BoardData | null = screen === 'workspace' && Object.keys(students).length > 0 && Object.keys(classes).length > 0
    ? { students, classes, classOrder, relationships, conditionWeights }
    : null;

  const handleResume = useCallback(() => {
    if (Object.keys(classes).length > 0) {
      dispatch({ type: 'SET_SCREEN', screen: 'workspace' });
    } else {
      dispatch({ type: 'SET_SCREEN', screen: 'setup' });
    }
  }, [classes, dispatch]);

  const handleDeleteData = useCallback(() => {
    if (window.confirm("この端末に保存されている作業データをすべて削除します（元に戻せません）。\nよろしいですか？")) {
      clearStoredProject();
      window.location.reload();
    }
  }, []);

  // ---- 画面分岐 ----
  if (screen === 'home') {
    return (
      <HomeScreen
        numClasses={numClasses}
        onNumClassesChange={n => dispatch({ type: 'SET_NUM_CLASSES', numClasses: n })}
        onImportFile={handleImportFile}
        onImportProject={handleImportProject}
        onStartWorkspace={handleStartSetup}
        hasSavedData={Object.keys(students).length > 0}
        onResume={handleResume}
        onDeleteData={handleDeleteData}
      />
    );
  }

  // ---- 設定・準備画面 (Setup) ----
  if (screen === 'setup' || screen === 'students' || screen === 'relationships' || screen === 'weights') {
    const isTab = (tab: string) => state.activeTab === tab || (screen === tab && screen !== 'setup');
    return (
      <div className="h-screen bg-gray-100 flex flex-col items-center py-4 px-4 print:hidden overflow-hidden">
        <div className="w-full max-w-5xl bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden flex flex-col h-full max-h-full">
          {/* Header */}
          <div className="p-4 border-b flex justify-between items-center bg-gray-50 shrink-0">
            <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <span>⚙️</span> クラス編成の準備
            </h1>
            <div className="flex items-center gap-4">
              <button
                onClick={() => dispatch({ type: 'SET_SCREEN', screen: 'home' })}
                className="px-4 py-2 text-sm text-gray-500 hover:text-gray-800 hover:bg-gray-200 rounded-lg transition-colors"
                title="データは自動保存されています"
              >
                ← ホームへ戻る
              </button>
              <button
                onClick={handleGoToWorkspace}
                className="px-5 py-2 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm transition-colors flex items-center gap-2"
              >
                📝 編成ボードへ進む →
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-200 bg-white shrink-0">
            {(['students', 'relationships'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => dispatch({ type: 'SET_TAB', tab })}
                className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors ${isTab(tab)
                  ? 'border-blue-500 text-blue-700 bg-blue-50/30'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                  }`}
              >
                {tab === 'students' ? '① 児童一覧' : '② 関係性設定'}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto bg-white">
            <div className="p-0 h-full">
              {isTab('students') && (
                <StudentEditor
                  students={students}
                  onUpdate={s => dispatch({ type: 'SET_STUDENTS', students: s })}
                  onNext={() => dispatch({ type: 'SET_TAB', tab: 'relationships' })}
                  onNextLabel="次へ: 関係性設定 →"
                />
              )}
              {isTab('relationships') && (
                <RelationshipSetup
                  students={students}
                  relationships={relationships}
                  relationLabels={relationLabels}
                  onUpdate={(rels: Relationship[]) => dispatch({ type: 'SET_RELATIONSHIPS', relationships: rels })}
                  onRelationLabelsChange={(nextLabels) => dispatch({ type: 'SET_RELATION_LABELS', relationLabels: nextLabels })}
                  onBack={() => dispatch({ type: 'SET_TAB', tab: 'students' })}
                  onNext={handleGoToWorkspace}
                  onNextLabel="📝 編成ボードへ進む →"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- ワークスペース画面 (P1: 会議モード) ----
  const totalStudents = Object.keys(students).length;
  const assignedStudents = Object.entries(classes)
    .filter(([id]) => id !== 'unassigned')
    .reduce((sum, [, cls]) => sum + cls.studentIds.length, 0);

  return (
    <div className="h-screen print:h-auto flex print:block bg-gray-50 print:bg-white overflow-hidden print:overflow-visible">
      {/* ===== メインエリア (Board) ===== */}
      <main className="flex-1 flex flex-col min-w-0 bg-gray-50 print:bg-white relative z-0">
        {/* ヘッダーツールバー */}
        <header className="bg-white print:hidden shadow-sm px-4 py-2 flex flex-wrap items-center justify-between relative z-50 border-b shrink-0 min-h-[60px] gap-y-2">
          {/* 左側: 設定・状態 */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <button
                onClick={() => !isCalculating && setShowOptionMenu(!showOptionMenu)}
                disabled={isCalculating}
                className="px-3 py-1.5 text-sm font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-1 shadow-sm"
                title="その他の設定・保存・出力メニュー"
              >
                ⚙️ 設定・出力 ▾
              </button>
              {showOptionMenu && (
                <div className="absolute left-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 min-w-[220px] py-1 max-h-[80vh] overflow-y-auto">
                  <button
                    onClick={() => {
                      dispatch({ type: 'SET_SCREEN', screen: 'setup' });
                      dispatch({ type: 'SET_TAB', tab: 'students' });
                      setShowOptionMenu(false);
                    }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                  >📝 名簿・条件の変更</button>
                  <div className="w-full px-4 py-2 text-sm flex items-center justify-between border-t border-gray-100 hover:bg-gray-50">
                    <span className="flex items-center gap-2 text-gray-700">🔄 クラス数を変更</span>
                    <select
                      className="border border-gray-300 rounded px-1.5 py-0.5 text-xs bg-white text-gray-700 cursor-pointer outline-none hover:border-blue-400 font-bold"
                      value={numClasses}
                      onChange={(e) => {
                        const n = parseInt(e.target.value, 10);
                        if (n && n >= 2 && n <= 10 && n !== numClasses) {
                          if (window.confirm(`クラス数を ${n} に変更しますか？\n\n※現在の割り当て状態はリセットされますが、児童データや条件設定は保持されます。`)) {
                            dispatch({ type: 'SET_NUM_CLASSES', numClasses: n });
                            dispatch({ type: 'REBUILD_CLASSES', numClasses: n });
                            showToast(`クラス数を ${n} に変更しました`);
                            setShowOptionMenu(false);
                          }
                        }
                      }}
                      title="クラス数を変更（2〜10）"
                    >
                      {[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}クラス</option>)}
                    </select>
                  </div>

                  <div className="px-4 py-1.5 text-xs font-bold text-gray-500 bg-gray-50 border-t border-gray-100 mt-1">高度な操作</div>
                  <button
                    onClick={() => { setShowWeightModal(true); setShowOptionMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b border-gray-100"
                  ><span>🎯</span> ねらい設定（編成バランスの調整）</button>
                  <button
                    onClick={() => { handleGeneratePlans(); setShowOptionMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b border-gray-100 font-bold text-indigo-700"
                  ><span>📊</span> 3案を作成して比較する</button>

                  <button
                    onClick={() => {
                      if (window.confirm("これまでの割り当てや固定をすべてリセットし、ゼロから作り直します。\n本当によろしいですか？")) {
                        handleAutoAssign();
                        setShowOptionMenu(false);
                      }
                    }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-red-50 flex items-center gap-2 text-red-600 font-bold"
                  ><span>⚠️</span> 完全に作り直す（シャッフル）</button>

                  <div className="px-4 py-1.5 text-xs font-bold text-gray-500 bg-gray-50 border-t border-gray-100 mt-1">ファイル出力 / 保存</div>
                  <button
                    onClick={() => { exportToExcel(classes, classOrder, students); setShowOptionMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                  ><span>📊</span> Excel (.xlsx)</button>
                  <button
                    onClick={() => { exportToCsv(classes, classOrder, students); setShowOptionMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-t border-gray-100"
                  ><span>📄</span> CSV (.csv)</button>

                  <div className="px-4 py-1.5 text-xs font-bold text-gray-500 bg-gray-50 border-t border-gray-100 mt-1">関係性データ出力</div>
                  <button
                    onClick={() => { exportRelationshipsToExcel(relationships, students, relationLabels); setShowOptionMenu(false); }}
                    disabled={relationships.length === 0}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  ><span>📋</span> 関係性をExcelで出力</button>
                  <button
                    onClick={() => { exportRelationshipsToCsv(relationships, students, relationLabels); setShowOptionMenu(false); }}
                    disabled={relationships.length === 0}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-t border-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  ><span>📋</span> 関係性をCSVで出力</button>
                  <button
                    onClick={() => { setShowPrintRelationships(true); setShowOptionMenu(false); }}
                    disabled={relationships.length === 0}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-t border-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  ><span>🖨️</span> 関係性を印刷</button>
                  <button
                    onClick={() => { handleExportProject(); setShowOptionMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-t border-gray-100"
                  ><span>💾</span> プロジェクト保存</button>
                </div>
              )}
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs text-gray-600 bg-gray-100 px-2 py-1.5 rounded-lg whitespace-nowrap">
              <span>児童: <strong className="text-gray-800">{totalStudents}名</strong></span>
              <span className="text-gray-300">|</span>
              <span className="font-bold text-blue-600">{numClasses}</span>組
              <span className="text-gray-300">|</span>
              配置済 <span className="font-bold text-green-600">{assignedStudents}</span>
            </div>

            {/* ロック数 */}
            {lockedCount > 0 && (
              <div className="px-2 py-1 bg-amber-50 text-amber-700 text-xs rounded border border-amber-200 font-medium whitespace-nowrap">
                🔒 {lockedCount}名固定
              </div>
            )}
          </div>

          {/* 右側: 主要操作アクション群 */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* チェックボックス群 */}
            <label
              className="flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-1.5 rounded cursor-pointer hover:bg-gray-200 transition-colors whitespace-nowrap"
              title="カードをドラッグ＆ドロップでつかんで移動できます"
            >
              <input type="checkbox" checked={isDndEnabled} onChange={e => setIsDndEnabled(e.target.checked)} className="rounded" />
              <span>ドラッグ移動</span>
            </label>

            {numClasses >= 5 && (
              <label
                className="flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-1.5 rounded cursor-pointer hover:bg-gray-200 transition-colors whitespace-nowrap"
                title="クラスを上下2段に表示して一画面に収めます"
              >
                <input type="checkbox" checked={twoRowLayout} onChange={e => setTwoRowLayout(e.target.checked)} className="rounded" />
                <span>2段表示</span>
              </label>
            )}

            {/* 仮置き場 */}
            <label
              className={`flex items-center gap-1.5 text-[11px] font-medium px-2 py-1.5 rounded transition-colors ${(totalStudents - assignedStudents) > 0
                ? 'bg-amber-50 text-amber-700 cursor-not-allowed border border-amber-200'
                : 'bg-gray-100 text-gray-600 cursor-pointer hover:bg-gray-200'
                }`}
              title={(totalStudents - assignedStudents) > 0 ? '⚠️ 仮置き場に児童が残っているため非表示にできません' : '仮置き場の表示/非表示を切り替えます'}
            >
              <input
                type="checkbox"
                checked={showUnassigned || (totalStudents - assignedStudents) > 0}
                disabled={(totalStudents - assignedStudents) > 0}
                onChange={(e) => setShowUnassigned(e.target.checked)}
                className="rounded"
              />
              仮置場{((totalStudents - assignedStudents) > 0) ? `(${totalStudents - assignedStudents})` : ''}
            </label>

            {/* 構成表示 */}
            <label className="flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-1.5 rounded cursor-pointer hover:bg-gray-200 transition-colors whitespace-nowrap">
              <input
                type="checkbox"
                checked={showAllClassInfo}
                onChange={(e) => setShowAllClassInfo(e.target.checked)}
                className="rounded"
              />
              📊 構成表示
            </label>

            <div className="w-px h-5 bg-gray-200 mx-0.5 hidden sm:block"></div>

            {/* Undo/Redo */}
            <div className="flex items-center bg-gray-100 rounded-lg p-0.5">
              <button onClick={() => !isCalculating && undo()} disabled={!canUndo || isCalculating}
                className="px-2 py-1 text-sm text-gray-600 disabled:text-gray-400 hover:bg-white hover:shadow-sm rounded transition-all"
                title={`元に戻す (Ctrl+Z)${canUndo ? ` [${historySize}手]` : ''}`}>↩</button>
              <div className="w-px h-4 bg-gray-300 mx-0.5" />
              <button onClick={() => !isCalculating && redo()} disabled={!canRedo || isCalculating}
                className="px-2 py-1 text-sm text-gray-600 disabled:text-gray-400 hover:bg-white hover:shadow-sm rounded transition-all"
                title="やり直す (Ctrl+Y)">↪</button>
            </div>

            <div className="w-px h-5 bg-gray-200 mx-0.5 hidden sm:block"></div>

            {/* 印刷ボタン */}
            <button
              onClick={() => setShowPrintPreview(true)}
              disabled={totalStudents === 0}
              className="px-3 py-1.5 text-xs font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap flex items-center gap-1"
              title="編成結果を印刷 / PDF保存"
            >🖨 印刷</button>

            {/* 自動編成ボタン */}
            <button
              onClick={() => { if (lockedCount > 0) handleReOptimize(); else handleAutoAssign(); }}
              disabled={totalStudents === 0 || isCalculating}
              className="px-3 py-1.5 flex items-center gap-1.5 text-xs font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              title="ロックされた児童の位置を維持したまま、全体のバランスを最適化します"
            >
              {isCalculating ? (
                <>
                  <svg className="animate-spin -ml-1 mr-1 h-3 w-3 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  計算中...
                </>
              ) : (
                <>✨ 自動編成</>
              )}
            </button>
          </div>
        </header>

        {/* サマリー＆盤面 と ドロワーのコンテナ */}
        <div className="flex-1 overflow-hidden flex flex-row">

          {/* 左側：サマリー＆盤面 */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Board領域 */}
            <div className="flex-1 overflow-hidden relative print:overflow-visible">
              {boardData ? (
                <Board
                  classes={classes}
                  classOrder={classOrder}
                  students={students}
                  relationships={relationships}
                  relationLabels={relationLabels}
                  onClassesUpdate={(newClasses, newClassOrder) => {
                    dispatch({
                      type: 'AUTO_ASSIGN', // UndoのためにAUTO_ASSIGNを再利用するか、DND_UPDATE_CLASSES等にする（今回は既存のDND_UPDATEを使う）
                      classes: newClasses,
                      classOrder: newClassOrder,
                      breakdown: scoreBreakdown || {
                        total: 0, gender: 0, academicAvg: 0, academicDist: 0, leader: 0, life: 0, care: 0, previousClass: 0, softNg: 0, sizeBalance: 0, hardNgViolations: 0, mustTogetherViolations: 0,
                        softNgViolations: 0,
                      }
                    });
                  }}
                  onLogAction={(actionInfo) => {
                    console.log(actionInfo);
                  }}
                  onStudentLockToggle={(id: string) => {
                    if (students[id].locked) {
                      dispatch({ type: 'UNLOCK_STUDENT', studentId: id });
                    } else {
                      dispatch({ type: 'LOCK_STUDENT', studentId: id });
                    }
                  }}
                  isCalculating={isCalculating}
                  isDndEnabled={isDndEnabled}
                  twoRowLayout={twoRowLayout}
                  displayDensity="compact"
                  showUnassigned={showUnassigned}
                  showClassInfo={showAllClassInfo}
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-400 p-8 text-center bg-gray-50/50">
                  <div className="text-5xl mb-4 opacity-50">✨</div>
                  <p className="text-lg font-bold text-gray-500 mb-2">まだクラスが編成されていません</p>
                  <p className="text-sm">左側のパネルから児童情報と関係性・ねらいを設定し、<br />右上の「自動編成」ボタンを押すとここに結果が表示されます。</p>
                </div>
              )}
            </div>
          </div>

        </div>
      </main>

      {/* モーダル群（児童編集モーダルは全画面フローに統合されたため削除） */}

      {showPlanComparison && (
        <PlanComparison
          plans={plans}
          students={students}
          relationLabels={relationLabels}
          onSelectPlan={handleSelectPlan}
          onClose={() => dispatch({ type: 'CLOSE_PLAN_COMPARISON' })}
        />
      )}

      {/* プロジェクトインポート用hidden input */}
      <input ref={projectFileRef} type="file" accept=".json"
        aria-label="プロジェクトファイルを復元"
        title="プロジェクトファイルを復元"
        onChange={e => { if (e.target.files?.[0]) handleImportProject(e.target.files[0]); }}
        className="hidden" />

      {/* 印刷プレビューモーダル */}
      {showPrintPreview && (
        <PrintPreview
          classes={classes}
          classOrder={classOrder}
          students={students}
          relationships={relationships}
          relationLabels={relationLabels}
          onClose={() => setShowPrintPreview(false)}
        />
      )}

      {/* 関係性印刷プレビューモーダル */}
      {showPrintRelationships && (
        <PrintRelationships
          relationships={relationships}
          students={students}
          classes={classes}
          classOrder={classOrder}
          relationLabels={relationLabels}
          onClose={() => setShowPrintRelationships(false)}
        />
      )}

      {/* ねらい設定モーダル */}
      {showWeightModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={() => setShowWeightModal(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-gray-800">🎯 ねらい設定</h2>
              <button onClick={() => setShowWeightModal(false)} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
            </div>
            <WeightSliders
              weights={conditionWeights}
              onChange={(w) => dispatch({ type: 'SET_WEIGHTS', weights: w })}
              selectedPreset={selectedPreset}
              onPresetChange={(key) => dispatch({ type: 'SET_PRESET', preset: key, weights: getPresetWeights(key) })}
            />
            <div className="mt-6 flex justify-end">
              <button onClick={() => setShowWeightModal(false)} className="px-5 py-2 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors">
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 animate-fade-in-up">
          <div className={`px-4 py-3 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2 ${toast.isError ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'
            }`}>
            <span>{toast.isError ? '⚠️' : '✅'}</span>
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)} className="ml-2 hover:opacity-70">✕</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
