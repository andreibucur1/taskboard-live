import { createApp } from './app.js';
import { openDatabase } from './db.js';

const port = Number(process.env.PORT ?? 3000);
// Cu `true`, cookie-ul de sesiune circulă numai prin HTTPS.
const cookieSecure = process.env.COOKIE_SECURE === 'true';
const sequelize = await openDatabase(process.env.DATABASE_PATH ?? 'data/taskboard.sqlite');

const server = createApp({ sequelize, cookieSecure }).listen(port, (error) => {
  if (error) throw error;
  console.log(`Serverul rulează pe http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await sequelize.close();
    process.exit(0);
  }));
}
