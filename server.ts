import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createSriApiMiddleware } from './server/sriHttpMiddleware';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(createSriApiMiddleware());

const distDir = path.resolve(__dirname, 'dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const HOST = process.env.HOST || '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`Brasa Real POS server listening on http://${HOST}:${PORT}`);
});
