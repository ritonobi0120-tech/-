import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import type { Student, ClassData, EvalMark, Relationship, RelationLabels, RelationType } from '../types';
import { DEFAULT_RELATION_LABELS, normalizeRelationLabels } from './relationLabels';

// ============================================================
// 入力正規化ユーティリティ
// ============================================================

/**
 * セル値を安全な文字列に正規化する。
 * - number/boolean/null/undefined → String()
 * - NFKC正規化（全角英数→半角、異体字統一）
 * - 全角スペース → 半角スペース
 * - 前後の空白除去
 */
export function normalizeValue(v: unknown): string {
    return String(v ?? '')
        .normalize('NFKC')
        .replace(/[\u3000\u00A0]/g, ' ')
        .trim();
}

/**
 * 行データの各セルを正規化し、空行を除去する
 */
function normalizeRows(rows: Record<string, unknown>[]): Record<string, string>[] {
    return rows
        .map(row => {
            const normalized: Record<string, string> = {};
            for (const [key, val] of Object.entries(row)) {
                normalized[normalizeValue(key)] = normalizeValue(val);
            }
            return normalized;
        })
        .filter(row => Object.values(row).some(v => v !== ''));
}

// ============================================================
// 列名自動マッピング（揺らぎ対応）
// ============================================================

export const COLUMN_ALIASES: Record<string, string[]> = {
    name: ['名前', '氏名', 'name', '児童名', '生徒名', 'なまえ', '姓名'],
    furigana: ['ふりがな', 'フリガナ', 'かな', 'よみ', '読み', 'kana', 'よみがな', 'ヨミガナ'],
    gender: ['性別', 'gender', '男女', 'sex'],
    studentNumber: ['番号', '出席番号', 'no', '出席', 'no.'],
    score: ['学力', '成績', '評価', 'score'],
    leaderScore: ['リーダー', 'leader', 'リーダー性'],
    lifeScore: ['生活', 'life', '生活面'],
    needsCare: ['配慮', '支援', 'care', '要配慮'],
    supportNeeds: ['配慮詳細', '支援内容', '配慮内容'],
    previousClass: ['クラス', '旧クラス', 'class', '学級', '旧', '前クラス', 'prev', '元クラス', '現クラス', '組'],
    tags: ['タグ', '役割', 'tag', '係'],
};

/**
 * 列名リストから各フィールドに最適なマッピングを自動推測する
 */
export function autoMapColumns(columns: string[]): Record<string, string> {
    const mapping: Record<string, string> = {};
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
        const match = columns.find(c => {
            const cl = normalizeValue(c).toLowerCase();
            return aliases.some(a => cl.includes(a.toLowerCase()));
        });
        if (match) mapping[field] = match;
    }
    return mapping;
}

// ============================================================
// インポート警告の生成
// ============================================================

export interface ImportWarning {
    level: 'info' | 'warn' | 'error';
    message: string;
}

/**
 * 列の中身からひらがな/カタカナ比率を計算し、氏名とふりがなの入れ替わりを検知
 */
export function detectNameFuriganaSwap(
    rows: Record<string, string>[],
    nameCol: string | undefined,
    furiganaCol: string | undefined,
): boolean {
    if (!nameCol || !furiganaCol) return false;
    const sample = rows.slice(0, 10);
    let nameKanaCount = 0;
    let furiganaKanjiCount = 0;
    for (const row of sample) {
        const nameVal = row[nameCol] || '';
        const furiVal = row[furiganaCol] || '';
        // 氏名列にかな文字が多いか
        if (/^[\u3040-\u309F\u30A0-\u30FF\s]+$/.test(nameVal)) nameKanaCount++;
        // ふりがな列に漢字が多いか
        if (/[\u4E00-\u9FFF]/.test(furiVal)) furiganaKanjiCount++;
    }
    // サンプルの過半数が入れ替わっていると判定
    return nameKanaCount > sample.length / 2 || furiganaKanjiCount > sample.length / 2;
}

/**
 * インポートデータの品質チェックを行い、警告リストを返す
 */
