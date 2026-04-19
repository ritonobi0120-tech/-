import fs from 'node:fs/promises';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { chromium } from 'file:///C:/Users/riton/Projects/note-style/node_modules/playwright/index.mjs';

const OUTPUT_DIR = 'C:/Users/riton/Documents/output/playwright/class-assignment-local-test';
const APP_URL = 'http://127.0.0.1:4173';
const STORAGE_KEY = 'class-assignment-project';
const NUM_CLASSES = 4;
const STUDENT_COUNT = 100;
const HARD_NG_COUNT = 50;

const surnames = [
  ['佐藤', 'さとう'],
  ['鈴木', 'すずき'],
  ['高橋', 'たかはし'],
  ['田中', 'たなか'],
  ['伊藤', 'いとう'],
  ['渡辺', 'わたなべ'],
  ['山本', 'やまもと'],
  ['中村', 'なかむら'],
  ['小林', 'こばやし'],
  ['加藤', 'かとう'],
  ['吉田', 'よしだ'],
  ['山田', 'やまだ'],
  ['佐々木', 'ささき'],
  ['山口', 'やまぐち'],
  ['松本', 'まつもと'],
  ['井上', 'いのうえ'],
  ['木村', 'きむら'],
  ['林', 'はやし'],
  ['斎藤', 'さいとう'],
  ['清水', 'しみず'],
  ['阿部', 'あべ'],
  ['森', 'もり'],
  ['池田', 'いけだ'],
  ['橋本', 'はしもと'],
  ['石川', 'いしかわ'],
];

const boys = [
  ['大翔', 'ひろと'],
  ['陽翔', 'はると'],
  ['湊', 'みなと'],
  ['蒼', 'あおい'],
  ['蓮', 'れん'],
  ['樹', 'いつき'],
  ['悠真', 'ゆうま'],
  ['颯太', 'そうた'],
  ['朝陽', 'あさひ'],
  ['律', 'りつ'],
];

const girls = [
  ['結菜', 'ゆいな'],
  ['陽葵', 'ひまり'],
  ['凛', 'りん'],
  ['芽依', 'めい'],
  ['紬', 'つむぎ'],
  ['莉子', 'りこ'],
  ['澪', 'みお'],
  ['琴葉', 'ことは'],
  ['結衣', 'ゆい'],
  ['咲希', 'さき'],
];

const hardReasons = [
  '席が近いと衝突が続きやすい',
  '活動中に言い合いになりやすい',
  '距離が近いと注意が増えやすい',
  '同じ集団になると競争が強く出やすい',
  '休み時間にトラブルが起きやすい',
];

