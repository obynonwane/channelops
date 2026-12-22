import { describe, it, expect } from 'vitest';
import { mayChooseApproval, submitOptions } from '../lib/submit-options';

describe('submitOptions', () => {
  it('sends nothing extra for a plain send', () => {
    expect(submitOptions({ sendAt: '', force: false, forApproval: false })).toEqual({});
  });

  it('carries the choice to submit for approval, and a forced retry keeps it', () => {
    expect(submitOptions({ sendAt: '', force: false, forApproval: true })).toEqual({ forApproval: true });
    expect(submitOptions({ sendAt: '', force: true, forApproval: true })).toEqual({ force: true, forApproval: true });
  });

  it('turns the chosen time into UTC', () => {
    expect(submitOptions({ sendAt: '2026-12-25T10:00', force: false, forApproval: false }).sendAt).toMatch(/Z$/);
  });
});

describe('mayChooseApproval', () => {
  it('is offered to an Operator or Space Admin when the Space does not require approval', () => {
    expect(mayChooseApproval({ myRole: 'space_operator', approvalMode: false })).toBe(true);
    expect(mayChooseApproval({ myRole: 'space_admin', approvalMode: false })).toBe(true);
  });

  it('is not offered when approval is required, or to anyone else', () => {
    expect(mayChooseApproval({ myRole: 'space_operator', approvalMode: true })).toBe(false);
    expect(mayChooseApproval({ myRole: 'space_drafter', approvalMode: false })).toBe(false);
    expect(mayChooseApproval({ myRole: 'space_viewer', approvalMode: false })).toBe(false);
    expect(mayChooseApproval(undefined)).toBe(false);
  });
});
