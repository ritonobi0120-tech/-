/**
 * クラス編成 自動割り当てアルゴリズム V2
 *
 * 改善ポイント:
 * 1. ハード制約（絶対守る）とソフト制約（できるだけ守る）の明確な分離
 * 2. 実現可能性チェック（矛盾をアルゴリズム実行前に検出）
 * 3. スーパーノード: 「一緒にする」グループを全工程で1ユニットとして扱う
 * 4. 学力帯の分布均等: 平均だけでなく ◎/○/△ の人数配分も評価
 * 5. 旧クラス分散ペナルティ: 旧同クラスが新クラスに偏らないよう制御
 * 6. スコア正規化: 全ペナルティを同じスケール（0〜1の率）に統一
 * 7. 焼きなまし法 + ターゲット型スワップ + 複数スワップ種類
 * 8. 部分ロック: locked=true の児童はスワップ対象外
 * 9. シード付き乱数: 再現性のある結果
 * 10. スコア内訳: 各項目の点数を分解して返す（説明可能性）
 */

import type { Student, Relationship, ConditionWeights, ScoreBreakdown, FeasibilityResult, EvalMark, AuditReport } from '../types';
import { markToScore } from '../types';
import { generateAuditReport } from './audit';

// ============================================================
// シード付き乱数生成器（再現性）
// ============================================================
class SeededRandom {
    private state: number;
    constructor(seed: number) {
        this.state = seed;
    }
    /** 0〜1 の乱数 */
    next(): number {
        this.state = (this.state * 1664525 + 1013904223) & 0x7fffffff;
        return this.state / 0x7fffffff;
    }
    /** 0 〜 max-1 の整数 */
    nextInt(max: number): number {
        return Math.floor(this.next() * max);
    }
}

// ============================================================
// スーパーノード: 「一緒にする」グループを1つの配置単位として扱う
// ============================================================
interface SuperNode {
    ids: string[];             // 含まれる児童ID
    maleCount: number;
    femaleCount: number;
    academicSum: number;       // markToScore の合計
    leaderCount: number;
    lifeSum: number;
    careCount: number;
    academicMarks: EvalMark[]; // 帯分布計算用
    previousClasses: string[]; // 旧クラスリスト
    locked: boolean;           // 1人でもlockedならグループ全体locked
}

function buildSuperNodes(
    students: Record<string, Student>,
    relationships: Relationship[],
): SuperNode[] {
    const studentList = Object.values(students);

    // Union-Find で「一緒にする」グループを構築
    const parent = new Map<string, string>();
    for (const s of studentList) parent.set(s.id, s.id);

    function find(x: string): string {
        while (parent.get(x) !== x) {
            parent.set(x, parent.get(parent.get(x)!)!);
            x = parent.get(x)!;
        }
        return x;
    }
    function union(a: string, b: string) {
        const ra = find(a), rb = find(b);
        if (ra !== rb) parent.set(ra, rb);
    }

    for (const rel of relationships) {
        if (rel.type === 'must_together') union(rel.studentA, rel.studentB);
    }

    const groups = new Map<string, string[]>();
    for (const s of studentList) {
        const root = find(s.id);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root)!.push(s.id);
    }

    return Array.from(groups.values()).map(ids => {
        const ss = ids.map(id => students[id]);
        return {
            ids,
            maleCount: ss.filter(s => s.gender === 'male').length,
            femaleCount: ss.filter(s => s.gender === 'female').length,
            academicSum: ss.reduce((sum, s) => sum + markToScore(s.academicMark), 0),
            leaderCount: ss.filter(s => s.leaderMark === '○').length,
            lifeSum: ss.reduce((sum, s) => sum + markToScore(s.lifeMark), 0),
            careCount: ss.filter(s => s.needsCare).length,
            academicMarks: ss.map(s => s.academicMark),
            previousClasses: ss.map(s => s.previousClass).filter(Boolean),
            locked: ss.some(s => s.locked === true),
        };
    });
}

