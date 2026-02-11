/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-this-alias, @typescript-eslint/restrict-plus-operands, quotes, @typescript-eslint/no-unused-vars */
// TPG Formula classes - adapted as ES module
// Original: https://www.umsu.de/trees
// Formula objects should be treated as immutable.

import './array.js';
import { log } from './utils.js';

export function Formula() {
    // not actually called, but you may pretend that NegatedFormula etc. are all
    // subclasses of Formula insofar as they inherit Formula.prototype.
}

Formula.prototype.toString = function() {
    if (this.operator && this.operator.match(/[∧↔∨→]/)) {
        return this.string.slice(1,-1);
    }
    return this.string;
}

Formula.prototype.equals = function(fla) {
    return this.string == fla.string;
}

Formula.prototype.negate = function() {
    return new NegatedFormula(this);
}

Formula.unifyTerms = function(terms1, terms2) {
    var unifier = [];
    var terms1 = terms1.copyDeep();
    var terms2 = terms2.copyDeep();
    var t1, t2;
    while (t1 = terms1.shift(), t2 = terms2.shift()) {
        if (t1 == t2) {
            continue;
        }
        if (t1.isArray && t2.isArray) {
            if (t1[0] != t2[0]) return false;
            for (var i=1; i<t1.length; i++) {
                terms1.push(t1[i]);
                terms2.push(t2[i]);
            }
            continue;
        }
        var t1Var = (t1[0] == 'ξ' || t1[0] == 'ζ');
        var t2Var = (t2[0] == 'ξ' || t2[0] == 'ζ');
        if (!t1Var && !t2Var) {
            return false;
        }
        if (!t1Var) {
            var temp = t1; t1 = t2; t2 = temp;
        }
        if (t2.isArray) {
            var terms, termss = [t2];
            while (terms = termss.shift()) {
                for (var i=0; i<terms.length; i++) {
                    if (terms[i].isArray) termss.push(terms[i]);
                    else if (terms[i] == t1) {
                        return false;
                    }
                }
            }
        }
        var terms, termss = [unifier, terms1, terms2];
        while (terms = termss.shift()) {
            for (var i=0; i<terms.length; i++) {
                if (terms[i].isArray) termss.push(terms[i]);
                else if (terms[i] == t1) terms[i] = t2;
            }
        }
        unifier.push(t1);
        unifier.push(t2);
    }
    return unifier;
}

Formula.prototype.nnf = function() {
    var op = this.operator || this.quantifier;
    if (!op) return this;
    switch (op) {
    case '∧' : case '∨' : {
        var sub1 = this.sub1.nnf();
        var sub2 = this.sub2.nnf();
        return new BinaryFormula(op, sub1, sub2);
    }
    case '→' : {
        var sub1 = this.sub1.negate().nnf();
        var sub2 = this.sub2.nnf();
        return new BinaryFormula('∨', sub1, sub2);
    }
    case '↔' : {
        var sub1 = new BinaryFormula('∧', this.sub1, this.sub2).nnf();
        var sub2 = new BinaryFormula('∧', this.sub1.negate(), this.sub2.negate()).nnf();
        return new BinaryFormula('∨', sub1, sub2);
    }
    case '∀' : case '∃' : {
        return new QuantifiedFormula(op, this.variable, this.matrix.nnf(),
                                     this.overWorlds);
    }
    case '□' : case '◇' : {
        return new ModalFormula(op, this.sub.nnf());
    }
    case '¬' : {
        var op2 = this.sub.operator || this.sub.quantifier;
        if (!op2) return this;
        switch (op2) {
        case '∧' : case '∨' : {
            var sub1 = this.sub.sub1.negate().nnf();
            var sub2 = this.sub.sub2.negate().nnf();
            var newOp = op2 == '∧' ? '∨' : '∧';
            return new BinaryFormula(newOp, sub1, sub2);
        }
        case '→' : {
            var sub1 = this.sub.sub1.nnf();
            var sub2 = this.sub.sub2.negate().nnf();
            return new BinaryFormula('∧', sub1, sub2);
        }
        case '↔' : {
            var sub1 = new BinaryFormula('∧', this.sub.sub1, this.sub.sub2.negate()).nnf();
            var sub2 = new BinaryFormula('∧', this.sub.sub1.negate(), this.sub.sub2).nnf();
            return new BinaryFormula('∨', sub1, sub2);
        }
        case '∀' : case '∃' : {
            var sub = this.sub.matrix.negate().nnf();
            return new QuantifiedFormula(op2=='∀' ? '∃' : '∀', this.sub.variable, sub,
                                         this.sub.overWorlds);
        }
        case '□' : case '◇' : {
            var sub = this.sub.sub.negate().nnf();
            return new ModalFormula(op2=='□' ? '◇' : '□', sub);
        }
        case '¬' : {
            return this.sub.sub.nnf();
        }
        }
    }
    }
}