export function validateImportData(
    rows: Record<string, string>[],
    mapping: Record<string, string>,
): ImportWarning[] {
    const warnings: ImportWarning[] = [];

    // 必須列チェック
    if (!mapping['name']) {
        warnings.push({ level: 'error', message: '必須列「氏名」が見つかりません。列名を確認してください。' });
    }
    if (!mapping['gender']) {
        warnings.push({ level: 'warn', message: '「性別」列が未設定です。全て「女」として仮設定されます。' });
    }

    // ふりがな空欄チェック
    if (mapping['furigana']) {
        const emptyFurigana = rows.filter(r => !r[mapping['furigana']]).length;
        if (emptyFurigana > 0) {
            warnings.push({ level: 'info', message: `ふりがな未入力: ${emptyFurigana}人（50音ソートが不完全になる可能性があります）` });
        }
    } else {
        warnings.push({ level: 'info', message: 'ふりがな列が未設定です。50音順の並び替えができません。' });
    }

    // 旧クラス空欄チェック
    if (mapping['previousClass']) {
        const emptyPrev = rows.filter(r => !r[mapping['previousClass']]).length;
        if (emptyPrev > 0) {
            warnings.push({ level: 'info', message: `旧クラス未入力: ${emptyPrev}人` });
        }
    }

    // 性別判定不能チェック
    if (mapping['gender']) {
        const unknownGender = rows.filter(r => {
            const v = normalizeValue(r[mapping['gender']]).toLowerCase();
            return v !== '' && !['男', 'male', 'm', '男子', '男性', '女', 'female', 'f', '女子', '女性'].includes(v);
        }).length;
        if (unknownGender > 0) {
            warnings.push({ level: 'warn', message: `性別が読み取れない: ${unknownGender}人（「女」として仮設定されます）` });
        }
    }

    // 氏名/ふりがな入れ替わり検知
    if (detectNameFuriganaSwap(rows, mapping['name'], mapping['furigana'])) {
        warnings.push({ level: 'warn', message: '⚠ 「氏名」と「ふりがな」の列が入れ替わっている可能性があります。下の「⇅ 入れ替え」ボタンで修正できます。' });
    }

    return warnings;
}

// ============================================================
// ファイル読み込み
// ============================================================

/**
 * CSVまたはExcelファイルを読み込み、正規化済みの行データ配列を返す
 */
export function parseSpreadsheetFile(file: File): Promise<Record<string, string>[]> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target!.result as ArrayBuffer);
                const workbook = XLSX.read(data, { type: 'array', raw: false });
                if (workbook.SheetNames.length === 0) {
                    reject(new Error('シートが見つかりません。ファイルが空か、対応していない形式です。'));
                    return;
                }
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
                const normalized = normalizeRows(rawData);
                resolve(normalized);
            } catch (err) {
                if (err instanceof Error) {
                    reject(err);
                } else {
                    reject(new Error('ファイルの読み込みに失敗しました。CSV (.csv) または Excel (.xlsx) ファイルを使用してください。'));
                }
            }
        };
        reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。ファイルが破損していないか確認してください。'));
        reader.readAsArrayBuffer(file);
    });
}

/**
 * 行データから Student オブジェクトに変換
 */
export function rowsToStudents(
    rows: Record<string, string>[],
    columnMapping: Record<string, string>,
): Student[] {
    return rows.map((row, index) => {
        const get = (field: string): string => normalizeValue(row[columnMapping[field]]);
        const id = createImportedStudentId(index);
        const rawName = get('name');
        const rawNumber = get('studentNumber');
        return {
            id,
            name: rawName || `生徒${index + 1}`,
            furigana: get('furigana'),
            gender: detectGender(get('gender')),
            studentNumber: parseInt(rawNumber || `${index + 1}`, 10) || (index + 1),
            academicMark: parseEvalMark(get('score')),
            lifeMark: parseEvalMark(get('lifeScore')),
            leaderMark: parseLeaderMark(get('leaderScore')),
            tags: get('tags').split(/[,、]/).filter(Boolean).map(s => s.trim()),
            needsCare: isTrue(get('needsCare')),
            supportNeeds: get('supportNeeds'),
            previousClass: get('previousClass').slice(0, 2),
            customFields: {},
        };
    });
}

function createImportedStudentId(index: number): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `imported_${crypto.randomUUID()}`;
    }
    return `imported_${Date.now()}_${index + 1}_${Math.random().toString(36).slice(2, 8)}`;
}

function detectGender(value: string): 'male' | 'female' {
    const v = normalizeValue(value).toLowerCase();
    if (['男', 'male', 'm', '男子', '男性'].includes(v)) return 'male';
    if (['女', 'female', 'f', '女子', '女性'].includes(v)) return 'female';
    return 'female'; // 判定不能時はfemaleにフォールバック
}

function parseEvalMark(value: string | undefined): EvalMark {
    if (!value) return '';
    const v = normalizeValue(value);
    if (v === '◎' || v === '5' || v === '4') return '◎';
    if (v === '○' || v === '◯' || v === '3') return '○';
    if (v === '△' || v === '2' || v === '1') return '△';
    return '';
}