// ============================================================
// 実現可能性チェック
// ============================================================
export function checkFeasibility(
    students: Record<string, Student>,
    numClasses: number,
    relationships: Relationship[],
    lockedAssignments?: Record<string, string>,
): FeasibilityResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // 1) 「一緒にする」グループ内に「絶対NG」が含まれる矛盾
    const nodes = buildSuperNodes(students, relationships);
    const groupMap = new Map<string, string[]>();
    for (const node of nodes) {
        for (const id of node.ids) groupMap.set(id, node.ids);
    }

    for (const rel of relationships) {
        if (rel.type !== 'hard_ng') continue;
        const groupA = groupMap.get(rel.studentA);
        const groupB = groupMap.get(rel.studentB);
        if (groupA && groupB && groupA === groupB) {
            const nameA = students[rel.studentA]?.name || rel.studentA;
            const nameB = students[rel.studentB]?.name || rel.studentB;
            errors.push(`矛盾: ${nameA} と ${nameB} は「一緒にする」かつ「絶対NG」です`);
        }
    }

    // 2) グループ人数がクラス定員超過
    const totalStudents = Object.keys(students).length;
    const maxPerClass = Math.ceil(totalStudents / numClasses) + 1;
    for (const node of nodes) {
        if (node.ids.length > maxPerClass) {
            errors.push(`グループ(${node.ids.length}人)がクラス定員(${maxPerClass}人)を超えています`);
        }
    }

    // 3) 絶対NGペアが多すぎてクラス数では分離不能
    const hardNgPeers = new Map<string, Set<string>>();
    for (const rel of relationships) {
        if (rel.type !== 'hard_ng') continue;
        if (!hardNgPeers.has(rel.studentA)) hardNgPeers.set(rel.studentA, new Set());
        if (!hardNgPeers.has(rel.studentB)) hardNgPeers.set(rel.studentB, new Set());
        hardNgPeers.get(rel.studentA)!.add(rel.studentB);
        hardNgPeers.get(rel.studentB)!.add(rel.studentA);
    }
    for (const [id, peers] of hardNgPeers) {
        if (peers.size >= numClasses) {
            const name = students[id]?.name || id;
            warnings.push(`${name} は ${peers.size}人と絶対NGですが、クラス数は${numClasses}のため全員を分離できない可能性があります`);
        }
    }

    if (lockedAssignments && Object.keys(lockedAssignments).length > 0) {
        const lockedErrors = new Set<string>();
        for (const rel of relationships) {
            const lockedA = lockedAssignments[rel.studentA];
            const lockedB = lockedAssignments[rel.studentB];
            if (!lockedA || !lockedB) continue;

            const nameA = students[rel.studentA]?.name || rel.studentA;
            const nameB = students[rel.studentB]?.name || rel.studentB;

            if (rel.type === 'hard_ng' && lockedA === lockedB) {
                lockedErrors.add(`ロック矛盾: ${nameA} と ${nameB} は絶対NGですが、どちらも ${lockedA} に固定されています`);
            }
            if (rel.type === 'must_together' && lockedA !== lockedB) {
                lockedErrors.add(`ロック矛盾: ${nameA} と ${nameB} は一緒にする必要がありますが、${lockedA} と ${lockedB} に別々に固定されています`);
            }
        }
        errors.push(...lockedErrors);
    }

    return {
        feasible: errors.length === 0,
        errors,
        warnings,
    };
}

// ============================================================
// ハード制約の違反チェック
// ============================================================
function buildHardNgMap(relationships: Relationship[]): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>();
    for (const rel of relationships) {
        if (rel.type !== 'hard_ng') continue;
        if (!map.has(rel.studentA)) map.set(rel.studentA, new Set());
        if (!map.has(rel.studentB)) map.set(rel.studentB, new Set());
        map.get(rel.studentA)!.add(rel.studentB);
        map.get(rel.studentB)!.add(rel.studentA);
    }
    return map;
}

function hasHardNgViolation(
    nodeIds: string[],
    classMembers: string[],
    hardNgMap: Map<string, Set<string>>,
): boolean {
    for (const id of nodeIds) {
        const ng = hardNgMap.get(id);
        if (!ng) continue;
        for (const existing of classMembers) {
            if (nodeIds.includes(existing)) continue; // 同じノード内はスキップ
            if (ng.has(existing)) return true;
        }
    }
    return false;
}

// ============================================================
// クラス集計の高速キャッシュ
// ============================================================
interface ClassStats {
    size: number;
    maleCount: number;
    femaleCount: number;
    academicSum: number;
    leaderCount: number;
    lifeSum: number;
    careCount: number;
    markCounts: { '◎': number; '○': number; '△': number; '': number };
    prevClassCounts: Map<string, number>;
}

