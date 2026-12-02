const express = require('express');
const cors = require('cors');
const db = require('./db');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

function verifyTelegram(initData) {
  if (!process.env.BOT_TOKEN) return true; 
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  return calculated === hash;
}

app.get('/', (req, res) => {
  res.send('Бэкенд для кейсов работает! 🚀');
});

app.post('/api/auth', async (req, res) => {
  try {
    const { initData } = req.body;
    if (!verifyTelegram(initData)) return res.status(403).json({ error: 'Invalid auth' });

    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user'));

    let result = await db.query('SELECT * FROM users WHERE telegram_id = $1', [user.id]);
    if (result.rows.length === 0) {
      result = await db.query(
        'INSERT INTO users (telegram_id, username) VALUES ($1, $2) RETURNING *',
        [user.id, user.username]
      );
    }

    res.json({ success: true, user: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => {
  console.log(`🚀 Сервер запущен на порту ${PORT}`);
});
