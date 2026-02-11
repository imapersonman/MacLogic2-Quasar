<template>
  <div class="countermodel">
    <!-- Main info table (Domain, non-monadic predicates, functions) -->
    <q-markup-table dense flat bordered class="q-mt-sm" v-if="hasNonMonadicContent">
      <tbody>
        <!-- Worlds (for modal logic) -->
        <tr v-if="data.worlds && data.worlds.length > 0">
          <td class="text-right text-weight-medium">Worlds:</td>
          <td>{{ formatSet(data.worlds.map(w => `w${w}`)) }}</td>
        </tr>

        <!-- Domain is now implied by the monadic predicate table rows -->


        <!-- Function symbols -->
        <tr v-for="(ext, name) in (data.functions || {})" :key="'func-' + name">
          <td class="text-right formula">{{ name }}:</td>
          <td>{{ formatFunctionExtension(ext) }}</td>
        </tr>

      </tbody>
    </q-markup-table>

    <!-- Propositional (0-ary) predicates table -->
    <table v-if="propositionalPredicateNames.length > 0" class="propositional-table q-mt-sm">
      <thead>
        <tr>
          <th v-for="pred in propositionalPredicateNames" :key="'phead-' + pred" class="pred-name">{{ pred }}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td v-for="pred in propositionalPredicateNames" :key="'pval-' + pred" class="cell">
            {{ propositionalPredicates[pred] ? '⊤' : '⊥' }}
          </td>
        </tr>
      </tbody>
    </table>

    <!-- Monadic predicates table -->
    <table v-if="monadicPredicateNames.length > 0" class="monadic-table q-mt-sm">
      <thead>
        <tr>
          <th></th>
          <th v-for="pred in monadicPredicateNames" :key="'mhead-' + pred" class="pred-name">{{ pred }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="elem in sortedDomain" :key="'mrow-' + elem">
          <td class="row-header">{{ toGreek(elem) }}</td>
          <td v-for="pred in monadicPredicateNames" :key="'mcell-' + pred + '-' + elem" class="cell">
            {{ isInExtension(pred, elem) ? '+' : '−' }}
          </td>
        </tr>
      </tbody>
    </table>

    <!-- Binary relation tables (adjacency matrices) -->
    <div v-for="(ext, name) in binaryPredicates" :key="'rel-' + name" class="relation-section q-mt-sm">
      <table class="relation-table">
        <thead>
          <tr>
            <th class="pred-name">{{ name }}</th>
            <th v-for="col in sortedDomain" :key="'rhead-' + name + '-' + col" class="col-header">{{ toGreek(col) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in sortedDomain" :key="'rrow-' + name + '-' + row">
            <td class="row-header">{{ toGreek(row) }}</td>
            <td v-for="col in sortedDomain" :key="'rcell-' + name + '-' + row + '-' + col" class="cell">
              {{ isInBinaryExtension(name, row, col) ? '+' : '−' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- N-ary predicates (arity > 2) displayed as set of tuples -->
    <div v-if="Object.keys(higherArityPredicates).length > 0" class="nary-section q-mt-sm">
      <!-- Show domain when displaying n-ary predicates (since there's no table showing it) -->
      <div class="domain-line q-mb-xs" v-if="!hasMonadicOrBinaryPredicates">
        <span class="text-weight-medium">Domain: </span><span class="extension">{{ formatDomain }}</span>
      </div>
      <div v-for="(ext, name) in higherArityPredicates" :key="'nary-' + name" class="nary-predicate">Ext({{ name }}): <span class="extension">{{ formatNaryExtension(ext) }}</span></div>
    </div>

    <!-- Fallback: show raw data if no formatted display is available -->
    <div v-if="!hasAnyDisplayableContent && hasRawData" class="raw-countermodel q-mt-sm">
      <div class="text-caption text-grey q-mb-xs">Domain: {{ formatDomain }}</div>
      <div v-for="(ext, name) in data.predicates" :key="'raw-' + name" class="raw-predicate">
        <span class="formula">{{ name }}:</span>
        <span class="extension">{{ formatRawExtension(ext) }}</span>
      </div>
      <div v-for="(val, name) in data.constants" :key="'rawc-' + name" class="raw-constant">
        <span class="formula">{{ name }}</span> = {{ toGreek(val) }}
      </div>
    </div>

    <div class="text-caption text-grey q-mt-sm">
      A countermodel shows a situation where the premises are true but the conclusion is false.
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { CountermodelData } from '../prover/types';

const props = defineProps<{
  data: CountermodelData;
}>();

// Check if this is a purely propositional problem (no domain needed)
const isPropositional = computed(() => {
  // If there are constants or functions, it's FOL
  if (Object.keys(props.data.constants).length > 0) return false;
  if (props.data.functions && Object.keys(props.data.functions).length > 0) return false;

  // If any predicate has a non-boolean extension, it's FOL
  for (const ext of Object.values(props.data.predicates)) {
    if (typeof ext !== 'boolean') return false;
  }

  return true;
});

// Greek lowercase letters for domain elements
const greekLetters = ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω'];

// Build a mapping from internal domain numbers to Greek letters.
// Constants determine the mapping: a's value → α, b's value → β, etc.
// This enforces the standard interpretation where a=α, b=β, c=γ, etc.
const domainMapping = computed(() => {
  const mapping: Record<number, string> = {};
  const usedGreekIndices = new Set<number>();

  // First pass: map based on constants (a→α, b→β, etc.)
  // Process in alphabetical order so 'a' takes precedence
  const sortedConstants = Object.entries(props.data.constants)
    .filter(([name]) => name.length === 1 && name >= 'a' && name <= 'z')
    .sort(([a], [b]) => a.localeCompare(b));

  for (const [name, value] of sortedConstants) {
    const greekIndex = name.charCodeAt(0) - 97; // a=0, b=1, etc.
    usedGreekIndices.add(greekIndex);
    // Map the constant's value to its Greek letter
    // If value already mapped (e.g., a=b), keep the first mapping
    if (!(value in mapping)) {
      mapping[value] = greekLetters[greekIndex];
    }
  }

  // Second pass: any domain elements not covered by constants get next available Greek letters
  let nextGreek = 0;
  for (const n of [...props.data.domain].sort((a, b) => a - b)) {
    if (!(n in mapping)) {
      // Find next unused Greek letter
      while (usedGreekIndices.has(nextGreek)) {
        nextGreek++;
      }
      mapping[n] = greekLetters[nextGreek] || `α${nextGreek}`;
      usedGreekIndices.add(nextGreek);
      nextGreek++;
    }
  }

  return mapping;
});

function toGreek(n: number): string {
  return domainMapping.value[n] || greekLetters[n] || `α${n}`;
}

// Find constant equalities (e.g., a = b when they have the same value)
// This is shown instead of "b: α" which is confusing
const constantEqualities = computed(() => {
  const equalities: string[] = [];
  const valueToConstants: Record<number, string[]> = {};

  // Group constants by their values
  for (const [name, value] of Object.entries(props.data.constants)) {
    if (name.length === 1 && name >= 'a' && name <= 'z') {
      if (!valueToConstants[value]) {
        valueToConstants[value] = [];
      }
      valueToConstants[value].push(name);
    }
  }

  // For each group with multiple constants, create equality statements
  for (const constants of Object.values(valueToConstants)) {
    if (constants.length > 1) {
      constants.sort(); // Sort alphabetically
      // Show as "a = b" or "a = b = c" etc.
      equalities.push(constants.join(' = '));
    }
  }

  return equalities;
});

// Legacy: keep nonStandardConstants empty since we now show equalities instead
const nonStandardConstants = computed(() => {
  return {};
});

// Sort domain elements by their Greek letter assignment
const sortedDomain = computed(() => {
  return [...props.data.domain].sort((a, b) => {
    const aGreek = toGreek(a);
    const bGreek = toGreek(b);
    return greekLetters.indexOf(aGreek) - greekLetters.indexOf(bGreek);
  });
});

// Separate predicates by arity
const monadicPredicates = computed(() => {
  const result: Record<string, number[]> = {};
  for (const [name, ext] of Object.entries(props.data.predicates)) {
    // Monadic: array of numbers (not nested arrays, not boolean)
    if (Array.isArray(ext) && ext.length >= 0 && (ext.length === 0 || typeof ext[0] === 'number')) {
      result[name] = ext as number[];
    }
  }
  return result;
});

const monadicPredicateNames = computed(() => {
  return Object.keys(monadicPredicates.value).sort();
});

const propositionalPredicates = computed(() => {
  const result: Record<string, boolean> = {};
  for (const [name, ext] of Object.entries(props.data.predicates)) {
    if (typeof ext === 'boolean') {
      result[name] = ext;
    }
  }
  return result;
});

const propositionalPredicateNames = computed(() => {
  return Object.keys(propositionalPredicates.value).sort();
});

const naryPredicates = computed(() => {
  const result: Record<string, number[][]> = {};
  for (const [name, ext] of Object.entries(props.data.predicates)) {
    // N-ary (n > 1): array of arrays
    if (Array.isArray(ext) && ext.length > 0 && Array.isArray(ext[0])) {
      result[name] = ext as number[][];
    }
  }
  return result;
});

// Binary predicates (arity 2) - displayed as adjacency matrices
const binaryPredicates = computed(() => {
  const result: Record<string, number[][]> = {};
  for (const [name, ext] of Object.entries(props.data.predicates)) {
    // Binary: array of 2-tuples, or empty array (which we treat as binary if no other info)
    if (Array.isArray(ext)) {
      if (ext.length === 0) {
        // Empty extension - check if it's meant to be binary by convention
        // For now, skip empty extensions (they won't appear in any table)
        continue;
      }
      if (Array.isArray(ext[0]) && ext[0].length === 2) {
        result[name] = ext as number[][];
      }
    }
  }
  return result;
});

// Higher-arity predicates (arity > 2) - displayed as set of tuples
const higherArityPredicates = computed(() => {
  const result: Record<string, number[][]> = {};
  for (const [name, ext] of Object.entries(props.data.predicates)) {
    if (Array.isArray(ext) && ext.length > 0 && Array.isArray(ext[0]) && ext[0].length > 2) {
      result[name] = ext as number[][];
    }
  }
  return result;
});

// Check if we have monadic or binary predicates (which show domain in their tables)
const hasMonadicOrBinaryPredicates = computed(() => {
  return monadicPredicateNames.value.length > 0 || Object.keys(binaryPredicates.value).length > 0;
});

function formatNaryExtension(ext: number[][]): string {
  if (!ext || ext.length === 0) {
    return '{ }';
  }
  const tuples = ext.map(tuple => `⟨${tuple.map(n => toGreek(n)).join(', ')}⟩`);
  return `{ ${tuples.join(', ')} }`;
}

// Check if we have any displayable content in the formatted tables
const hasAnyDisplayableContent = computed(() => {
  return hasNonMonadicContent.value ||
         propositionalPredicateNames.value.length > 0 ||
         monadicPredicateNames.value.length > 0 ||
         Object.keys(binaryPredicates.value).length > 0 ||
         Object.keys(higherArityPredicates.value).length > 0;
});

// Check if there's any raw data at all
const hasRawData = computed(() => {
  return props.data.domain.length > 0 ||
         Object.keys(props.data.predicates).length > 0 ||
         Object.keys(props.data.constants).length > 0;
});

const formatDomain = computed(() => {
  if (props.data.domain.length === 0) return '{ }';
  return `{ ${props.data.domain.map(n => toGreek(n)).join(', ')} }`;
});

function formatRawExtension(ext: boolean | number[] | number[][]): string {
  if (typeof ext === 'boolean') return ext ? '⊤' : '⊥';
  if (!Array.isArray(ext) || ext.length === 0) return '{ }';
  if (typeof ext[0] === 'number') {
    return `{ ${(ext as number[]).map(n => toGreek(n)).join(', ')} }`;
  }
  const tuples = (ext as number[][]).map(tuple => `⟨${tuple.map(n => toGreek(n)).join(', ')}⟩`);
  return `{ ${tuples.join(', ')} }`;
}

function isInBinaryExtension(predName: string, row: number, col: number): boolean {
  const ext = binaryPredicates.value[predName];
  if (!ext) return false;
  return ext.some(tuple => tuple[0] === row && tuple[1] === col);
}

const hasNonMonadicContent = computed(() => {
  return Object.keys(props.data.functions || {}).length > 0 ||
         (props.data.worlds && props.data.worlds.length > 0);
});

function isInExtension(predName: string, elem: number): boolean {
  const ext = monadicPredicates.value[predName];
  return ext ? ext.includes(elem) : false;
}

function formatSet(items: (string | number)[]): string {
  if (items.length === 0) return '{ }';
  return `{ ${items.join(', ')} }`;
}

function formatExtension(ext: boolean | number[] | number[][]): string {
  // Boolean (0-ary predicate / proposition letter)
  if (typeof ext === 'boolean') {
    return ext ? '⊤' : '⊥';
  }

  // Empty extension
  if (!Array.isArray(ext) || ext.length === 0) {
    return '{ }';
  }

  // Check if it's a flat array (1-ary predicate) or nested (n-ary)
  if (!Array.isArray(ext[0])) {
    // 1-ary predicate: extension is a set of individuals
    return formatSet((ext as number[]).map(n => toGreek(n)));
  }

  // n-ary predicate: extension is a set of tuples
  const tuples = (ext as number[][]).map(tuple => `(${tuple.map(n => toGreek(n)).join(', ')})`);
  return `{ ${tuples.join(', ')} }`;
}

function formatFunctionExtension(ext: number[][]): string {
  if (!ext || ext.length === 0) {
    return '{ }';
  }

  // Function extension: tuples where last element is the value
  const mappings = ext.map(tuple => {
    const args = tuple.slice(0, -1);
    const val = tuple[tuple.length - 1];
    if (args.length === 1) {
      return `${toGreek(args[0])} ↦ ${toGreek(val)}`;
    }
    return `(${args.map(n => toGreek(n)).join(', ')}) ↦ ${toGreek(val)}`;
  });
  return `{ ${mappings.join(', ')} }`;
}
</script>

<style scoped>
.countermodel {
  font-size: 0.95em;
}

.formula {
  font-family: 'Times New Roman', serif;
  font-style: italic;
}

.pred-name {
  font-family: 'Times New Roman', serif;
  font-style: normal;
}

td {
  padding: 4px 8px !important;
}

/* Propositional predicates table */
.propositional-table {
  border-collapse: collapse;
  margin-top: 8px;
}

.propositional-table th,
.propositional-table td {
  border: 1px solid #ccc;
  padding: 4px 12px;
  text-align: center;
}

.propositional-table th {
  font-family: 'Times New Roman', serif;
  font-style: normal;
  font-weight: normal;
  background-color: #f5f5f5;
}

.propositional-table .cell {
  font-family: 'Times New Roman', serif;
  min-width: 30px;
}

/* Monadic predicates table */
.monadic-table {
  border-collapse: collapse;
  margin-top: 8px;
}

.monadic-table th,
.monadic-table td {
  border: 1px solid #ccc;
  padding: 4px 12px;
  text-align: center;
}

.monadic-table th {
  font-family: 'Times New Roman', serif;
  font-style: normal;
  font-weight: normal;
  background-color: #f5f5f5;
}

.monadic-table .row-header {
  font-family: 'Times New Roman', serif;
  font-weight: normal;
  background-color: #f5f5f5;
  border-right: 2px solid #999;
}

.monadic-table .cell {
  font-family: monospace;
  min-width: 30px;
}

/* Relation (binary/n-ary) tables */
.relation-section {
  margin-top: 12px;
}

.relation-table {
  border-collapse: collapse;
}

.relation-table th,
.relation-table td {
  border: 1px solid #ccc;
  padding: 4px 12px;
  text-align: center;
}

.relation-table th {
  font-family: 'Times New Roman', serif;
  font-weight: normal;
  background-color: #f5f5f5;
}

.relation-table .col-header {
  font-style: normal;
}

.relation-table .row-header {
  font-family: 'Times New Roman', serif;
  font-weight: normal;
  background-color: #f5f5f5;
  border-right: 2px solid #999;
}

.relation-table .cell {
  font-family: monospace;
  min-width: 30px;
}

/* N-ary predicates (arity > 2) */
.nary-section {
  margin-top: 8px;
}

.nary-predicate {
  padding: 4px 0;
}

.nary-predicate .formula {
  font-family: 'Times New Roman', serif;
  font-style: italic;
  margin-right: 8px;
}

.nary-predicate .extension {
  font-family: 'Times New Roman', serif;
}

.domain-line {
  font-family: 'Times New Roman', serif;
}

.domain-line .extension {
  margin-left: 8px;
}

/* Raw fallback display */
.raw-countermodel {
  padding: 8px;
  background-color: #f9f9f9;
  border: 1px solid #ddd;
  border-radius: 4px;
}

.raw-predicate,
.raw-constant {
  padding: 2px 0;
  font-family: 'Times New Roman', serif;
}

.raw-predicate .formula,
.raw-constant .formula {
  font-style: italic;
  margin-right: 8px;
}
</style>