function buildClassStats(classNodes: SuperNode[]): ClassStats {
    const stats: ClassStats = {
        size: 0, maleCount: 0, femaleCount: 0, academicSum: 0,
        leaderCount: 0, lifeSum: 0, careCount: 0,
        markCounts: { '◎': 0, '○': 0, '△': 0, '': 0 },
        prevClassCounts: new Map(),
    };
    for (const node of classNodes) {
        stats.size += node.ids.length;
        stats.maleCount += node.maleCount;
        stats.femaleCount += node.femaleCount;
        stats.academicSum += node.academicSum;
        stats.leaderCount += node.leaderCount;
        stats.lifeSum += node.lifeSum;
        stats.careCount += node.careCount;
        for (const m of node.academicMarks) stats.markCounts[m]++;
        for (const pc of node.previousClasses) {
            stats.prevClassCounts.set(pc, (stats.prevClassCounts.get(pc) || 0) + 1);
        }
    }
    return stats;
}

// ============================================================
// 正規化スコア計算: 全項目を 0〜1 の一定スケールに近づける
//
// 1. 各クラスごとに「理想値（全体平均）との偏差（割合や人数の乖離）」を計算
// 2. 最後に全クラス数（numClasses）で割り、「1クラスあたりの平均ペナルティ」とする
// 3. これにより、クラス数や人数規模が変わっても、同列に重み掛け可能になる
// ============================================================
function computeNormalizedScore(
    classStatsList: ClassStats[],
    totalStudents: number,
    totalStats: ClassStats,
    softNgPairs: [string, string][],
    _classAssignments: SuperNode[][],
    weights: ConditionWeights,
    studentClassMap: Map<string, number>,
): ScoreBreakdown {
    const numClasses = classStatsList.length;
    if (totalStudents === 0) {
        return { total: 0, gender: 0, academicAvg: 0, academicDist: 0, leader: 0, life: 0, care: 0, previousClass: 0, softNg: 0, sizeBalance: 0, hardNgViolations: 0, mustTogetherViolations: 0 };
    }

    const idealSize = totalStudents / numClasses;
    const idealMaleRatio = totalStats.maleCount / totalStudents;
    const idealAcademicAvg = totalStats.academicSum / totalStudents;
    const idealLeaderCount = totalStats.leaderCount / numClasses;
    const idealLifeAvg = totalStats.lifeSum / totalStudents;
    const idealCareCount = totalStats.careCount / numClasses;

    // 帯の理想人数
    const idealMarkCounts = {
        '◎': totalStats.markCounts['◎'] / numClasses,
        '○': totalStats.markCounts['○'] / numClasses,
        '△': totalStats.markCounts['△'] / numClasses,
    };

    // 旧クラスの理想人数
    const allPrevClasses: string[] = [];
    totalStats.prevClassCounts.forEach((_count, cls) => {
        allPrevClasses.push(cls);
    });

    let genderPenalty = 0;
    let academicAvgPenalty = 0;
    let academicDistPenalty = 0;
    let leaderPenalty = 0;
    let lifePenalty = 0;
    let carePenalty = 0;
    let prevClassPenalty = 0;
    let sizePenalty = 0;

    for (const stats of classStatsList) {
        if (stats.size === 0) {
            // 空クラスペナルティ: 理想のバランスから最大限乖離しているものとして扱う
            genderPenalty += idealMaleRatio > 0 ? 1 : 0;
            academicAvgPenalty += 1; // maxAcademicDeviation で割った最大値
            // distribution penalty is handled below implicitly for size 0?
            // Wait, for mark counts in 0 size: actual is 0. ideal is > 0.
            // dist penalty += ideal / ideal = 1 per mark = 3.
            // lifeAvg is NaN if size 0, so handle below.
            // it's cleaner to handle size === 0 specifically.
        }

        // 男女比: |実際の男比 - 理想の男比|（0〜1の率）
        const maleRatio = stats.size > 0 ? stats.maleCount / stats.size : 0;
        genderPenalty += stats.size > 0 ? Math.abs(maleRatio - idealMaleRatio) : 1; // 空なら男比の乖離最大とする

        // 学力平均: 偏差を最大可能偏差で正規化
        const academicAvg = stats.size > 0 ? stats.academicSum / stats.size : 0;
        const maxAcademicDeviation = 3; // 0〜3の範囲
        // 空クラス時は乖離率1とする
        academicAvgPenalty += stats.size > 0 ? Math.abs(academicAvg - idealAcademicAvg) / maxAcademicDeviation : 1;

        // 学力帯の分布: 各帯の人数差を理想で正規化
        for (const mark of ['◎', '○', '△'] as const) {
            const actual = stats.markCounts[mark];
            const ideal = idealMarkCounts[mark];
            if (ideal > 0) {
                academicDistPenalty += Math.abs(actual - ideal) / ideal;
            }
        }

        // リーダー: 人数差（率ではなく人数均等が直感的）
        leaderPenalty += Math.abs(stats.leaderCount - idealLeaderCount) / Math.max(idealLeaderCount, 1);

        // 生活面: 平均の偏差
        const lifeAvg = stats.size > 0 ? stats.lifeSum / stats.size : 0;
        lifePenalty += stats.size > 0 ? Math.abs(lifeAvg - idealLifeAvg) / 3 : 1;

        // 配慮: 人数均等
        carePenalty += Math.abs(stats.careCount - idealCareCount) / Math.max(idealCareCount, 1);

        // 旧クラス分散: 各旧クラスの偏り
        for (const cls of allPrevClasses) {
            const actual = stats.prevClassCounts.get(cls) || 0;
            const totalFromCls = totalStats.prevClassCounts.get(cls) || 0;
            const idealFromCls = totalFromCls / numClasses;
            if (idealFromCls > 0) {
                prevClassPenalty += Math.abs(actual - idealFromCls) / idealFromCls;
            }
        }

        // 人数バランス
        sizePenalty += Math.abs(stats.size - idealSize) / idealSize;
    }

    // クラス数で正規化（平均ペナルティ/クラス）
    genderPenalty /= numClasses;
    academicAvgPenalty /= numClasses;
    academicDistPenalty /= numClasses * 3; // 3帯分
    leaderPenalty /= numClasses;
    lifePenalty /= numClasses;
    carePenalty /= numClasses;
    prevClassPenalty /= numClasses * Math.max(allPrevClasses.length, 1);
    sizePenalty /= numClasses;

    // Soft NG 違反率
    let softNgViolations = 0;
    for (const [a, b] of softNgPairs) {
        const ca = studentClassMap.get(a);
        const cb = studentClassMap.get(b);
        if (ca !== undefined && cb !== undefined && ca === cb) softNgViolations++;
    }
    const softNgPenalty = softNgPairs.length > 0 ? softNgViolations / softNgPairs.length : 0;

    // 重みつき合計
    const total =
        genderPenalty * weights.gender +
        (academicAvgPenalty + academicDistPenalty) * weights.academic +
        leaderPenalty * weights.leader +
        lifePenalty * weights.life +
        carePenalty * weights.care +
        prevClassPenalty * weights.previousClass +
        softNgPenalty * 80 +     // Soft NG は特別に高いペナルティ
        sizePenalty * 100;       // 人数バランスは最重要

    return {
        total,
        gender: genderPenalty,
        academicAvg: academicAvgPenalty,
        academicDist: academicDistPenalty,
        leader: leaderPenalty,
        life: lifePenalty,
        care: carePenalty,
        previousClass: prevClassPenalty,
        softNg: softNgPenalty,
        softNgViolations,
        sizeBalance: sizePenalty,
        hardNgViolations: 0,
        mustTogetherViolations: 0,
    };
}

