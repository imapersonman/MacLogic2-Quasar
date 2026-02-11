import { Sequent } from 'coastline/src/construction/sequent';
import { AbstractSyntaxTree } from 'coastline/src/lambda_pi/ast';
import { unelaborate_sequent } from '../elaborate';
import { unparse } from '../parser';
import { unelaborate_then_unparse_sequent } from '../parse_then_elaborate';
import { pattern_to_display } from '../pattern_to_display';
import { LogicDisplay } from './logic_display';

export class MacLogicIIDisplay implements LogicDisplay<
    string,
    string,
    { assumptions: string[], conclusion: string },
    string
> {
    ast_to_display(ast: AbstractSyntaxTree): string {
        return pattern_to_display(ast)
    }

    sequent_to_display(seq: Sequent): string {
        return unelaborate_then_unparse_sequent(seq)
    }

    current_problem_to_display(seq: Sequent): { assumptions: string[]; conclusion: string; } {
        const unelaborated = unelaborate_sequent(seq)
        return { assumptions: unelaborated[0].map(unparse), conclusion: unparse(unelaborated[1]) }
    }

    tactic_to_display(t: string): string {
        return {
            'impi': '→I',
            'impe': '→E',
            'noti': '~I',
            'note': '~E',
            'andi': '&I',
            'ande': '&E',
            'df': '↔ Def.',
            'oril': '∨I_left',
            'orir': '∨I_right',
            'ore': '∨E',
            'dn': 'DN',
            'foralli': '∀I',
            'foralle': '∀E',
            'existsi': '∃I',
            'existse': '∃E',
            'com_and': 'Com: A & B ⊢ B & A',
            'com_or': 'Com: A ∨ B ⊢ B ∨ A',
            'com_bic': 'Com: A ↔ B ⊢ B ↔ A',
            'lem': 'LEM: ⊢ A ∨ ~A',
            'efq': 'EFQ: ⋏ ⊢ A',
            'imp1': 'Imp: A → B ⊢ ~A ∨ B',
            'imp2': 'Imp: ~A ∨ B ⊢ A → B',
            'neg_imp1': 'Neg-Imp: ~(A → B) ⊢ A & ~B',
            'neg_imp2': 'Neg-Imp: A & ~B ⊢ ~(A → B)',
            'mt': 'MT: A → B, ~B ⊢ ~A',
            'ds': 'DS: A ∨ B, ~A ⊢ B',
            'dn+': 'DN+: A ⊢ ~~A',
            'lemma': 'Lemma',
            'sdn_and1': 'SDN: ~~A & B ⊢ A & B',
            'sdn_and2': 'SDN: A & B ⊢ ~~A & B',
            'sdn_and3': 'SDN: ~~A & ~~B ⊢ A & B',
            'sdn_and4': 'SDN: A & B ⊢ ~~A & ~~B',
            'sdn_and5': 'SDN: A & ~~B ⊢ A & B',
            'sdn_and6': 'SDN: A & B ⊢ A & ~~B',
            'sdn_or1': 'SDN: ~~A ∨ B ⊢ A ∨ B',
            'sdn_or2': 'SDN: A ∨ B ⊢ ~~A ∨ B',
            'sdn_or3': 'SDN: ~~A ∨ ~~B ⊢ A ∨ B',
            'sdn_or4': 'SDN: A ∨ B ⊢ ~~A ∨ ~~B',
            'sdn_or5': 'SDN: A ∨ ~~B ⊢ A ∨ B',
            'sdn_or6': 'SDN: A ∨ B ⊢ A ∨ ~~B',
            'sdn_con1': 'SDN: ~~A → B ⊢ A → B',
            'sdn_con2': 'SDN: A → B ⊢ ~~A → B',
            'sdn_con3': 'SDN: ~~A → ~~B ⊢ A → B',
            'sdn_con4': 'SDN: A → B ⊢ ~~A → ~~B',
            'sdn_con5': 'SDN: A → ~~B ⊢ A → B',
            'sdn_con6': 'SDN: A → B ⊢ A → ~~B',
            'sdn_bic1': 'SDN: ~~A ↔ B ⊢ A ↔ B',
            'sdn_bic2': 'SDN: A ↔ B ⊢ ~~A ↔ B',
            'sdn_bic3': 'SDN: ~~A ↔ ~~B ⊢ A ↔ B',
            'sdn_bic4': 'SDN: A ↔ B ⊢ ~~A ↔ ~~B',
            'sdn_bic5': 'SDN: A ↔ ~~B ⊢ A ↔ B',
            'sdn_bic6': 'SDN: A ↔ B ⊢ A ↔ ~~B',
            'dem1': 'DeM: ~(A & B) ⊢ ~A ∨ ~B',
            'dem2': 'DeM: ~A ∨ ~B ⊢ ~(A & B)',
            'dem3': 'DeM: ~(A ∨ B) ⊢ ~A & ~B',
            'dem4': 'DeM: ~A & ~B ⊢ ~(A ∨ B)',
            'dem5': 'DeM: ~(~A ∨ ~B) ⊢ A & B',
            'dem6': 'DeM: A & B ⊢ ~(~A ∨ ~B)',
            'dem7': 'DeM: ~(~A & ~B) ⊢ A ∨ B',
            'dem8': 'DeM: A ∨ B ⊢ ~(~A & ~B)',
            'pmi1': 'PMI: A ⊢ B → A',
            'pmi2': 'PMI: ~A ⊢ A → B',
            'dist1': 'Dist: A & (B ∨ C) ⊢ (A & B) ∨ (A & C)',
            'dist2': 'Dist: (A & B) ∨ (A & C) ⊢ A & (B ∨ C)',
            'dist3': 'Dist: A ∨ (B & C) ⊢ (A ∨ B) & (A ∨ C)',
            'dist4': 'Dist: (A ∨ B) & (A ∨ C) ⊢ A ∨ (B & C)',
            'qs1': 'QS: (∀x)~φx ⊢ ~(∃x)φx',
            'qs2': 'QS: ~(∃x)φx ⊢ (∀x)~φx',
            'qs3': 'QS: (∃x)~φx ⊢ ~(∀x)φx',
            'qs4': 'QS: ~(∀x)φx ⊢ (∃x)~φx',
            'avu': 'AV: (∀x)φ ⊢ (∀y)φ[y/x]',
            'ave': 'AV: (∃x)φ ⊢ (∃y)φ[y/x]'
        }[t] ?? t
    }
}