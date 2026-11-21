import dotenv from 'dotenv';
import express from 'express';
import handler from '../api/[...path]';

dotenv.config({ path: '.env.local' });

const app = express();
const port = Number(process.env.API_PORT || 3001);

app.use(express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],
  limit: '3mb',
}));
app.use(express.json({ limit: '256kb' }));
app.use((request, response) => {
  void handler(request, response);
});

app.listen(port, '127.0.0.1', () => {
  console.log(`Local portfolio API listening on http://127.0.0.1:${port}`);
});
