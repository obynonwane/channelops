import { describe, it, expect } from 'vitest';
import { operatorGate, OPERATOR_ONLY } from '../lib/operator-gate';

describe('operatorGate', () => {
  it('disables a button, with the reason, when the api says the caller may not operate', () => {
    expect(operatorGate({ canOperate: false })).toEqual({ disabled: true, title: OPERATOR_ONLY });
  });

  it('leaves the button alone for an operator, and for an api that does not say', () => {
    expect(operatorGate({ canOperate: true })).toEqual({ disabled: false });
    expect(operatorGate({})).toEqual({ disabled: false });
    expect(operatorGate(null)).toEqual({ disabled: false });
  });
});
