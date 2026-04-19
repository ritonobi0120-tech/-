import { autoAssign } from './src/utils/autoAssign';
import { generateMultiplePlans } from './src/utils/planGenerator';
import type { Student, Relationship, ConditionWeights } from './src/types';
import * as fs from 'fs';

// ==========================================
// テストデータの生成
// ==========================================
const numStudents = 200;
const numClasses = 6;
const students: Record<string, Student> = {};
const prevClassList = ['1', '2', '3', '4', '5'];
for (let i = 1; i <= numStudents; i++) {
    const isMale = i % 2 !== 0;
    const academicMark = i % 10 === 0 ? '◎' : i % 5 === 0 ? '△' : '○';
    const leaderMark = i % 15 === 0 ? '○' : null;
    const needsCare = i % 25 === 0;
    const prevClass = prevClassList[i % prevClassList.length];

    students[`student${i}`] = {
        id: `student${i}`,
        name: `生徒${i}`,
        gender: isMale ? 'male' : 'female',
        academicMark,
        sportMark: null,
        leaderMark,
        lifeMark: null,
        needsCare,
        tags: [],
        previousClass: prevClass
    };
}

const relationships: Relationship[] = [];
// Hard NG x 10
for (let i = 1; i <= 10; i++) {
    relationships.push({
        id: `hard_ng_${i}`,
        studentA: `student${i}`,
        studentB: `student${i + 50}`,
        type: 'hard_ng',
        reason: 'ハードNG制約'
    });
}
// Soft NG x 10
for (let i = 11; i <= 20; i++) {
    relationships.push({
        id: `soft_ng_${i}`,
        studentA: `student${i}`,
        studentB: `student${i + 80}`,
        type: 'soft_ng',
        reason: 'ソフトNG制約'
    });
}

const weights: ConditionWeights = {
    gender: 1.0,
    academic: 1.0,
    leader: 1.0,
    life: 0.5,
    care: 1.0,
    previousClass: 1.0
};

console.log("==========================================");
console.log(" 【1案 / 3案生成のAudit出力確認】");
console.log("==========================================");
// 1案生成
const singleResult = autoAssign(students, numClasses, relationships, weights, 1, undefined, 1500, 100000);
fs.writeFileSync('audit_sample.json', JSON.stringify(singleResult.audit, null, 2));
console.log("\n[1案の監査レポート JSON出力完了(audit_sample.json)]");

// 3案生成
const multiPlans = generateMultiplePlans(students, numClasses, relationships, weights, 3, undefined, 1500);
console.log("\n[3案比較の監査レポート]");
multiPlans.forEach((p) => {
    console.log(`\n--- ${p.label} (Score: ${p.scores.total.toFixed(4)}) ---`);
    console.log("Hard Violations:", p.audit.hardViolations);
    console.log("Soft NG Count:", p.audit.softViolations.count);
    console.log("Deviation (Gender/Care):", p.audit.deviationSummary.gender, "/", p.audit.deviationSummary.care);
    console.log("Soft NG Pairs:", p.audit.softViolations.pairs.map(pair => `${pair.studentAName} - ${pair.studentBName} (${pair.className})`));
});

console.log("\n==========================================");
console.log(" 【seed 100回 安定性検証 (10万回/1500ms)】");
console.log("==========================================");

const stats = {
    scores: [] as number[],
    genderDevs: [] as number[],
    careDevs: [] as number[],
    softNgs: [] as number[],
    prevClassDevs: {} as Record<string, number[]>
};
prevClassList.forEach(pc => stats.prevClassDevs[pc] = []);

for (let seed = 1; seed <= 100; seed++) {
    const res = autoAssign(students, numClasses, relationships, weights, seed, undefined, 1500, 100000);
    stats.scores.push(res.breakdown.total);
    stats.genderDevs.push(res.audit.deviationSummary.gender);
    stats.careDevs.push(res.audit.deviationSummary.care);
    stats.softNgs.push(res.audit.softViolations.count);
    if (res.audit.hardViolations.hardNg > 0 || res.audit.hardViolations.mustTogetherBreak > 0) {
        console.error(`ERROR: ハード制約違反がseed=${seed}で発生！`, res.audit.hardViolations);
    }
    prevClassList.forEach(pc => {
        stats.prevClassDevs[pc].push(res.audit.deviationSummary.previousClass[pc] || 0);
    });
    if (seed % 10 === 0) process.stdout.write(`...${seed}`);
}
console.log("\n\n[検証結果の集計]");

const getPercentile = (arr: number[], p: number) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * p)];
};

console.log("■ 総合スコア (低いほど良い)");
console.log(`  Min: ${Math.min(...stats.scores).toFixed(4)}`);
console.log(`  Median: ${getPercentile(stats.scores, 0.5).toFixed(4)}`);
console.log(`  Max: ${Math.max(...stats.scores).toFixed(4)}`);

console.log("\n■ 男女人数の最大偏差 (max - min)");
console.log(`  Min: ${Math.min(...stats.genderDevs)} (人)`);
console.log(`  Max: ${Math.max(...stats.genderDevs)} (人)`);

console.log("\n■ 配慮人数の最大偏差 (max - min)");
console.log(`  Min: ${Math.min(...stats.careDevs)} (人)`);
console.log(`  Max: ${Math.max(...stats.careDevs)} (人)`);

console.log("\n■ 旧クラスの最大偏差 (max - min)");
prevClassList.forEach(pc => {
    const devs = stats.prevClassDevs[pc];
    console.log(`  旧${pc}: Min ${Math.min(...devs)} / Max ${Math.max(...devs)} (人)`);
});

console.log("\n■ ソフトNG違反件数");
console.log(`  Min: ${Math.min(...stats.softNgs)}`);
console.log(`  Median: ${getPercentile(stats.softNgs, 0.5)}`);
console.log(`  Max: ${Math.max(...stats.softNgs)}`);