Formula.prototype.removeQuantifiers = function() {
    if (this.matrix) return this.matrix.removeQuantifiers();
    if (this.sub1) {
        var nsub1 = this.sub1.quantifier ?
            this.sub1.matrix.removeQuantifiers() : this.sub1.removeQuantifiers();
        var nsub2 = this.sub2.quantifier ?
            this.sub2.matrix.removeQuantifiers() : this.sub2.removeQuantifiers();
        if (this.sub1 == nsub1 && this.sub2 == nsub2) return this;
        var res = new BinaryFormula(this.operator, nsub1, nsub2);
        return res;
    }
    return this;
}

Formula.prototype.alpha = function(n) {
    var f = this;
    if (f.operator == '∧') {
        return n == 1 ? f.sub1 : f.sub2;
    }
    if (f.sub.operator == '∨') {
        return n == 1 ? f.sub.sub1.negate() : f.sub.sub2.negate();
    }
    if (f.sub.operator == '→') {
        return n == 1 ? f.sub.sub1 : f.sub.sub2.negate();
    }
}

Formula.prototype.beta = function(n) {
    var f = this;
    if (f.operator == '∨') {
        return n == 1 ? f.sub1 : f.sub2;
    }
    if (f.operator == '→') {
        return n == 1 ? f.sub1.negate() : f.sub2;
    }
    if (f.operator == '↔') {
        return n == 1 ? new BinaryFormula('∧', f.sub1, f.sub2) :
            new BinaryFormula('∧', f.sub1.negate(), f.sub2.negate())
    }
    if (f.sub.operator == '∧') {
        return n == 1 ? f.sub.sub1.negate() : f.sub.sub2.negate();
    }
    if (f.sub.operator == '↔') {
        return n == 1 ? new BinaryFormula('∧', f.sub.sub1, f.sub.sub2.negate()) :
            new BinaryFormula('∧', f.sub.sub1.negate(), f.sub.sub2)
    }
}

export function AtomicFormula(predicate, terms) {
    this.type = 'literal';
    this.predicate = predicate;
    this.terms = terms;
    if (this.predicate == '=') {
        this.string = AtomicFormula.terms2string([this.terms[0]])+'='+
            AtomicFormula.terms2string([this.terms[1]]);
    }
    else {
        this.string = predicate + AtomicFormula.terms2string(terms);
    }
}

AtomicFormula.terms2string = function(list, separator) {
    return list.map(function(term) {
        if (term.isArray) {
            var sublist = term.copy();
            var funcsym = sublist.shift();
            return funcsym+'('+AtomicFormula.terms2string(sublist,',')+')';
        }
        else return term;
    }).join(separator || '');
}

AtomicFormula.prototype = Object.create(Formula.prototype);

AtomicFormula.prototype.substitute = function(origTerm, newTerm, shallow, inIdentity) {
    if (typeof(origTerm) == 'string' && this.string.indexOf(origTerm) == -1) {
        if (!inIdentity || this.predicate != '=') {
            return this;
        }
    }
    var newTerms = Formula.substituteInTerms(this.terms, origTerm, newTerm, shallow);
    if (!this.terms.equals(newTerms)) {
        return new AtomicFormula(this.predicate, newTerms);
    }
    else return this;
}