function parseLeaderMark(value: string | undefined): '' | '○' {
    if (!value) return '';
    const v = normalizeValue(value).toLowerCase();
    if (['○', '◯', '1', 'true', 'yes', 'あり', '丸'].includes(v)) return '○';
    return '';
}

function isTrue(value: string | undefined): boolean {
    if (!value) return false;
    const v = normalizeValue(value).toLowerCase();
    return ['○', '◯', '1', 'true', 'yes', 'はい', 'あり'].includes(v);
}

function getSortKey(student: Student): string {
    return normalizeValue(student.furigana || student.name || '');
}

function getDisplayWidth(value: unknown): number {
    const text = String(value ?? '');
    let width = 0;
    for (const char of text) {
        width += /[ -~]/.test(char) ? 1 : 2;
    }
    return width;
}

function applyAutoColumnWidths(
    worksheet: XLSX.WorkSheet,
    rows: Record<string, string>[],
    minimumWidths: number[] = [],
) {
    if (rows.length === 0) return;

    const headers = Object.keys(rows[0]);
    worksheet['!cols'] = headers.map((header, index) => {
        const maxWidth = rows.reduce((currentMax, row) => {
            return Math.max(currentMax, getDisplayWidth(row[header]));
        }, getDisplayWidth(header));

        return {
            wch: Math.max(minimumWidths[index] || 0, maxWidth + 2),
        };
    });
}

function buildClassExportRows(
    classes: Record<string, ClassData>,
    classOrder: string[],
    students: Record<string, Student>,
): Record<string, string>[] {
    const rows: Record<string, string>[] = [];

    for (const classId of classOrder) {
        if (classId === 'unassigned') continue;
        const cls = classes[classId];
        if (!cls) continue;

        const classStudents = cls.studentIds
            .map((studentId) => students[studentId])
            .filter((student): student is Student => !!student)
            .sort((a, b) => getSortKey(a).localeCompare(getSortKey(b), 'ja'));

        classStudents.forEach((student, index) => {
            rows.push({
                '新クラス': cls.name,
                '50音順番号': String(index + 1),
                '氏名': student.name,
                '旧クラス': student.previousClass || '',
            });
        });
    }

    return rows;
}

/**
 * クラス編成結果をExcelファイルとしてエクスポート
 */
