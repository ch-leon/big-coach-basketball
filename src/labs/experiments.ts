// Developer settings' experiments. Every one starts off. `smallPrint` says when a switch takes
// effect; absent, it is the next match. There are none at the moment.
export interface Experiment { id: string; label: string; note: string; smallPrint?: string }
export const EXPERIMENTS: readonly Experiment[] = [];
