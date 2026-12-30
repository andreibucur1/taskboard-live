import { Op, col, fn, literal, where } from 'sequelize';
import { z } from 'zod';
import { STATUSES } from '../../../shared/workflow.js';
import { getMembership } from '../projects/access.js';
import { publicTask } from './service.js';

// Parametrii din URL sunt text, deci numerele se convertesc aici.
const id = z.string().regex(/^\d{1,15}$/, 'Valoarea trebuie să fie un număr.').transform(Number);
const date = z.iso.date('Data trebuie să aibă forma AAAA-LL-ZZ.');

export const listSchema = z.strictObject({
  boardId: id.optional(),
  status: z.enum(STATUSES, 'Starea nu există.').optional(),
  assigneeId: z.union([z.literal('none'), id], 'Responsabilul trebuie să fie un număr sau none.').optional(),
  q: z.string().trim().max(100, 'Căutarea poate avea cel mult 100 de caractere.').optional(),
  dueFrom: date.optional(),
  dueTo: date.optional(),
  sort: z.enum(['createdAt', 'updatedAt', 'dueDate', 'title'], 'Ordonarea nu există.').default('createdAt'),
  order: z.enum(['asc', 'desc'], 'Ordinea trebuie să fie asc sau desc.').default('asc'),
  page: id.pipe(z.number().min(1, 'Pagina începe de la 1.')).default(1),
  pageSize: id.pipe(z.number().min(1).max(100, 'O pagină are cel mult 100 de sarcini.')).default(20),
});

export async function listTasks({ models }, projectId, userId, query) {
  const { project } = await getMembership(models, projectId, userId);
  const { boardId, status, assigneeId, q, dueFrom, dueTo, sort, order, page, pageSize } = query;

  const filters = [{ projectId: project.id }];
  if (boardId) filters.push({ boardId });
  if (status) filters.push({ status });
  if (assigneeId !== undefined) filters.push({ assigneeId: assigneeId === 'none' ? null : assigneeId });
  // instr, nu LIKE: % și _ sunt căutate ca text obișnuit.
  if (q) filters.push(where(fn('instr', fn('lower', col('title')), fn('lower', q)), { [Op.gt]: 0 }));
  if (dueFrom) filters.push({ dueDate: { [Op.gte]: dueFrom } });
  if (dueTo) filters.push({ dueDate: { [Op.lte]: dueTo } });

  const direction = order.toUpperCase();
  const { rows, count } = await models.Task.findAndCountAll({
    where: { [Op.and]: filters },
    order: [
      // Sarcinile fără dată-limită rămân la sfârșit, în ambele ordini.
      ...(sort === 'dueDate' ? [[literal('due_date IS NULL'), 'ASC']] : []),
      [sort === 'title' ? fn('lower', col('title')) : sort, direction],
      // La valori egale, id-ul fixează ordinea, ca paginile să nu se suprapună.
      ['id', 'ASC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { tasks: rows.map(publicTask), page, pageSize, total: count };
}