export function exportToExcel(
    classes: Record<string, ClassData>,
    classOrder: string[],
    students: Record<string, Student>,
) {
    const workbook = XLSX.utils.book_new();

    const nameListData = buildClassExportRows(classes, classOrder, students);
    const ws1 = XLSX.utils.json_to_sheet(nameListData);
    applyAutoColumnWidths(ws1, nameListData, [10, 12, 18, 10]);
    ws1['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' };
    ws1['!autofilter'] = { ref: 'A1:D1' };
    XLSX.utils.book_append_sheet(workbook, ws1, 'クラス別名簿');

    const mappingData: Record<string, string>[] = [];
    for (const classId of classOrder) {
        if (classId === 'unassigned') continue;
        const cls = classes[classId];
        if (!cls) continue;
        const classStudents = cls.studentIds
            .map((studentId) => students[studentId])
            .filter((student): student is Student => !!student)
            .sort((a, b) => getSortKey(a).localeCompare(getSortKey(b), 'ja'));

        for (const [index, s] of classStudents.entries()) {
            mappingData.push({
                '新クラス': cls.name,
                '50音順番号': String(index + 1),
                '氏名': s.name,
                '旧クラス': s.previousClass,
            });
        }
    }
    const ws2 = XLSX.utils.json_to_sheet(mappingData);
    applyAutoColumnWidths(ws2, mappingData, [10, 12, 18, 10]);
    ws2['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' };
    ws2['!autofilter'] = { ref: 'A1:D1' };
    XLSX.utils.book_append_sheet(workbook, ws2, '新旧対応表');

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/octet-stream' });
    saveAs(blob, `クラス編成_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * CSVとしてエクスポート
 */
export function exportToCsv(
    classes: Record<string, ClassData>,
    classOrder: string[],
    students: Record<string, Student>,
) {
    const rows: string[] = ['クラス,番号,氏名,ふりがな,性別,学力,生活,リーダー,配慮,旧クラス'];
    for (const classId of classOrder) {
        if (classId === 'unassigned') continue;
        const cls = classes[classId];
        for (const sId of cls.studentIds) {
            const s = students[sId];
            rows.push([
                cls.name,
                s.studentNumber,
                s.name,
                s.furigana,
                s.gender === 'male' ? '男' : '女',
                s.academicMark || '',
                s.lifeMark || '',
                s.leaderMark || '',
                s.needsCare ? '○' : '',
                s.previousClass,
            ].join(','));
        }
    }

    const bom = '\uFEFF';
    const blob = new Blob([bom + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    saveAs(blob, `クラス編成_${new Date().toISOString().slice(0, 10)}.csv`);
}

// ============================================================
// 名簿テンプレート（名前だけ＝シンプル版）
//
// テンプレートは「氏名」「ふりがな」のみ。
// 性別・学力・配慮などはアプリ内のUIで入力させる。
// ============================================================

/**
 * Excel版テンプレートをダウンロード
 */
export function downloadTemplate() {
    const workbook = XLSX.utils.book_new();

    const templateData = [
        { '氏名': '（例）山田 太郎', 'ふりがな': 'やまだ たろう', '旧クラス': '1A' },
        { '氏名': '（例）鈴木 花子', 'ふりがな': 'すずき はなこ', '旧クラス': '1B' },
        { '氏名': '（例）佐藤 一郎', 'ふりがな': 'さとう いちろう', '旧クラス': '1C' },
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
        { wch: 20 },  // 氏名
        { wch: 20 },  // ふりがな
        { wch: 10 },  // 旧クラス
    ];
    XLSX.utils.book_append_sheet(workbook, ws, '名簿');

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/octet-stream' });
    saveAs(blob, 'クラス編成_名簿テンプレート.xlsx');
}

/**
 * CSV版テンプレートをダウンロード（Googleスプレッドシート用）
 */
export function downloadTemplateCsv() {
    const bom = '\uFEFF';
    const rows = [
        '氏名,ふりがな,旧クラス',
        '（例）山田 太郎,やまだ たろう,1A',
        '（例）鈴木 花子,すずき はなこ,1B',
        '（例）佐藤 一郎,さとう いちろう,1C',
    ];
    const blob = new Blob([bom + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    saveAs(blob, 'クラス編成_名簿テンプレート.csv');
}

// ============================================================
// 関係性データのエクスポート
// ============================================================

function getRelationTypeLabels(relationLabels?: RelationLabels): Record<RelationType, string> {
    return normalizeRelationLabels(relationLabels);
}

/**
 * 関係性データを行データに変換（共通ロジック）
 * A側で50音ソート、重複を自動排除
 */
function buildRelationshipRows(
    relationships: Relationship[],
    students: Record<string, Student>,
    relationLabels?: RelationLabels,
): Record<string, string>[] {
    const labels = getRelationTypeLabels(relationLabels);
    // 重複排除（A-B/B-Aの組を同一とみなす）
    const seen = new Set<string>();
    const unique: Relationship[] = [];
    for (const r of relationships) {
        const key = [r.studentA, r.studentB].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(r);
    }

    // A側ふりがなで50音ソート
    unique.sort((a, b) => {
        const sa = students[a.studentA];
        const sb = students[b.studentA];
        const fa = sa?.furigana || sa?.name || '';
        const fb = sb?.furigana || sb?.name || '';
        return fa.localeCompare(fb, 'ja');
    });

    return unique.map(r => {
        const sa = students[r.studentA];
        const sb = students[r.studentB];
        return {
            '種別': labels[r.type] || r.type,
            '児童A氏名': sa?.name || r.studentA,
            '児童Aふりがな': sa?.furigana || '',
            '児童A旧クラス': sa?.previousClass || '',
            '児童B氏名': sb?.name || r.studentB,
            '児童Bふりがな': sb?.furigana || '',
            '児童B旧クラス': sb?.previousClass || '',
            'メモ': r.reason || '',
        };
    });
}

/**
 * 関係性データをExcelとしてエクスポート（typeごとにシート分け + 児童Aグルーピング）
 */
export function exportRelationshipsToExcel(
    relationships: Relationship[],
    students: Record<string, Student>,
    relationLabels: RelationLabels = DEFAULT_RELATION_LABELS,
) {
    const workbook = XLSX.utils.book_new();
    const labels = getRelationTypeLabels(relationLabels);

    // 重複排除
    const seen = new Set<string>();
    const unique: Relationship[] = [];
    for (const r of relationships) {
        const key = [r.studentA, r.studentB].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(r);
    }

    // typeごとにグルーピング
    const byType: Record<string, Relationship[]> = {
        hard_ng: [],
        soft_ng: [],
        must_together: [],
    };
    for (const r of unique) {
        if (byType[r.type]) byType[r.type].push(r);
    }

    const headerRow = ['児童A番号', '児童A氏名', '児童Aふりがな', '児童A旧クラス', '→', '児童B番号', '児童B氏名', '児童Bふりがな', '児童B旧クラス', 'メモ'];
    const colWidths = [
        { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 3 },
        { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 24 },
    ];

    // 児童Aごとにグルーピングした行データを構築
    const buildGroupedRows = (rels: Relationship[]): string[][] => {
        // 児童Aでグルーピング
        const groupMap = new Map<string, Relationship[]>();
        for (const r of rels) {
            const key = r.studentA;
            if (!groupMap.has(key)) groupMap.set(key, []);
            groupMap.get(key)!.push(r);
        }

        // 児童Aのふりがなで50音ソート
        const sortedKeys = [...groupMap.keys()].sort((a, b) => {
            const sa = students[a];
            const sb = students[b];
            const fa = sa?.furigana || sa?.name || '';
            const fb = sb?.furigana || sb?.name || '';
            return fa.localeCompare(fb, 'ja');
        });

        const rows: string[][] = [];
        for (const key of sortedKeys) {
            const group = groupMap.get(key)!;
            const sa = students[key];
            for (const r of group) {
                const sb = students[r.studentB];
                rows.push([
                    sa?.studentNumber?.toString() || '',
                    sa?.name || key,
                    sa?.furigana || '',
                    sa?.previousClass || '',
                    '↔',
                    sb?.studentNumber?.toString() || '',
                    sb?.name || r.studentB,
                    sb?.furigana || '',
                    sb?.previousClass || '',
                    r.reason || '',
                ]);
            }
            // グループ区切り用空行
            rows.push(Array(10).fill(''));
        }
        // 末尾の空行を除去
        if (rows.length > 0 && rows[rows.length - 1].every(c => c === '')) {
            rows.pop();
        }
        return rows;
    };

    // --- 全件シート ---
    const allSorted = [...unique].sort((a, b) => {
        const sa = students[a.studentA];
        const sb = students[b.studentA];
        return (sa?.furigana || sa?.name || '').localeCompare(sb?.furigana || sb?.name || '', 'ja');
    });
    if (allSorted.length > 0) {
        const allRows = buildRelationshipRows(allSorted, students, labels);
        const wsAll = XLSX.utils.json_to_sheet(allRows);
        wsAll['!cols'] = [
            { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 8 },
            { wch: 16 }, { wch: 16 }, { wch: 8 }, { wch: 20 },
        ];
        XLSX.utils.book_append_sheet(workbook, wsAll, '全件一覧');
    }

    // --- typeごとのシート（児童Aグルーピング版） ---
    for (const type of Object.keys(labels) as RelationType[]) {
        const label = labels[type];
        const rels = byType[type];
        if (!rels || rels.length === 0) continue;

        const dataRows = buildGroupedRows(rels);
        const sheetData = [headerRow, ...dataRows];
        const ws = XLSX.utils.aoa_to_sheet(sheetData);
        ws['!cols'] = colWidths;

        // ヘッダー固定（1行目をフリーズ）
        ws['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' };

        // オートフィルタ（全列）
        const lastCol = String.fromCharCode(64 + headerRow.length); // J
        ws['!autofilter'] = { ref: `A1:${lastCol}${sheetData.length}` };

        XLSX.utils.book_append_sheet(workbook, ws, label);
    }

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/octet-stream' });
    saveAs(blob, `関係性データ_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 関係性データをCSVとしてエクスポート
 */
export function exportRelationshipsToCsv(
    relationships: Relationship[],
    students: Record<string, Student>,
    relationLabels: RelationLabels = DEFAULT_RELATION_LABELS,
) {
    const header = '種別,児童A氏名,児童Aふりがな,児童A旧クラス,児童B氏名,児童Bふりがな,児童B旧クラス,メモ';
    const dataRows = buildRelationshipRows(relationships, students, relationLabels);
    const csvRows = [header, ...dataRows.map(row =>
        [
            row['種別'], row['児童A氏名'], row['児童Aふりがな'], row['児童A旧クラス'],
            row['児童B氏名'], row['児童Bふりがな'], row['児童B旧クラス'],
            `"${(row['メモ'] || '').replace(/"/g, '""')}"`,
        ].join(',')
    )];

    const bom = '\uFEFF';
    const blob = new Blob([bom + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    saveAs(blob, `関係性データ_${new Date().toISOString().slice(0, 10)}.csv`);
}

