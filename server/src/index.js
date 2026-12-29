import { createApp } from './app.js';
import { openDatabase } from './db.js';

const port = Number(process.env.PORT ?? 3000);
const sequelize = await openDatabase(process.env.DATABASE_PATH ?? 'data/taskboard.sqlite');

const server = createApp({ sequelize }).listen(port, (error) => {
  if (error) throw error;
  console.log(`Serverul rulează pe http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await sequelize.close();
    process.exit(0);
  }));
}