// ============================================================
// メインアルゴリズム
// ============================================================
export interface AssignResult {
    classes: Record<string, string[]>;
    breakdown: ScoreBreakdown;
    feasibility: FeasibilityResult;
    executedIterations: number;
    audit: AuditReport;
}

function createEmptyBreakdown(total: number = 0): ScoreBreakdown {
    return {
        total,
        gender: 0,
        academicAvg: 0,
        academicDist: 0,
        leader: 0,
        life: 0,
        care: 0,
        previousClass: 0,
        softNg: 0,
        softNgViolations: 0,
        sizeBalance: 0,
        hardNgViolations: 0,
        mustTogetherViolations: 0,
    };
}

export function autoAssign(
    students: Record<string, Student>,
    numClasses: number,
    relationships: Relationship[],
    weights: ConditionWeights,
    seed: number = 42,
    lockedAssignments?: Record<string, string>,  // studentId → classId（ロック済み生徒の現在のクラス）
    maxMillis?: number, // 追加：最大実行時間(ms)
    testMaxIterations?: number, // 追加：テスト用の最大反復回数
): AssignResult {
    const classIds = Array.from({ length: numClasses }, (_, i) => `class${i + 1}`);

    // --- 実現可能性チェック ---
    const feasibility = checkFeasibility(students, numClasses, relationships, lockedAssignments);
    if (!feasibility.feasible) {
        const emptyClasses: Record<string, string[]> = {};
        for (const id of classIds) {
            emptyClasses[id] = [];
        }
        const breakdown = createEmptyBreakdown(9_999_999);
        const audit = generateAuditReport(emptyClasses, students, relationships, breakdown, lockedAssignments);
        return {
            classes: emptyClasses,
            breakdown,
            feasibility,
            executedIterations: 0,
            audit: { ...audit, scoreBreakdown: breakdown },
        };
    }

    // --- スーパーノード構築 ---
    // lockedAssignments が渡された場合、該当する生徒にlockedフラグを立てる
    const studentsForBuild: Record<string, Student> = {};
    const shouldRespectLocks = !!lockedAssignments && Object.keys(lockedAssignments).length > 0;
    for (const [sid, student] of Object.entries(students)) {
        studentsForBuild[sid] = {
            ...student,
            locked: shouldRespectLocks ? !!lockedAssignments?.[sid] : false,
        };
    }

    const allNodes = buildSuperNodes(studentsForBuild, relationships);
    const hardNgMap = buildHardNgMap(relationships);
    const softNgPairs: [string, string][] = relationships
        .filter(r => r.type === 'soft_ng')
        .map(r => [r.studentA, r.studentB]);

    const rng = new SeededRandom(seed);

    // --- STEP 1: 旧クラス別・男女別蛇行配置 ---
    // 旧クラスごとに男子/女子に分けて、各旧クラスから均等に各新クラスへ蛇行配布。
    // これにより旧クラス分散と男女比が初期段階から均等に近づく。
    const lockedNodes = allNodes.filter(n => n.locked);
    const freeNodes = allNodes.filter(n => !n.locked);

    // 旧クラスごとにグループ化
    const prevClassGroups = new Map<string, { male: SuperNode[]; female: SuperNode[] }>();
    for (const node of freeNodes) {
        // ノードの旧クラス（複数人ノードは最初の値を使用）
        const prevClass = node.previousClasses[0] || '__none__';
        if (!prevClassGroups.has(prevClass)) {
            prevClassGroups.set(prevClass, { male: [], female: [] });
        }
        const group = prevClassGroups.get(prevClass)!;
        if (node.maleCount >= node.femaleCount) {
            group.male.push(node);
        } else {
            group.female.push(node);
        }
    }

    // 各旧クラス内で学力降順ソート
    for (const group of prevClassGroups.values()) {
        group.male.sort((a, b) => {
            const avgA = a.ids.length > 0 ? a.academicSum / a.ids.length : 0;
            const avgB = b.ids.length > 0 ? b.academicSum / b.ids.length : 0;
            return avgB - avgA;
        });
        group.female.sort((a, b) => {
            const avgA = a.ids.length > 0 ? a.academicSum / a.ids.length : 0;
            const avgB = b.ids.length > 0 ? b.academicSum / b.ids.length : 0;
            return avgB - avgA;
        });
    }

    const classAssignments: SuperNode[][] = classIds.map(() => []);

    // ロック済みノードを現在のクラスに配置
    if (lockedAssignments && Object.keys(lockedAssignments).length > 0) {
        for (const node of lockedNodes) {
            const firstStudentClass = lockedAssignments[node.ids[0]];
            const classIdx = classIds.indexOf(firstStudentClass);
            if (classIdx >= 0) {
                classAssignments[classIdx].push(node);
            } else {
                const smallestIdx = classAssignments
                    .map((arr, i) => ({ size: arr.length, i }))
                    .sort((a, b) => a.size - b.size)[0].i;
                classAssignments[smallestIdx].push(node);
            }
        }
    } else {
        for (let i = 0; i < lockedNodes.length; i++) {
            classAssignments[i % numClasses].push(lockedNodes[i]);
        }
    }

    // 旧クラスごとに男子→女子の順で蛇行配置（開始位置をオフセット）
    const deferredNodes: SuperNode[] = [];
    let groupIdx = 0;
    for (const group of prevClassGroups.values()) {
        const startOffset = groupIdx % numClasses;
        zigzagPlaceNodes(group.male, classAssignments, numClasses, hardNgMap, deferredNodes, startOffset);
        zigzagPlaceNodes(group.female, classAssignments, numClasses, hardNgMap, deferredNodes, startOffset);
        groupIdx++;
    }

    // --- STEP 2: 焼きなまし法による最適化 ---
    const totalStudents = Object.keys(students).length;

    // デフォルトで10万回を目標に回す。テストで回数が指定されていたらそちらを優先する。
    const iterLimit = testMaxIterations ?? 100000;

    const executedIterations = simulatedAnnealing(
        classAssignments, allNodes, hardNgMap, softNgPairs,
        weights, totalStudents, rng, iterLimit, maxMillis
    );

    const remainingDeferredNodes = placeDeferredNodes(deferredNodes, classAssignments, hardNgMap);

    // --- 結果をIDリストに変換 ---
    const result: Record<string, string[]> = {};
    const studentClassMap = new Map<string, number>();

    classIds.forEach((id, i) => {
        result[id] = classAssignments[i].flatMap(n => n.ids);
        for (const sid of result[id]) studentClassMap.set(sid, i);
    });

    // --- スコア内訳を計算 ---
    const totalStats = buildClassStats(allNodes);
    const classStatsList = classAssignments.map(nodes => buildClassStats(nodes));
    const breakdown = computeNormalizedScore(
        classStatsList, totalStudents, totalStats, softNgPairs,
        classAssignments, weights, studentClassMap,
    );

    // --- Audit レポートの生成 ---
    const audit = generateAuditReport(result, students, relationships, breakdown, lockedAssignments);
    const unassignedIds = Object.keys(students).filter((id) => !studentClassMap.has(id));
    const penalty =
        audit.hardViolations.hardNg * 10_000 +
        audit.hardViolations.mustTogetherBreak * 10_000 +
        audit.hardViolations.lockedMoved * 10_000 +
        unassignedIds.length * 1_000;
    const finalBreakdown: ScoreBreakdown = {
        ...breakdown,
        total: breakdown.total + penalty,
        hardNgViolations: audit.hardViolations.hardNg,
        mustTogetherViolations: audit.hardViolations.mustTogetherBreak,
    };

    const finalErrors = [...feasibility.errors];
    if (unassignedIds.length > 0) {
        finalErrors.push(`配置できない児童が${unassignedIds.length}人います`);
    }
    if (audit.hardViolations.hardNg > 0) {
        finalErrors.push(`絶対NG違反が${audit.hardViolations.hardNg}件あります`);
    }
    if (audit.hardViolations.mustTogetherBreak > 0) {
        finalErrors.push(`「一緒にする」違反が${audit.hardViolations.mustTogetherBreak}件あります`);
    }
    if (audit.hardViolations.lockedMoved > 0) {
        finalErrors.push(`ロック違反が${audit.hardViolations.lockedMoved}件あります`);
    }
    if (remainingDeferredNodes.length > 0) {
        finalErrors.push(`最終配置できないグループが${remainingDeferredNodes.length}件あります`);
    }

    const finalFeasibility: FeasibilityResult = {
        feasible: finalErrors.length === 0,
        errors: Array.from(new Set(finalErrors)),
        warnings: Array.from(new Set(feasibility.warnings)),
    };

    return {
        classes: result,
        breakdown: finalBreakdown,
        feasibility: finalFeasibility,
        executedIterations,
        audit: { ...audit, scoreBreakdown: finalBreakdown },
    };
}

