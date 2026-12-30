import { ApiError } from '../errors.js';

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Proiectul nu există.');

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

export async function requireManager(models, projectId, userId, transaction) {
  const membership = await getMembership(models, projectId, userId, transaction);
  if (membership.role !== 'manager') {
    throw new ApiError(403, 'FORBIDDEN', 'Doar un manager al proiectului poate face această operație.');
  }
  return membership;
}
