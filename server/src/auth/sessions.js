import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import { ApiError } from '../errors.js';

export const COOKIE_NAME = 'session';
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

// Tokenul ajunge numai în cookie. În bază păstrăm hash-ul lui.
export async function createSession({ Session }, userId) {
  await Session.destroy({ where: { userId, expiresAt: { [Op.lte]: new Date() } } });
  const token = randomBytes(32).toString('base64url');
  await Session.create({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
  });
  return token;
}

export function requireAuth({ Session }) {
  return async (req, res, next) => {
    const token = req.cookies[COOKIE_NAME];
    const session = token
      ? await Session.findOne({
        where: { tokenHash: hashToken(token), expiresAt: { [Op.gt]: new Date() } },
        include: 'user',
      })
      : null;
    if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Trebuie să te autentifici.');
    req.session = session;
    req.user = session.user;
    next();
  };
}
