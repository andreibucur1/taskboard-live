import { z } from 'zod';

const title = z.string('Titlul este obligatoriu.').trim()
  .min(1, 'Titlul este obligatoriu.').max(200, 'Titlul poate avea cel mult 200 de caractere.');
const description = z.string('Descrierea trebuie să fie text.').max(5000, 'Descrierea poate avea cel mult 5000 de caractere.');
const dueDate = z.iso.date('Data trebuie să aibă forma AAAA-LL-ZZ.').nullable();
const assigneeId = z.int('Responsabilul trebuie să fie un id.').positive().nullable();

export const createTaskSchema = z.strictObject({
  title,
  description: description.default(''),
  dueDate: dueDate.default(null),
  assigneeId: assigneeId.default(null),
});

export const updateTaskSchema = z.strictObject({
  version: z.int('Versiunea sarcinii este obligatorie.').positive(),
  title: title.optional(),
  description: description.optional(),
  dueDate: dueDate.optional(),
  assigneeId: assigneeId.optional(),
});

export const deleteTaskSchema = z.strictObject({
  version: z.string('Versiunea sarcinii este obligatorie.').regex(/^\d{1,15}$/, 'Versiunea trebuie să fie un număr.').transform(Number),
});
