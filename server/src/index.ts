import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { router, errorHandler } from './routes';
import { ensureSeed } from './seed';

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(cors());
app.use(express.json());
app.use('/api', router);
app.use(errorHandler);

// В проде фронтенд собирается в web/dist, и сервер отдаёт его как статику.
const webDist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

ensureSeed()
  .then(() => {
    app.listen(port, () => console.log(`Сервер запущен: http://localhost:${port}`));
  })
  .catch((err) => {
    console.error('Не удалось инициализировать базу:', err);
    process.exit(1);
  });
