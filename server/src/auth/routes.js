import { Router } from 'express';
import { UniqueConstraintError } from 'sequelize';
import { z } from 'zod';
import { ApiError, parseBody } from '../errors.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { COOKIE_NAME, SESSION_DURATION_MS, createSession, requireAuth } from './sessions.js';

const email = z.string('Emailul este obligatoriu.').trim().toLowerCase()
  .pipe(z.email('Emailul nu este valid.').max(254, 'Emailul este prea lung.'));

const registerSchema = z.strictObject({
  email,
  name: z.string('Numele este obligatoriu.').trim()
    .min(1, 'Numele este obligatoriu.').max(100, 'Numele poate avea cel mult 100 de caractere.'),
  password: z.string('Parola este obligatorie.')
    .min(8, 'Parola trebuie să aibă cel puțin 8 caractere.')
    .max(128, 'Parola poate avea cel mult 128 de caractere.'),
});

const loginSchema = z.strictObject({
  email,
  password: z.string('Parola este obligatorie.').min(1, 'Parola este obligatorie.').max(128, 'Parola este prea lungă.'),
});

// Singurele câmpuri ale unui utilizator care pleacă spre client.
export const publicUser = ({ id, email, name }) => ({ id, email, name });

export function authRoutes({ models, cookieSecure = false }) {
  const router = Router();
  const auth = requireAuth(models);
  const cookie = { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/' };

  const startSession = async (res, user) => {
    const token = await createSession(models, user.id);
    res.cookie(COOKIE_NAME, token, { ...cookie, maxAge: SESSION_DURATION_MS });
  };

  router.post('/register', async (req, res) => {
    const { password, ...data } = parseBody(registerSchema, req.body);
    let user;
    try {
      user = await models.User.create({ ...data, passwordHash: await hashPassword(password) });
    } catch (error) {
      // Unicitatea o decide baza, deci două cereri simultane nu pot crea același cont.
      if (error instanceof UniqueConstraintError) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'Există deja un cont cu acest email.');
      }
      throw error;
    }
    await startSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  // Comparat când emailul nu există, ca răspunsul să dureze la fel ca la o parolă greșită.
  const dummyHash = hashPassword('cont inexistent');

  router.post('/login', async (req, res) => {
    const { email, password } = parseBody(loginSchema, req.body);
    const user = await models.User.findOne({ where: { email } });
    const matches = await verifyPassword(password, user?.passwordHash ?? await dummyHash);
    if (!user || !matches) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Emailul sau parola nu sunt corecte.');
    }
    await startSession(res, user);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', auth, async (req, res) => {
    await req.session.destroy();
    res.clearCookie(COOKIE_NAME, cookie);
    res.status(204).end();
  });

  router.get('/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

  return router;
}