// ============================================================
// 蛇行配置（ジグザグ）- ノード単位
// ============================================================
function zigzagPlaceNodes(
    nodes: SuperNode[],
    classAssignments: SuperNode[][],
    numClasses: number,
    hardNgMap: Map<string, Set<string>>,
    deferredNodes: SuperNode[],
    startOffset: number = 0,
) {
    let direction = 1;
    let classIdx = startOffset % numClasses;

    for (const node of nodes) {
        let placed = false;
        let attempts = 0;

        while (attempts < numClasses) {
            const classMembers = classAssignments[classIdx].flatMap(n => n.ids);
            if (!hasHardNgViolation(node.ids, classMembers, hardNgMap)) {
                classAssignments[classIdx].push(node);
                placed = true;
                break;
            }
            classIdx = (classIdx + direction + numClasses) % numClasses;
            attempts++;
        }

        if (!placed) {
            deferredNodes.push(node);
        }

        classIdx += direction;
        if (classIdx >= numClasses) { classIdx = numClasses - 1; direction = -1; }
        else if (classIdx < 0) { classIdx = 0; direction = 1; }
    }
}

function placeDeferredNodes(
    deferredNodes: SuperNode[],
    classAssignments: SuperNode[][],
    hardNgMap: Map<string, Set<string>>,
): SuperNode[] {
    const stillDeferred: SuperNode[] = [];

    for (const node of [...deferredNodes].sort((a, b) => b.ids.length - a.ids.length)) {
        const classCandidates = classAssignments
            .map((nodes, i) => ({
                i,
                size: nodes.reduce((sum, current) => sum + current.ids.length, 0),
            }))
            .sort((a, b) => a.size - b.size);

        let placed = false;
        for (const candidate of classCandidates) {
            const classMembers = classAssignments[candidate.i].flatMap((current) => current.ids);
            if (hasHardNgViolation(node.ids, classMembers, hardNgMap)) continue;
            classAssignments[candidate.i].push(node);
            placed = true;
            break;
        }

        if (!placed) stillDeferred.push(node);
    }

    return stillDeferred;
}

