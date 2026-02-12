/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
// TPG Prover Wrapper
// Provides a Promise-based API for validity checking using TPG

import { Parser, Prover, Model } from '../../../lib/tpg/index';
import { ValidityResult, CountermodelData } from './types';

/**
 * Session cache for validity results.
 * Avoids re-running expensive proof searches for the same problem.
 * Keyed by TPG input string.
 */
const validityCache = new Map<string, ValidityResult>();

/**
 * Clear the validity cache (e.g., when starting a new session).
 */
export function clearValidityCache(): void {
  validityCache.clear();
}

/**
 * Check if a sequent (in TPG input format) is valid.
 *
 * @param inputString - TPG format: "Premise1, Premise2 |= Conclusion" or "|= Formula"
 * @param timeout - Maximum time in milliseconds before aborting (default: 30000)
 * @returns Promise resolving to ValidityResult
 *
 * @example
 * // Check if modus ponens is valid
 * const result = await checkValidity('P, P → Q |= Q');
 * console.log(result.valid); // true
 *
 * @example
 * // Check if an invalid argument is invalid
 * const result = await checkValidity('P |= Q');
 * console.log(result.valid); // false
 * console.log(result.counterModel); // { domain: [0], predicates: { P: true, Q: false } }
 */
export function checkValidity(
  inputString: string,
  timeout = 10000  // 10 second default timeout
): Promise<ValidityResult> {
  // Check cache first - avoid re-running expensive proof searches
  const cached = validityCache.get(inputString);
  if (cached) {
    console.log('TPG cache hit:', inputString);
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    // Helper to cache result before resolving
    const resolveWithCache = (result: ValidityResult) => {
      validityCache.set(inputString, result);
      resolve(result);
    };

    try {
      console.log('TPG input string:', inputString);

      // Parse the input
      const parser = new Parser();
      let premises: unknown[];
      let conclusion: unknown;

      try {
        [premises, conclusion] = parser.parseInput(inputString);
      } catch (parseError) {
        resolveWithCache({
          valid: false,
          error: `Parse error: ${String(parseError)}`
        });
        return;
      }

      // Build initial formulas: premises + negated conclusion
      // This is the standard tableau method: prove by contradiction
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
      const initFormulas = premises.concat([(conclusion as { negate: () => unknown }).negate()]);

      // Create and configure the prover
      const prover = new Prover(initFormulas, parser, []);

      // Set up timeout - return unknown (null) status instead of false
      const timeoutId = setTimeout(() => {
        prover.stop();
        resolveWithCache({
          valid: null,  // null means unknown
          timeout: true
        });
      }, timeout);

      // Set up completion callback
      prover.onfinished = (treeClosed: 0 | 1) => {
        clearTimeout(timeoutId);

        if (treeClosed === 1) {
          // Tree closed = proof found = sequent is valid
          resolveWithCache({ valid: true });
        } else {
          // Tree open = need to check if DPLL found a valid countermodel
          if (prover.counterModel && prover.counterModel.domain && prover.counterModel.domain.length > 0) {
            // DPLL found a valid finite countermodel
            console.log('Raw counterModel:', prover.counterModel);
            console.log('counterModel.domain:', prover.counterModel.domain);
            console.log('counterModel.interpretation:', prover.counterModel.interpretation);
            const extensions = prover.counterModel.getExtensions();
            console.log('counterModel.getExtensions():', extensions);
            const counterModel = extractCountermodelData(prover.counterModel, parser);
            console.log('Extracted counterModel data:', counterModel);
            resolveWithCache({
              valid: false,
              counterModel
            });
          } else {
            // No valid countermodel found - DPLL couldn't find finite model
            // This typically means the formula requires an infinite countermodel
            console.log('No valid counterModel from DPLL - treating as unknown');
            resolveWithCache({
              valid: null,
              timeout: true  // Reusing timeout flag to indicate "unknown"
            });
          }
        }
      };

      // Optional: status updates (could be used for progress reporting)
      prover.status = (statusStr: string) => {
        // Could emit status events here
        console.log('Prover status:', statusStr);
      };

      // Start the proof search
      prover.start();

    } catch (error) {
      resolveWithCache({
        valid: false,
        error: `Prover error: ${String(error)}`
      });
    }
  });
}

/**
 * Check if a symbol is an internal symbol introduced by the prover/modelfinder
 * that should not be shown in the countermodel display.
 */
function isInternalSymbol(sym: string): boolean {
  // Z-prefixed symbols are our internal contradiction/tautology markers
  if (sym.startsWith('Z')) return true;
  // Single letter 'I' is used internally by TPG's modelfinder
  if (sym === 'I') return true;
  return false;
}

/**
 * Extract structured countermodel data from TPG's Model object.
 */
function extractCountermodelData(model: Model, parser: Parser): CountermodelData {
  const extensions = model.getExtensions();

  const predicates: Record<string, boolean | number[] | number[][]> = {};
  const constants: Record<string, number> = {};
  const functions: Record<string, number[][]> = {};

  // Process predicates
  const predSymbols = parser.getSymbols('predicate');
  for (const pred of predSymbols) {
    if (pred === '=' || pred === parser.R) continue; // Skip identity and accessibility
    // Skip internal symbols introduced by the prover/modelfinder
    if (isInternalSymbol(pred)) continue;
    const ext = extensions[pred];
    if (ext !== undefined) {
      predicates[pred] = ext;
    }
  }

  // Process constants
  const constSymbols = parser.getSymbols('individual constant');
  for (const cons of constSymbols) {
    if (cons === parser.w) continue; // Skip world constant
    if (isInternalSymbol(cons)) continue;
    const val = extensions[cons];
    if (typeof val === 'number') {
      constants[cons] = val;
    }
  }

  // Process function symbols
  const funcSymbols = parser.getSymbols('function symbol');
  for (const func of funcSymbols) {
    if (isInternalSymbol(func)) continue;
    const ext = extensions[func];
    if (Array.isArray(ext)) {
      functions[func] = ext as number[][];
    }
  }

  const result: CountermodelData = {
    domain: model.domain,
    predicates,
    constants
  };

  // Add worlds if modal
  if (parser.isModal && model.worlds && model.worlds.length > 0) {
    result.worlds = model.worlds;
  }

  // Add functions if any
  if (Object.keys(functions).length > 0) {
    result.functions = functions;
  }

  return result;
}

/**
 * Synchronously parse a formula to check for syntax errors.
 * Useful for validation before running the full prover.
 *
 * @param inputString - Formula or sequent in TPG format
 * @returns null if valid, error message string if invalid
 */
export function validateSyntax(inputString: string): string | null {
  try {
    const parser = new Parser();
    parser.parseInput(inputString);
    return null;
  } catch (error) {
    return String(error);
  }
}

/**
 * Check if a formula string represents a tautology (valid with no premises).
 *
 * @param formula - Single formula string
 * @param timeout - Maximum time in milliseconds
 */
export function isTautology(
  formula: string,
  timeout = 30000
): Promise<ValidityResult> {
  return checkValidity(`|= ${formula}`, timeout);
}

/**
 * Check if an argument form is valid.
 *
 * @param premises - Array of premise formula strings
 * @param conclusion - Conclusion formula string
 * @param timeout - Maximum time in milliseconds
 */
export function isValidArgument(
  premises: string[],
  conclusion: string,
  timeout = 30000
): Promise<ValidityResult> {
  const input = premises.length > 0
    ? `${premises.join(', ')} |= ${conclusion}`
    : `|= ${conclusion}`;
  return checkValidity(input, timeout);
}
