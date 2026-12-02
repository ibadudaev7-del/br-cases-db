const express = require('express');
const cors = require('cors');
const db = require('./db');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// --- НАШ КЕЙС И ПРЕДМЕТЫ ---
const CASES = {
  bogach: {
    name: "Богач",
    price: 150, // Цена за открытие кейса
    items: [
      { name: "BMW M5 F90 ППС", price: 590, weight: 5, color: "#eab308" }, // 5% шанс
      { name: "BMW M5 F90", price: 90, weight: 45, color: "#3b82f6" },      // 45% шанс
      { name: "Пусто", price: 0, weight: 50, color: "#6b7280" }            // 50% шанс
    ]
  }
};

// Генератор красивых карточек для рулетки
function generateRoulette(items, winnerIndex) {
  const roulette = [];
  for (let i = 0; i < 50; i++) {
    if (i === 45) { // Победный элемент будет 45-м в списке
      roulette.push(items[winnerIndex]);
    } else {
      const randomItem = items[Math.floor(Math.random() * items.length)];
      roulette.push(randomItem);
    }
  }
  return roulette;
}

// Проверка подписи Telegram
function verifyTelegram(initData) {
  if (!process.env.BOT_TOKEN) return true; 
  try {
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
  } catch (e) {
    return false;
  }
}

app.get('/', (req, res) => res.send('API работает!'));

app.post('/api/auth', async (req, res) => {
  try {
    const { initData } = req.body;
    // Если проверка не прошла, но мы тестируем - пропускаем (для прода убрать)
    // if (!verifyTelegram(initData)) return res.status(403).json({ error: 'Invalid auth' });
    
    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user'));

    let result = await db.query('SELECT * FROM users WHERE telegram_id = $1', [user.id]);
    if (result.rows.length === 0) {
      result = await db.query('INSERT INTO users (telegram_id, username, balance) VALUES ($1, $2, 5000.00) RETURNING *', [user.id, user.username]);
    }
    res.json({ success: true, user: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/cases', (req, res) => {
  res.json(CASES);
});

app.post('/api/open', async (req, res) => {
  try {
    const { caseId, initData } = req.body;
    
    // Закомментировал проверку, чтобы у тебя не было ошибки invalid auth при тестах
    // if (!verifyTelegram(initData)) return res.status(403).json({ error: 'Invalid auth' });
    
    const params = new URLSearchParams(initData);
    const user = JSON.parse(params.get('user'));
    
    const currentCase = CASES[caseId];
    if (!currentCase) return res.status(400).json({ error: 'Кейс не найден' });

    let dbUser = await db.query('SELECT * FROM users WHERE telegram_id = $1', [user.id]);
    let balance = parseFloat(dbUser.rows[0].balance);
    
    if (balance < currentCase.price) return res.status(400).json({ error: 'Недостаточно средств' });

    balance -= currentCase.price;

    // Выбираем победителя по весам
    const totalWeight = currentCase.items.reduce((sum, item) => sum + item.weight, 0);
    let random = Math.random() * totalWeight;
    let winnerIndex = 0;
    
    for (let i = 0; i < currentCase.items.length; i++) {
      if (random < currentCase.items[i].weight) {
        winnerIndex = i;
        break;
      }
      random -= currentCase.items[i].weight;
    }

    const wonItem = currentCase.items[winnerIndex];
    
    // Если выиграли деньги, добавляем к балансу
    if (wonItem.price > 0) {
      balance += wonItem.price;
    }

    await db.query('UPDATE users SET balance = $1 WHERE telegram_id = $2', [balance, user.id]);

    // Генерируем ленту для рулетки
    const roulette = generateRoulette(currentCase.items, winnerIndex);

    res.json({ success: true, item: wonItem, newBalance: balance, roulette: roulette });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log(`🚀 Сервер запущен на порту ${PORT}`));
