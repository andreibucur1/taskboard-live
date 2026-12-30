// Mașina de stări a sarcinilor (ADR-002). Folosită de server și de interfață.

export const STATUSES = ['todo', 'in_progress', 'blocked', 'in_review', 'done'];

export const STATUS_LABELS = {
  todo: 'De făcut', in_progress: 'În lucru', blocked: 'Blocat', in_review: 'În revizuire', done: 'Finalizat',
};

// INV-4: în aceste stări, sarcina are întotdeauna un responsabil.
export const ACTIVE_STATUSES = ['in_progress', 'blocked', 'in_review'];

export const TRANSITIONS = {
  start: { from: 'todo', to: 'in_progress', actor: 'assigneeOrManager', requiresAssignee: true },
  block: { from: 'in_progress', to: 'blocked', actor: 'assigneeOrManager', requiresReason: true },
  unblock: { from: 'blocked', to: 'in_progress', actor: 'assigneeOrManager' },
  submit: { from: 'in_progress', to: 'in_review', actor: 'assigneeOrManager' },
  approve: { from: 'in_review', to: 'done', actor: 'manager' },
  request_changes: { from: 'in_review', to: 'in_progress', actor: 'manager', requiresReason: true },
  reopen: { from: 'done', to: 'todo', actor: 'manager', requiresReason: true },
};

/**
 * Verifică o tranziție. Ordinea verificărilor este cea din ADR-002.
 * @param task   { status, assigneeId }
 * @param actor  { userId, role } - rolul din proiect: 'manager' sau 'member'
 * @returns { ok: true, to } sau { ok: false, code }
 */
export function checkTransition(task, action, actor, reason) {
  const rule = Object.hasOwn(TRANSITIONS, action) ? TRANSITIONS[action] : null;
  if (!rule) return { ok: false, code: 'UNKNOWN_ACTION' };
  if (rule.requiresReason && !reason?.trim()) return { ok: false, code: 'REASON_REQUIRED' };
  if (task.status !== rule.from) return { ok: false, code: 'INVALID_TRANSITION' };
  if (rule.requiresAssignee && task.assigneeId == null) return { ok: false, code: 'ASSIGNEE_REQUIRED' };

  const isAssignee = task.assigneeId != null && task.assigneeId === actor.userId;
  const allowed = actor.role === 'manager'
    || (actor.role === 'member' && rule.actor === 'assigneeOrManager' && isAssignee);
  if (!allowed) return { ok: false, code: 'FORBIDDEN' };

  return { ok: true, to: rule.to };
}
