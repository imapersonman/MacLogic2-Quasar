// Types for TPG validity checking integration

export interface ValidityResult {
  valid: boolean | null;  // null means unknown (timeout)
  counterModel?: CountermodelData;
  error?: string;
  timeout?: boolean;
}

export interface CountermodelData {
  domain: number[];
  worlds?: number[];
  predicates: Record<string, boolean | number[] | number[][]>;
  constants: Record<string, number>;
  functions?: Record<string, number[][]>;
}

export type ProverStatus = 'idle' | 'running' | 'finished' | 'timeout' | 'error';
