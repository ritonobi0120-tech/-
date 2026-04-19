import { autoAssign, checkFeasibility } from '../utils/autoAssign';
import { generateMultiplePlans } from '../utils/planGenerator';
import type { Student, Relationship, ConditionWeights } from '../types';

export type WorkerRequest =
    | { jobId: string; type: 'CHECK_FEASIBILITY'; payload: { students: Record<string, Student>; numClasses: number; relationships: Relationship[] } }
    | { jobId: string; type: 'AUTO_ASSIGN'; payload: { students: Record<string, Student>; numClasses: number; relationships: Relationship[]; weights: ConditionWeights; seed?: number; lockedAssignments?: Record<string, string> } }
    | { jobId: string; type: 'GENERATE_PLANS'; payload: { students: Record<string, Student>; numClasses: number; relationships: Relationship[]; weights: ConditionWeights; planCount?: number } };

export type WorkerResponse = {
    jobId: string;
    requestType: string;
    type: 'SUCCESS' | 'ERROR' | 'PROGRESS';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    result?: any;
    error?: string;
    progress?: { current: number; total: number; message: string };
};

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
    const eventData = event.data;
    try {
        const { jobId, type, payload } = eventData;

        switch (type) {
            case 'CHECK_FEASIBILITY': {
                const result = checkFeasibility(payload.students, payload.numClasses, payload.relationships);
                self.postMessage({ jobId, requestType: type, type: 'SUCCESS', result } satisfies WorkerResponse);
                break;
            }
            case 'AUTO_ASSIGN': {
                const result = autoAssign(
                    payload.students,
                    payload.numClasses,
                    payload.relationships,
                    payload.weights,
                    payload.seed,
                    payload.lockedAssignments,
                    1500 // タイムキャップ 1500ms
                );
                self.postMessage({ jobId, requestType: type, type: 'SUCCESS', result } satisfies WorkerResponse);
                break;
            }
            case 'GENERATE_PLANS': {
                const result = generateMultiplePlans(
                    payload.students,
                    payload.numClasses,
                    payload.relationships,
                    payload.weights,
                    payload.planCount,
                    (current, total) => {
                        self.postMessage({
                            jobId,
                            requestType: type,
                            type: 'PROGRESS',
                            progress: { current, total, message: `案を生成中 (${current}/${total})` }
                        } satisfies WorkerResponse);
                    },
                    1500 // タイムキャップ 1500ms
                );
                self.postMessage({ jobId, requestType: type, type: 'SUCCESS', result } satisfies WorkerResponse);
                break;
            }
            default:
                self.postMessage({ jobId: jobId || 'unknown', requestType: 'unknown', type: 'ERROR', error: 'Unknown message type' } satisfies WorkerResponse);
        }
    } catch (error) {
        self.postMessage({ jobId: eventData?.jobId || 'unknown', requestType: eventData?.type || 'unknown', type: 'ERROR', error: error instanceof Error ? error.message : String(error) } satisfies WorkerResponse);
    }
});