// ============================================================
// 焼きなまし法（Simulated Annealing）
// ============================================================
function simulatedAnnealing(
    classAssignments: SuperNode[][],
    allNodes: SuperNode[],
    hardNgMap: Map<string, Set<string>>,
    softNgPairs: [string, string][],
    weights: ConditionWeights,
    totalStudents: number,
    rng: SeededRandom,
    maxIterations: number,
    maxMillis?: number,
): number {
    const numClasses = classAssignments.length;
    const totalStats = buildClassStats(allNodes);
    const studentClassMap = new Map<string, number>();

    // 初期の student→class マッピング
    for (let c = 0; c < numClasses; c++) {
        for (const node of classAssignments[c]) {
            for (const id of node.ids) studentClassMap.set(id, c);
        }
    }

    const classStatsList = classAssignments.map(nodes => buildClassStats(nodes));
    let currentScore = computeNormalizedScore(
        classStatsList, totalStudents, totalStats, softNgPairs,
        classAssignments, weights, studentClassMap,
    ).total;

    const startTemp = currentScore * 0.3 + 1;
    const endTemp = 0.001;
    const startTime = performance.now();
    let iter = 0;

    for (; iter < maxIterations; iter++) {
        // タイムキャップチェック（100回ごとにチェックして負荷軽減）
        if (maxMillis && iter % 100 === 0) {
            if (performance.now() - startTime >= maxMillis) {
                break;
            }
        }

        const temperature = startTemp * Math.pow(endTemp / startTemp, iter / maxIterations);

        // --- ターゲット型: 最も悪いクラスを優先的に触る ---
        let c1: number, c2: number;
        if (rng.next() < 0.6) {
            // 最悪クラスを選択
            const penalties = classStatsList.map((_, i) => {
                const penalty = computeClassPenalty(classStatsList[i], totalStats, totalStudents, weights, numClasses);
                return { penalty, i };
            });
            penalties.sort((a, b) => b.penalty - a.penalty);
            c1 = penalties[0].i;
            c2 = rng.nextInt(numClasses - 1);
            if (c2 >= c1) c2++;
        } else {
            c1 = rng.nextInt(numClasses);
            c2 = rng.nextInt(numClasses - 1);
            if (c2 >= c1) c2++;
        }

        if (classAssignments[c1].length === 0 || classAssignments[c2].length === 0) continue;

        // --- 操作の選択 ---
        const operationType = rng.next();

        if (operationType < 0.7) {
            // 1対1交換
            const freeInC1 = classAssignments[c1].filter(n => !n.locked);
            const freeInC2 = classAssignments[c2].filter(n => !n.locked);
            if (freeInC1.length === 0 || freeInC2.length === 0) continue;

            const i1 = rng.nextInt(freeInC1.length);
            const i2 = rng.nextInt(freeInC2.length);
            const node1 = freeInC1[i1];
            const node2 = freeInC2[i2];

            // ハード制約チェック
            const c1Members = classAssignments[c1].flatMap(n => n.ids).filter(id => !node1.ids.includes(id));
            const c2Members = classAssignments[c2].flatMap(n => n.ids).filter(id => !node2.ids.includes(id));

            if (hasHardNgViolation(node1.ids, c2Members, hardNgMap)) continue;
            if (hasHardNgViolation(node2.ids, c1Members, hardNgMap)) continue;

            // スワップ実行
            const idx1 = classAssignments[c1].indexOf(node1);
            const idx2 = classAssignments[c2].indexOf(node2);
            classAssignments[c1][idx1] = node2;
            classAssignments[c2][idx2] = node1;

            // マッピング更新
            for (const id of node1.ids) studentClassMap.set(id, c2);
            for (const id of node2.ids) studentClassMap.set(id, c1);

            // 新しいスコア計算
            classStatsList[c1] = buildClassStats(classAssignments[c1]);
            classStatsList[c2] = buildClassStats(classAssignments[c2]);
            const newScore = computeNormalizedScore(
                classStatsList, totalStudents, totalStats, softNgPairs,
                classAssignments, weights, studentClassMap,
            ).total;

            // 受理判定（焼きなまし）
            const delta = newScore - currentScore;
            if (delta < 0 || rng.next() < Math.exp(-delta / temperature)) {
                currentScore = newScore;
            } else {
                // 元に戻す
                classAssignments[c1][idx1] = node1;
                classAssignments[c2][idx2] = node2;
                for (const id of node1.ids) studentClassMap.set(id, c1);
                for (const id of node2.ids) studentClassMap.set(id, c2);
                classStatsList[c1] = buildClassStats(classAssignments[c1]);
                classStatsList[c2] = buildClassStats(classAssignments[c2]);
            }
        } else {
            // 移動（1ノードを別クラスへ。人数差がある場合に有効）
            const freeInC1 = classAssignments[c1].filter(n => !n.locked);
            if (freeInC1.length === 0) continue;

            const nodeToMove = freeInC1[rng.nextInt(freeInC1.length)];
            const c2Members = classAssignments[c2].flatMap(n => n.ids);

            if (hasHardNgViolation(nodeToMove.ids, c2Members, hardNgMap)) continue;

            // 人数バランスチェック: 移動後に大きく偏らないか
            const sizeC1After = classAssignments[c1].reduce((s, n) => s + n.ids.length, 0) - nodeToMove.ids.length;
            const sizeC2After = classAssignments[c2].reduce((s, n) => s + n.ids.length, 0) + nodeToMove.ids.length;
            const avgSize = totalStudents / numClasses;
            if (Math.abs(sizeC1After - avgSize) > avgSize * 0.5) continue;
            if (Math.abs(sizeC2After - avgSize) > avgSize * 0.5) continue;

            // 移動実行
            const removeIdx = classAssignments[c1].indexOf(nodeToMove);
            classAssignments[c1].splice(removeIdx, 1);
            classAssignments[c2].push(nodeToMove);
            for (const id of nodeToMove.ids) studentClassMap.set(id, c2);

            classStatsList[c1] = buildClassStats(classAssignments[c1]);
            classStatsList[c2] = buildClassStats(classAssignments[c2]);
            const newScore = computeNormalizedScore(
                classStatsList, totalStudents, totalStats, softNgPairs,
                classAssignments, weights, studentClassMap,
            ).total;

            const delta = newScore - currentScore;
            if (delta < 0 || rng.next() < Math.exp(-delta / temperature)) {
                currentScore = newScore;
            } else {
                // 元に戻す
                classAssignments[c2].pop();
                classAssignments[c1].splice(removeIdx, 0, nodeToMove);
                for (const id of nodeToMove.ids) studentClassMap.set(id, c1);
                classStatsList[c1] = buildClassStats(classAssignments[c1]);
                classStatsList[c2] = buildClassStats(classAssignments[c2]);
            }
        }
    }

    return iter;
}

