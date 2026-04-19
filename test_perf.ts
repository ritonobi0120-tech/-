import { autoAssign } from './src/utils/autoAssign';
import { generateMultiplePlans } from './src/utils/planGenerator';
import type { Student, Relationship, ConditionWeights } from './src/types';

// 200人分のダミーデータを生成
const students: Record<string, Student> = {};
for (let i = 1; i <= 200; i++) {
    const id = `student${i}`;
    students[id] = {
        id,
        name: `Student ${i}`,
        furigana: `STUDENT ${i}`,
        gender: i % 2 === 0 ? 'male' : 'female',
        studentNumber: i,
        // 学力: ◎=20%, ○=50%, △=30%くらいにする
        academicMark: Math.random() < 0.2 ? '◎' : Math.random() < 0.7 ? '○' : '△',
        leaderMark: Math.random() > 0.8 ? '○' : '',
        lifeMark: Math.random() < 0.3 ? '◎' : Math.random() < 0.8 ? '○' : '△',
        needsCare: Math.random() > 0.9,
        supportNeeds: '',
        locked: false,
        previousClass: `old${(i % 5) + 1}`,
        tags: [],
        customFields: {}
    };
}

const numClasses = 6;

const relationships: Relationship[] = [];
// 10個のハードNG
for (let i = 0; i < 10; i++) {
    relationships.push({
        id: `rel${i}`,
        type: 'hard_ng',
        studentA: `student${i * 2 + 1}`,
        studentB: `student${i * 2 + 2}`,
        reason: 'test'
    });
}
// 10個のソフトNG
for (let i = 10; i < 20; i++) {
    relationships.push({
        id: `rel_soft_${i}`,
        type: 'soft_ng',
        studentA: `student${i * 2 + 1}`,
        studentB: `student${i * 2 + 2}`,
        reason: 'test'
    });
}

const weights: ConditionWeights = {
    gender: 50,
    academic: 50,
    leader: 50,
    life: 50,
    care: 50,
    previousClass: 50,
};

async function runTests() {
    console.log(`=== 200名, 6クラスでの収束度・エンドツーエンド検証 ===\n`);

    // ① 反復回数ごとのスコアの収束を確認
    const iterTargets = [10000, 50000, 100000, 200000];

    console.log(`▶ 測定1: 反復回数によるスコア収束 (単発 AUTO_ASSIGN)`);
    for (const target of iterTargets) {
        const start = performance.now();
        const res = autoAssign(students, numClasses, relationships, weights, 1234, undefined, undefined, target);
        const end = performance.now();

        console.log(`\n[${target}回設定] 実実行: ${res.executedIterations}回 | 時間: ${(end - start).toFixed(2)} ms`);
        console.log(`  総合スコア (ペナルティ): ${res.breakdown.total.toFixed(2)}`);
        console.log(`  内訳: [男女:${res.breakdown.gender.toFixed(2)}] [学力平均:${res.breakdown.academicAvg.toFixed(2)}] [学力帯域:${res.breakdown.academicDist.toFixed(2)}] [リーダー:${res.breakdown.leader.toFixed(2)}] [生活:${res.breakdown.life.toFixed(2)}] [配慮:${res.breakdown.care.toFixed(2)}] [旧クラス:${res.breakdown.previousClass.toFixed(2)}] [人数差:${res.breakdown.sizeBalance.toFixed(2)}]`);
    }

    // ② タイムキャップ (15ms制限) のテスト (意図的にタイムアウトさせる)
    console.log(`\n▶ 測定2: タイムキャップ (MaxMillis = 15ms) の動作検証`);
    const start2 = performance.now();
    const res2 = autoAssign(students, numClasses, relationships, weights, 1234, undefined, 15, 500000);
    const end2 = performance.now();
    console.log(`  [制限15ms] 経過時間: ${(end2 - start2).toFixed(2)} ms | 実実行回数: ${res2.executedIterations}回 | スコア: ${res2.breakdown.total.toFixed(2)}`);

    // ③ E2E 3案生成 (10万回設定、1500ms制限)
    console.log(`\n▶ 測定3: エンドツーエンド 3案生成 (GENERATE_PLANS + Worker想定の条件)`);
    const start3 = performance.now();
    const plans = generateMultiplePlans(students, numClasses, relationships, weights, 3, () => { }, 1500);
    const end3 = performance.now();
    console.log(`  E2E合計時間: ${(end3 - start3).toFixed(2)} ms\n`);

    plans.forEach((p) => {
        console.log(`  [${p.label}] スコア: ${p.scores.total.toFixed(2)} | 実実行回数: ${p.executedIterations}`);
    });

}

runTests();