function mulberry32(seed) {
  return function () {
    let t = seed += 0x6d2b79f5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20260318);

function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function weightedMark() {
  const value = random();
  if (value < 0.17) return '◎';
  if (value < 0.77) return '○';
  return '△';
}

function buildStudents() {
  const students = [];
  const previousClasses = ['A', 'B', 'C', 'D', 'E'];
  for (let i = 0; i < STUDENT_COUNT; i += 1) {
    const gender = i % 2 === 0 ? 'male' : 'female';
    const [lastName, lastKana] = surnames[Math.floor(i / 4) % surnames.length];
    const firstPool = gender === 'male' ? boys : girls;
    const [firstName, firstKana] = firstPool[Math.floor(i / 2) % firstPool.length];
    const needsCare = random() < 0.11;
    const leaderMark = random() < 0.16 ? '○' : '';
    const previousClass = previousClasses[i % previousClasses.length];
    const studentNumber = i + 1;

    students.push({
      id: `s_demo_${String(studentNumber).padStart(3, '0')}`,
      name: `${lastName} ${firstName}`,
      furigana: `${lastKana} ${firstKana}`,
      gender,
      studentNumber,
      academicMark: weightedMark(),
      lifeMark: weightedMark(),
      leaderMark,
      needsCare,
      supportNeeds: needsCare ? pick(['落ち着いた声かけ', '見通しの共有', '安心できる友達の配置', '個別フォロー']) : '',
      previousClass,
      tags: [],
      customFields: {},
    });
  }
  return students;
}

function makePairKey(a, b) {
  return [a, b].sort().join('__');
}

function buildHardNgRelationships(students) {
  const usedPairs = new Set();
  const degree = new Map(students.map((student) => [student.id, 0]));
  const relationships = [];

  while (relationships.length < HARD_NG_COUNT) {
    let created = false;
    for (let attempt = 0; attempt < 8000; attempt += 1) {
      const a = pick(students);
      const b = pick(students);
      if (a.id === b.id) continue;
      if ((degree.get(a.id) || 0) >= 3 || (degree.get(b.id) || 0) >= 3) continue;
      const key = makePairKey(a.id, b.id);
      if (usedPairs.has(key)) continue;

      usedPairs.add(key);
      degree.set(a.id, (degree.get(a.id) || 0) + 1);
      degree.set(b.id, (degree.get(b.id) || 0) + 1);
      relationships.push({
        id: `rel_demo_hard_${String(relationships.length + 1).padStart(3, '0')}`,
        studentA: a.id,
        studentB: b.id,
        type: 'hard_ng',
        reason: pick(hardReasons),
      });
      created = true;
      break;
    }

    if (!created) {
      throw new Error('絶対NGのランダム生成に失敗しました');
    }
  }

  return relationships;
}

function buildState(studentMap, relationships) {
  return {
    schemaVersion: 1,
    screen: 'setup',
    numClasses: NUM_CLASSES,
    students: studentMap,
    relationships,
    selectedPreset: 'balanced',
    conditionWeights: {
      gender: 75,
      academic: 70,
      leader: 55,
      life: 40,
      care: 70,
      previousClass: 60,
    },
    activeTab: 'students',
    classes: {},
    classOrder: [],
    scoreBreakdown: null,
    plans: [],
    showPlanComparison: false,
  };
}

async function ensureOutputDir() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
}

async function setProjectState(page, state) {
  await page.addInitScript(({ storageKey, value }) => {
    localStorage.setItem(storageKey, value);
  }, {
    storageKey: STORAGE_KEY,
    value: JSON.stringify(state),
  });
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);
}

function sortKey(value) {
  return String(value ?? '').normalize('NFKC');
}

function getDisplayWidth(value) {
  const text = String(value ?? '');
  let width = 0;
  for (const char of text) {
    width += /[ -~]/.test(char) ? 1 : 2;
  }
  return width;
}

function verifySheetRows(sheetName, sheetRows) {
  const classMap = new Map();
  for (const row of sheetRows) {
    if (!classMap.has(row['新クラス'])) classMap.set(row['新クラス'], []);
    classMap.get(row['新クラス']).push(row);
  }

  if (classMap.size !== NUM_CLASSES) {
    throw new Error(`${sheetName} のクラス数が ${NUM_CLASSES} ではありません: ${classMap.size}`);
  }

  for (const [className, rows] of classMap.entries()) {
    for (let i = 0; i < rows.length; i += 1) {
      const number = Number(rows[i]['50音順番号']);
      if (number !== i + 1) {
        throw new Error(`${sheetName} の ${className} で50音順番号が連番ではありません`);
      }
    }
  }
}

function verifyColumnWidths(sheetName, rows, widths) {
  const headers = Object.keys(rows[0] || {});
  headers.forEach((header, index) => {
    const maxWidth = rows.reduce((currentMax, row) => {
      return Math.max(currentMax, getDisplayWidth(row[header]));
    }, getDisplayWidth(header));
    const actualWidth = widths[index];
    if (typeof actualWidth !== 'number' || actualWidth < maxWidth) {
      throw new Error(`${sheetName} の列幅が不足しています: ${header} width=${actualWidth} required>=${maxWidth}`);
    }
  });
}

