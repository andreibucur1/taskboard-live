import { z } from 'zod';

export const emailSchema = z.string('Emailul este obligatoriu.').trim().toLowerCase()
  .pipe(z.email('Emailul nu este valid.').max(254, 'Emailul este prea lung.'));
