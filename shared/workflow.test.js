import { describe, expect, it } from 'vitest';
import { STATUSES, TRANSITIONS, checkTransition } from './workflow.js';

const manager = { userId: 1, role: 'manager' };
const assignee = { userId: 2, role: 'member' };
const otherMember = { userId: 3, role: 'member' };
const taskIn = (status) => ({ status, assigneeId: assignee.userId });

// Scris separat de TRANSITIONS, după tabelul din docs/requirements.md,
// ca o greșeală în cod să nu treacă neobservată.
const EXPECTED = {
  'todo/start': 'in_progress',
  'in_progress/block': 'blocked',
  'blocked/unblock': 'in_progress',
  'in_progress/submit': 'in_review',
  'in_review/approve': 'done',
  'in_review/request_changes': 'in_progress',
  'done/reopen': 'todo',
};
const MANAGER_ONLY = ['approve', 'request_changes', 'reopen'];
const NEEDS_REASON = ['block', 'request_changes', 'reopen'];

const actions = Object.keys(TRANSITIONS);
const combinations = STATUSES.flatMap((status) => actions.map((action) => ({ status, action })));

describe('toate combinațiile stare × acțiune', () => {
  it('sunt 35', () => expect(combinations).toHaveLength(35));

  it.each(combinations)('$status + $action', ({ status, action }) => {
    const to = EXPECTED[`${status}/${action}`];
    expect(checkTransition(taskIn(status), action, manager, 'motiv')).toEqual(
      to ? { ok: true, to } : { ok: false, code: 'INVALID_TRANSITION' },
    );
  });
});

describe('actori', () => {
  it.each(actions)('%s', (action) => {
    const task = taskIn(TRANSITIONS[action].from);
    const managerOnly = MANAGER_ONLY.includes(action);
    expect(checkTransition(task, action, assignee, 'motiv').ok).toBe(!managerOnly);
    expect(checkTransition(task, action, otherMember, 'motiv')).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(checkTransition(task, action, { userId: 2, role: null }, 'motiv').ok).toBe(false);
  });
});

describe('condiții', () => {
  it.each(actions)('motivul pentru %s', (action) => {
    const task = taskIn(TRANSITIONS[action].from);
    const required = NEEDS_REASON.includes(action);
    for (const reason of [undefined, '', '   ']) {
      const result = checkTransition(task, action, manager, reason);
      if (required) expect(result).toEqual({ ok: false, code: 'REASON_REQUIRED' });
      else expect(result.ok).toBe(true);
    }
  });

  it('fără responsabil, motivul refuzului este responsabilul lipsă, nu dreptul', () => {
    const task = { status: 'todo', assigneeId: null };
    for (const actor of [manager, otherMember]) {
      expect(checkTransition(task, 'start', actor)).toEqual({ ok: false, code: 'ASSIGNEE_REQUIRED' });
    }
  });

  it.each(['zboara', 'toString', undefined])('acțiune necunoscută: %s', (action) => {
    expect(checkTransition(taskIn('todo'), action, manager)).toEqual({ ok: false, code: 'UNKNOWN_ACTION' });
  });
});
