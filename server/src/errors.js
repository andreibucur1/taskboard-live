// Eroare așteptată, trimisă clientului în formatul comun din docs/architecture.md.
export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export function parseBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Datele trimise nu sunt valide.', { fields });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let error = err;
  if (!(err instanceof ApiError)) {
    // Erorile 4xx din Express, de exemplu JSON invalid sau cerere prea mare.
    if (err.status >= 400 && err.status < 500) {
      error = new ApiError(err.status, 'BAD_REQUEST', 'Cererea nu este validă.');
    } else {
      console.error(err);
      error = new ApiError(500, 'INTERNAL_ERROR', 'A apărut o eroare pe server.');
    }
  }
  const { status, code, message, details } = error;
  res.status(status).json({ error: { code, message, details } });
}
