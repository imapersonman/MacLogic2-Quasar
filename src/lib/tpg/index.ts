// TPG (Tree Proof Generator) - TypeScript Entry Point
// Tableau prover for propositional and first-order logic
// Original: https://www.umsu.de/trees by Wolfgang Schwarz

// Import and re-export modules
import './array.js';
export { log, setDebug } from './utils.js';
export { Parser } from './parser.js';
export {
  Formula,
  AtomicFormula,
  BinaryFormula,
  NegatedFormula,
  QuantifiedFormula,
  ModalFormula
} from './formula.js';
export { Prover, Model, ModelFinder } from './prover-bundle.js';

export interface ValidityResult {
  valid: boolean;
  counterModel?: CountermodelData;
  error?: string;
}

export interface CountermodelData {
  domain: number[];
  worlds?: number[];
  predicates: Record<string, boolean | number[] | number[][]>;
  constants: Record<string, number>;
  functions?: Record<string, number[][]>;
}

// Re-export types for external use
export type { Parser as ParserType } from './parser.js';