async function inspectWorkbook(downloadPath) {
  const workbookBuffer = await fs.readFile(downloadPath);
  const workbook = XLSX.read(workbookBuffer, { type: 'buffer', cellStyles: true });
  const targetHeaders = ['新クラス', '50音順番号', '氏名', '旧クラス'];
  const summary = {
    workbookPath: downloadPath,
    sheetNames: workbook.SheetNames,
    sheets: {},
  };

  for (const sheetName of ['クラス別名簿', '新旧対応表']) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      throw new Error(`${sheetName} シートが見つかりません`);
    }

    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    const headers = Object.keys(rows[0] || {});
    if (JSON.stringify(headers) !== JSON.stringify(targetHeaders)) {
      throw new Error(`${sheetName} の見出しが想定と違います: ${headers.join(', ')}`);
    }
    if (rows.length !== STUDENT_COUNT) {
      throw new Error(`${sheetName} の行数が ${STUDENT_COUNT} 件ではありません: ${rows.length}`);
    }
    verifySheetRows(sheetName, rows);

    const widths = (sheet['!cols'] || []).map((col) => col?.wch ?? null);
    verifyColumnWidths(sheetName, rows, widths);
    summary.sheets[sheetName] = {
      rowCount: rows.length,
      headers,
      widths,
      sampleRows: rows.slice(0, 5),
    };
  }

  return summary;
}

async function runBrowserFlow(state) {
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
  });
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1500, height: 980 },
    deviceScaleFactor: 1.25,
  });
  const page = await context.newPage();

  await setProjectState(page, state);
  await page.getByText('児童情報の設定', { exact: false }).waitFor({ timeout: 120000 });
  await page.getByRole('button', { name: /編成ボードへ進む/ }).first().click();
  await page.getByRole('button', { name: /✨ 自動編成/ }).waitFor({ timeout: 120000 });
  await page.getByRole('button', { name: /✨ 自動編成/ }).click();
  await page.waitForFunction(
    () => /配置済/.test(document.body.innerText) && /100/.test(document.body.innerText),
    { timeout: 120000 },
  );
  await page.waitForTimeout(2000);
  const savedState = await page.evaluate((storageKey) => {
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);
  if (!savedState) {
    throw new Error('自動編成後の保存状態を取得できませんでした');
  }

  const screenshotPath = path.join(OUTPUT_DIR, 'workspace-100-hardng50.png');
  await page.screenshot({
    path: screenshotPath,
    clip: { x: 0, y: 0, width: 1500, height: 700 },
  });

  const downloadPromise = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: /⚙️ 設定・出力/ }).click();
  await page.getByRole('button', { name: /Excel \(.xlsx\)/ }).click();
  const download = await downloadPromise;
  const downloadPath = path.join(OUTPUT_DIR, 'class-assignment-export-100-hardng50.xlsx');
  await download.saveAs(downloadPath);

  await browser.close();

  return { screenshotPath, downloadPath, savedState };
}

async function main() {
  await ensureOutputDir();
  const students = buildStudents();
  const relationships = buildHardNgRelationships(students);
  const studentMap = Object.fromEntries(students.map((student) => [student.id, student]));
  const state = buildState(studentMap, relationships);

  await fs.writeFile(
    path.join(OUTPUT_DIR, 'demo-project-state-100-hardng50.json'),
    JSON.stringify(state, null, 2),
    'utf8',
  );

  const { screenshotPath, downloadPath, savedState } = await runBrowserFlow(state);
  await fs.writeFile(
    path.join(OUTPUT_DIR, 'saved-state-after-autoassign-100-hardng50.json'),
    JSON.stringify(savedState, null, 2),
    'utf8',
  );
  const workbookSummary = await inspectWorkbook(downloadPath);
  const summary = {
    generatedAt: new Date().toISOString(),
    appUrl: APP_URL,
    studentCount: students.length,
    relationshipCount: relationships.length,
    relationType: 'hard_ng',
    screenshotPath,
    workbookSummary,
  };

  const summaryPath = path.join(OUTPUT_DIR, 'test-summary-100-hardng50.json');
  await fs.writeFile(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

await main();