Formula.substituteInTerm = function(term, origTerm, newTerm) {
    if (term == origTerm) return newTerm;
    if (term.isArray) return Formula.substituteInTerms(term, origTerm, newTerm);
    return term;
}

Formula.substituteInTerms = function(terms, origTerm, newTerm, shallow) {
    var newTerms = [];
    for (var i=0; i<terms.length; i++) {
        var term = terms[i];
        if (term.toString() == origTerm.toString()) newTerms.push(newTerm);
        else if (term.isArray && !shallow) {
            newTerms.push(Formula.substituteInTerms(term, origTerm, newTerm));
        }
        else newTerms.push(term);
    }
    return newTerms;
}


export function QuantifiedFormula(quantifier, variable, matrix, overWorlds) {
    this.quantifier = quantifier;
    this.variable = variable;
    this.matrix = matrix;
    this.overWorlds = overWorlds;
    if (overWorlds) {
        this.type = quantifier == '∀' ? 'modalGamma' : 'modalDelta';
    }
    else {
        this.type = quantifier == '∀' ? 'gamma' : 'delta';
    }
    this.string = quantifier + variable + matrix.string;
}

QuantifiedFormula.prototype = Object.create(Formula.prototype);

QuantifiedFormula.prototype.substitute = function(origTerm, newTerm, shallow) {
    if (this.variable == origTerm) return this;
    var nmatrix = this.matrix.substitute(origTerm, newTerm, shallow);
    if (nmatrix == this.matrix) return this;
    return new QuantifiedFormula(this.quantifier, this.variable, nmatrix, this.overWorlds);
}

export function BinaryFormula(operator, sub1, sub2) {
    this.operator = operator;
    this.sub1 = sub1;
    this.sub2 = sub2;
    this.type = operator == '∧' ? 'alpha' : 'beta';
    var space = sub1.string.length+sub2.string.length > 3 ? ' ' : '';
    this.string = '(' + sub1.string + space + operator + space + sub2.string + ')';
}

BinaryFormula.prototype = Object.create(Formula.prototype);

BinaryFormula.prototype.substitute = function(origTerm, newTerm, shallow) {
    var nsub1 = this.sub1.substitute(origTerm, newTerm, shallow);
    var nsub2 = this.sub2.substitute(origTerm, newTerm, shallow);
    if (this.sub1 == nsub1 && this.sub2 == nsub2) return this;
    return new BinaryFormula(this.operator, nsub1, nsub2);
}

export function ModalFormula(operator, sub) {
    this.operator = operator;
    this.sub = sub;
    this.type = operator == '□' ? 'modalGamma' : 'modalDelta';
    this.string = operator + sub.string;
}

ModalFormula.prototype = Object.create(Formula.prototype);

ModalFormula.prototype.substitute = function(origTerm, newTerm, shallow) {
    var nsub = this.sub.substitute(origTerm, newTerm, shallow);
    if (this.sub == nsub) return this;
    return new ModalFormula(this.operator, nsub);
}

export function NegatedFormula(sub) {
    this.operator = '¬';
    this.sub = sub;
    this.type = NegatedFormula.computeType(sub);
    this.string = '¬' + sub.string;
}

NegatedFormula.computeType = function(sub) {
    if (sub.operator == '¬') return 'doublenegation';
    switch (sub.type) {
    case 'literal': { return 'literal'; }
    case 'alpha': { return 'beta'; }
    case 'beta': { return sub.operator == '↔' ? 'beta' : 'alpha'; }
    case 'gamma': { return 'delta'; }
    case 'delta': { return 'gamma'; }
    case 'modalGamma': { return 'modalBeta'; }
    case 'modalDelta': { return 'modalGamma'; }
    }
}

NegatedFormula.prototype = Object.create(Formula.prototype);

NegatedFormula.prototype.substitute = function(origTerm, newTerm, shallow) {
    var nsub = this.sub.substitute(origTerm, newTerm, shallow);
    if (this.sub == nsub) return this;
    return new NegatedFormula(nsub);
}
