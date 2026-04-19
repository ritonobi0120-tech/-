import type { Student, Relationship, ScoreBreakdown, AuditReport, ClassSummaryAudit, ViolationPair } from '../types';

export function generateAuditReport(
    classes: Record<string, string[]>,
    students: Record<string, Student>,
    relationships: Relationship[],
    scoreBreakdown: ScoreBreakdown,
    originalLockedClasses?: Record<string, string>
): AuditReport {
    const classIds = Object.keys(classes).filter(id => id !== 'unassigned');
    const classSummaries: Record<string, ClassSummaryAudit> = {};

    // すべての旧クラスを収集（偏差計算用）
    const allPrevClasses = new Set<string>();
    Object.values(students).forEach(s => {
        if (s.previousClass) allPrevClasses.add(s.previousClass);
    });

    // 各クラスの集計
    const maleCounts: number[] = [];
    const careCounts: number[] = [];
    const prevClassCountsMap: Record<string, number[]> = {};
    allPrevClasses.forEach(pc => { prevClassCountsMap[pc] = []; });

    classIds.forEach(classId => {
        const sIds = classes[classId];
        const classStudents = sIds.map(id => students[id]).filter(Boolean);

        let male = 0;
        let female = 0;
        let care = 0;
        const academic: Record<string, number> = { '◎': 0, '○': 0, '△': 0 };
        const prevClass: Record<string, number> = {};

        classStudents.forEach(s => {
            if (s.gender === 'male') male++;
            if (s.gender === 'female') female++;
            if (s.needsCare) care++;
            if (s.academicMark) {
                academic[s.academicMark] = (academic[s.academicMark] || 0) + 1;
            }
            if (s.previousClass) {
                prevClass[s.previousClass] = (prevClass[s.previousClass] || 0) + 1;
            }
        });

        classSummaries[classId] = {
            classId,
            className: `${classIds.indexOf(classId) + 1}組`, // 簡易名
            size: sIds.length,
            male,
            female,
            care,
            academic,
            previousClass: prevClass
        };

        maleCounts.push(male);
        careCounts.push(care);
        allPrevClasses.forEach(pc => {
            prevClassCountsMap[pc].push(prevClass[pc] || 0);
        });
    });

    // --- 偏差計算 ---
    // 各指標において、全クラス中の「最大人数 - 最小人数」を算出。
    // 値が 0 または 1 に近いほど「全クラス間で均等に散らばっている」ことを意味する。
    const calcMaxDev = (arr: number[]) => (arr.length > 0 ? Math.max(...arr) - Math.min(...arr) : 0);
    const deviationSummary = {
        gender: calcMaxDev(maleCounts),
        care: calcMaxDev(careCounts),
        previousClass: Object.fromEntries(
            Array.from(allPrevClasses).map(pc => [pc, calcMaxDev(prevClassCountsMap[pc])])
        )
    };

    // 違反件数の集計
    let hardNg = 0;
    let mustTogetherBreak = 0;
    let softNgCount = 0;
    const softNgPairs: ViolationPair[] = [];
    let lockedMoved = 0;

    // ロック違反チェック
    if (originalLockedClasses) {
        Object.entries(originalLockedClasses).forEach(([sId, originClassId]) => {
            if (!classes[originClassId]?.includes(sId)) {
                lockedMoved++;
            }
        });
    }

    // 関係性制約チェック
    const studentClassMap: Record<string, string> = {};
    classIds.forEach(cId => {
        classes[cId].forEach(sId => { studentClassMap[sId] = cId; });
    });

    relationships.forEach(rel => {
        const cA = studentClassMap[rel.studentA];
        const cB = studentClassMap[rel.studentB];
        if (!cA || !cB) return; // 未割り当ては無視

        if (rel.type === 'must_together') {
            if (cA !== cB) mustTogetherBreak++;
        } else if (rel.type === 'hard_ng') {
            if (cA === cB) hardNg++;
        } else if (rel.type === 'soft_ng') {
            if (cA === cB) {
                softNgCount++;
                softNgPairs.push({
                    studentAId: rel.studentA,
                    studentAName: students[rel.studentA]?.name || '不明',
                    studentBId: rel.studentB,
                    studentBName: students[rel.studentB]?.name || '不明',
                    classId: cA,
                    className: classSummaries[cA]?.className || cA
                });
            }
        }
    });

    return {
        hardViolations: {
            hardNg,
            mustTogetherBreak,
            lockedMoved
        },
        softViolations: {
            count: softNgCount,
            pairs: softNgPairs
        },
        classSummaries,
        deviationSummary,
        scoreBreakdown
    };
}
