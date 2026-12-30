import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { QueryTypes, Sequelize, Transaction } from 'sequelize';

const MIGRATIONS_DIR = path.join(import.meta.dirname, '../migrations');

export async function openDatabase(file) {
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  // Sequelize activează PRAGMA foreign_keys pe fiecare conexiune SQLite.
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: file, logging: false });
  await migrate(sequelize);
  return sequelize;
}

// Tranzacțiile de scriere se execută pe rând. SQLite permite oricum o singură scriere la un
// moment dat, iar așa fiecare tranzacție citește starea lăsată de cea dinainte.
export function createWriter(sequelize) {
  let last = Promise.resolve();
  return (work) => {
    const run = () => sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, work);
    const result = last.then(run);
    last = result.catch(() => {});
    return result;
  };
}

// Rulează migrările noi, în ordine. SQLite reține în user_version câte au fost aplicate.
async function migrate(sequelize) {
  const [{ user_version: applied }] = await sequelize.query('PRAGMA user_version', { type: QueryTypes.SELECT });
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

  for (const [index, name] of files.entries()) {
    if (index < applied) continue;
    const statements = readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8')
      .split(';').map((s) => s.trim()).filter(Boolean);
    await sequelize.transaction(async (transaction) => {
      for (const statement of statements) await sequelize.query(statement, { transaction });
      await sequelize.query(`PRAGMA user_version = ${index + 1}`, { transaction });
    });
  }
}
