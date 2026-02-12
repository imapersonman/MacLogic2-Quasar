# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MacLogic II is an educational proof assistant for learning natural deduction in propositional and first-order logic. Built with Vue 3, Quasar Framework, and TypeScript. Deployed at fitelson.org/ml2.

Key features:
- Interactive proof construction with natural deduction rules
- Automatic validity checking via integrated TPG (Tree Proof Generator) tableau prover
- Countermodel display for invalid arguments
- Context-sensitive rule display (propositional vs first-order)

## Build Commands

```bash
# Install dependencies
npm install

# Development server (localhost:8080)
NODE_OPTIONS=--openssl-legacy-provider npx quasar dev

# Production build (outputs to ml2/)
NODE_OPTIONS=--openssl-legacy-provider npx quasar build

# Linting
npm run lint

# Unit tests (Jest)
npm test

# E2E tests (Cypress)
npm run test:e2e       # interactive
npm run test:e2e:ci    # CI mode
```

**Note**: `NODE_OPTIONS=--openssl-legacy-provider` is required due to OpenSSL 3.0 compatibility issues with older webpack.

## Dependency: Coastline

This project requires [Coastline](https://github.com/imapersonman/coastline) as a local dependency for AST manipulation and unification. Clone it adjacent to this project:

```bash
git clone https://github.com/imapersonman/coastline.git ../coastline
npm install --save ../coastline
```

## Architecture

### Core Components

- **`src/layouts/MainLayout2.vue`** - Main proof page with automatic validity checking, rule selection UI, and proof display
- **`src/components/MacLogicConstructor/`** - Proof construction logic and UI components
  - `interaction_controller.ts` - Manages proof state machine and user interactions
  - `interfaces/maclogic_ii_display.ts` - Rule display logic with descriptive labels
  - `parser.ts`, `maclogic_parser.ts` - Formula parsing (Parsimmon-based)
  - `fol.ts` - First-order logic AST matchers

### TPG Integration (`src/lib/tpg/`)

Integrated tableau prover for validity checking:
- `prover-bundle.js` - Tableau prover + DPLL modelfinder (produces minimal countermodels)
- `parser.js` - TPG formula parser
- `formula.js` - TPG AST classes

### Prover Integration Layer (`src/components/MacLogicConstructor/prover/`)

- `ast-to-tpg.ts` - Converts MacLogic AST to TPG input format
  - Handles constant extraction and generates inequality constraints for standard interpretation (a≠b≠c...)
  - `sequentHasQuantifiers()` determines propositional vs FOL mode
- `tpg-wrapper.ts` - Async Promise-based API with session caching
- `types.ts` - TypeScript interfaces for validity results

### Countermodel Display (`src/components/MacLogicConstructor/dialogs/CountermodelDisplay.vue`)

Renders countermodels in textbook style:
- Propositional: 2-row ⊤/⊥ table
- Monadic predicates: Greek letters (α,β,γ...) as rows, predicates as columns
- Binary relations: Adjacency matrices with +/− cells
- Higher-arity (n>2): Extension notation `Ext(T): { ⟨α, β, α⟩ }`

### State Management

- Vuex store in `src/store/`
- Proof state managed by `InteractionController` class
- Validity results cached per-session in `tpg-wrapper.ts`

## Key Technical Details

- **Validity timeout**: 10 seconds; shows "possibly invalid" (yellow) on timeout
- **Standard interpretation**: Constants always denote distinct objects; automatically enforced via inequality constraints
- **Absurd handling**: ⋏ converts to `(Zfalsum ∧ ¬Zfalsum)` for TPG compatibility
- **DPLL-only models**: Only DPLL-produced countermodels are trusted; branch-based extraction is fallback only

## Deployment

Build outputs to `ml2/` folder. Manual upload to fitelson.org/ml2/ required.