/** 単一クラスのペナルティ（ターゲット選択用） */
function computeClassPenalty(
    stats: ClassStats,
    totalStats: ClassStats,
    totalStudents: number,
    weights: ConditionWeights,
    numClasses: number,
): number {
    if (stats.size === 0) return 100;

    const idealMaleRatio = totalStats.maleCount / totalStudents;
    const idealAcademicAvg = totalStats.academicSum / totalStudents;
    const idealLeaderCount = totalStats.leaderCount / numClasses;
    const idealSize = totalStudents / numClasses;

    let penalty = 0;
    penalty += Math.abs(stats.maleCount / stats.size - idealMaleRatio) * weights.gender;
    penalty += Math.abs(stats.academicSum / stats.size - idealAcademicAvg) / 3 * weights.academic;
    penalty += Math.abs(stats.leaderCount - idealLeaderCount) / Math.max(idealLeaderCount, 1) * weights.leader;
    penalty += Math.abs(stats.careCount - totalStats.careCount / numClasses) / Math.max(totalStats.careCount / numClasses, 1) * weights.care;
    penalty += Math.abs(stats.size - idealSize) / idealSize * 100;

    return penalty;
}

// ============================================================
// 後方互換: 旧APIと同じシグネチャのラッパー
// ============================================================
export function autoAssignSimple(
    students: Record<string, Student>,
    numClasses: number,
    relationships: Relationship[],
    weights: ConditionWeights,
    seed?: number,
): Record<string, string[]> {
    const result = autoAssign(students, numClasses, relationships, weights, seed);
    return result.classes;
}
