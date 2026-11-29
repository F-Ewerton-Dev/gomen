export interface RngStep {
    value: number;
    state: number;
}
export declare function nextRandom(state: number): RngStep;
/** Embaralha (Fisher-Yates) de forma determinística; devolve novo array e novo estado. */
export declare function shuffle<T>(items: readonly T[], state: number): {
    items: T[];
    state: number;
};
//# sourceMappingURL=rng.d.ts.map