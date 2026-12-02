const express = require('express');
const cors = require('cors');
const db = require('./db');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// --- СПИСОК КЕЙСОВ И ПРЕДМЕТОВ ---
const CASES = {
  werewolf: {
    name: "ОБОРОТЕНЬ",
    price: 99,
    items: [
      { name: "1000 BR", weight: 1, color: "gold" },
      { name: "500 BR", weight: 5, color: "purple" },
      { name: "100 BR", weight: 20, color: "blue" },
      { name: "Пусто", weight: 74, color: "gray" }
    ]
  },
  dracula: {
    name: "ДРАКУЛА",
    price: 249,
    items: [
      { name: "5000 BR", weight: 1, color: "gold" },
      { name: "1000 BR", weight: 10, color: "purple" },
      { name: "200 BR", weight: 30, color: "blue" },
      { name: "Пусто", weight: 59, color: "gray" }
    ]
  }
};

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

app.get('/', (req, res) => res.send('API работает!'));

// Получить список кейсов
app.get('/api/cases', (req, res) => {
  res.json(CASES);
});

// Авторизация
app.post('/api/auth', async (req, res) => {
  try {
    const { initData } = req.body;
    if (!verifyTelegram(initData)) return res.status(403).json({ error: 'Invalid auth' });
    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user'));

    let result = await db.query('SELECT * FROM users WHERE telegram_id = $1', [user.id]);
    if (result.rows.length === 0) {
      result = await db.query('INSERT INTO users (telegram_id, username, balance) VALUES ($1, $2, 1000.00) RETURNING *', [user.id, user.username]); // Даем 1000 на тест
    }
    res.json({ success: true, user: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Логика прокрутки кейса
app.post('/api/open', async (req, res) => {
  try {
    const { caseId, initData } = req.body;
    if (!verifyTelegram(initData)) return res.status(403).json({ error: 'Invalid auth' });
    
    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user'));
    
    const currentCase = CASES[caseId];
    if (!currentCase) return res.status(400).json({ error: 'Кейс не найден' });

    // Проверяем баланс
    let dbUser = await db.query('SELECT * FROM users WHERE telegram_id = $1', [user.id]);
    let balance = parseFloat(dbUser.rows[0].balance);
    
    if (balance < currentCase.price) return res.status(400).json({ error: 'Недостаточно средств' });

    // Списываем деньги
    balance -= currentCase.price;

    // Крутим рандом
    const totalWeight = currentCase.items.reduce((sum, item) => sum + item.weight, 0);
    let random = Math.random() * totalWeight;
    let droppedItem = currentCase.items[0];
    
    for (const item of currentCase.items) {
      if (random < item.weight) {
        droppedItem = item;
        break;
      }
      random -= item.weight;
    }

    // Обновляем баланс в БД
    await db.query('UPDATE users SET balance = $1 WHERE telegram_id = $2', [balance, user.id]);

    res.json({ success: true, item: droppedItem, newBalance: balance });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log(`🚀 Сервер запущен на порту ${PORT}`));
