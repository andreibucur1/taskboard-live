import { ApiError } from '../errors.js';

const notFound = (message = 'Proiectul nu există.') => new ApiError(404, 'NOT_FOUND', message);

/**
 * Singurul loc în care se decide dacă un utilizator are acces la un proiect.
 * Cine nu este membru primește 404, ca să nu afle că proiectul există.
 * În operațiile de scriere se apelează în tranzacție, ca rolul verificat să fie cel actual.
 */
export async function getMembership(models, projectId, userId, transaction) {
  if (!/^\d+$/.test(projectId)) throw notFound();
  const membership = await models.Membership.findOne({
    where: { projectId: Number(projectId), userId },
    include: 'project',
    transaction,
  });
  if (!membership) throw notFound();
  return membership;
}

// Pentru o resursă dintr-un proiect. Răspunsul este același dacă resursa nu există sau e a altui proiect.
export async function getResource(model, models, id, userId, transaction) {
  const missing = notFound(model === models.Task ? 'Sarcina nu există.' : 'Panoul nu există.');
  const resource = /^\d+$/.test(id) ? await model.findByPk(Number(id), { transaction }) : null;
  if (!resource) throw missing;
  const membership = await models.Membership.findOne({
    where: { projectId: resource.projectId, userId }, transaction,
  });
  if (!membership) throw missing;
  return { resource, membership };
}

export async function requireManager(models, projectId, userId, transaction) {
  const membership = await getMembership(models, projectId, userId, transaction);
  assertManager(membership);
  return membership;
}

export function assertManager(membership) {
  if (membership.role !== 'manager') {
    throw new ApiError(403, 'FORBIDDEN', 'Doar un manager al proiectului poate face această operație.');
  }
}
