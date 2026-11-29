const express = require('express');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = path.resolve(__dirname, '..');
const RESPONSES_DIR = path.join(ROOT_DIR, 'responses');
const PUBLIC_DIR = ROOT_DIR;

const MAX_COMMENT_LENGTH = 1000;
const QUESTIONS = [
  { id: 'q1', label: 'Как тебе прогулочный маршрут?', hasRating: true },
  { id: 'q2', label: 'Как атмосфера встречи?', hasRating: true },
  { id: 'q3', label: 'Как спутник?', hasRating: true },
  { id: 'q4', label: 'Пожелания на следующий раз?', hasRating: false },
];

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '32kb', strict: true }));

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ ok: false, error: 'Некорректный формат запроса.' });
  }
  return next(err);
});

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Слишком много попыток отправки. Попробуйте позже.' },
});

function ensureResponsesDir() {
  fs.mkdirSync(RESPONSES_DIR, { recursive: true });
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeComment(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/\r\n/g, '\n').trim();
  if (normalized.length > MAX_COMMENT_LENGTH) return null;
  return normalized;
}

function normalizeRating(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 1 || value > 10) return undefined;
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) return undefined;
    return parsed;
  }
  return undefined;
}

function validatePayload(body) {
  if (!isPlainObject(body)) {
    return { error: 'Ожидался объект с ответами анкеты.' };
  }

  const allowedKeys = new Set(['q1', 'q2', 'q3', 'q4']);
  for (const key of Object.keys(body)) {
    if (!allowedKeys.has(key)) {
      return { error: 'Запрос содержит недопустимые поля.' };
    }
  }

  const result = {};

  for (const question of QUESTIONS) {
    const raw = body[question.id];
    if (!isPlainObject(raw)) {
      return { error: `Некорректные данные для вопроса: ${question.label}` };
    }

    const allowedQuestionKeys = new Set(question.hasRating ? ['rating', 'comment'] : ['comment']);
    for (const key of Object.keys(raw)) {
      if (!allowedQuestionKeys.has(key)) {
        return { error: `Недопустимое поле в вопросе: ${question.label}` };
      }
    }

    const comment = normalizeComment(raw.comment);
    if (comment === null) {
      return { error: `Комментарий слишком длинный или имеет неверный формат: ${question.label}` };
    }

    const entry = { comment };
    if (question.hasRating) {
      const rating = normalizeRating(raw.rating);
      if (rating === undefined) {
        return { error: `Оценка должна быть целым числом от 1 до 10: ${question.label}` };
      }
      entry.rating = rating;
    }

    result[question.id] = entry;
  }

  return { data: result };
}

function formatDateParts(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  return {
    fileStamp: `${year}${month}${day}_${hours}${minutes}${seconds}`,
    human: `${day}.${month}.${year} ${hours}:${minutes}:${seconds}`,
  };
}

function buildResponseText(data, humanDate) {
  const commentText = (comment) => (comment ? comment : 'Не указан');

  return [
    'RATE MEETING SITE НОВАЯ АНКЕТА',
    '',
    `Дата отправки: ${humanDate}`,
    '',
    'Как тебе прогулочный маршрут?',
    '',
    `Оценка: ${data.q1.rating === null ? 'Не указана' : `${data.q1.rating}/10`} Комментарий: ${commentText(data.q1.comment)}`,
    '',
    'Как атмосфера встречи?',
    '',
    `Оценка: ${data.q2.rating === null ? 'Не указана' : `${data.q2.rating}/10`} Комментарий: ${commentText(data.q2.comment)}`,
    '',
    'Как спутник?',
    '',
    `Оценка: ${data.q3.rating === null ? 'Не указана' : `${data.q3.rating}/10`} Комментарий: ${commentText(data.q3.comment)}`,
    '',
    'Пожелания на следующий раз?',
    '',
    `Комментарий: ${commentText(data.q4.comment)}`,
    '',
    'КОНЕЦ АНКЕТЫ',
    '',
  ].join('\n');
}

async function saveResponse(data) {
  ensureResponsesDir();
  const now = new Date();
  const { fileStamp, human } = formatDateParts(now);
  const id = crypto.randomBytes(3).toString('hex');
  const filename = `response_${fileStamp}_${id}.txt`;
  const target = path.join(RESPONSES_DIR, filename);
  const resolved = path.resolve(target);

  if (!resolved.startsWith(path.resolve(RESPONSES_DIR) + path.sep)) {
    throw new Error('Invalid response path');
  }

  const content = buildResponseText(data, human);
  await fsp.writeFile(resolved, content, { encoding: 'utf8', flag: 'wx' });
  return filename;
}

app.post('/api/responses', submitLimiter, async (req, res) => {
  const validation = validatePayload(req.body);
  if (validation.error) {
    return res.status(400).json({ ok: false, error: validation.error });
  }

  try {
    await saveResponse(validation.data);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Failed to save response:', error);
    return res.status(500).json({ ok: false, error: 'Не удалось сохранить анкету. Попробуйте ещё раз.' });
  }
});

app.get('/api/health', (req, res) => {
  res.status(200).json({ ok: true });
});

app.use((req, res, next) => {
  const requestPath = decodeURIComponent(req.path || '');
  if (requestPath === '/responses' || requestPath.startsWith('/responses/')) {
    return res.status(404).json({ ok: false, error: 'Not found' });
  }
  if (requestPath === '/server' || requestPath.startsWith('/server/')) {
    return res.status(404).json({ ok: false, error: 'Not found' });
  }
  return next();
});

app.use(express.static(PUBLIC_DIR, {
  index: 'index.html',
  extensions: ['html'],
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    const normalized = path.resolve(filePath);
    if (normalized.startsWith(path.resolve(RESPONSES_DIR))) {
      res.status(404);
    }
  },
}));

app.use((req, res) => {
  res.status(404).send('Not found');
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, error: 'Внутренняя ошибка сервера.' });
});

function start() {
  ensureResponsesDir();
  app.listen(PORT, HOST, () => {
    const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
    console.log(`RateMeetingSite server is running:`);
    console.log(`- Local: http://${displayHost}:${PORT}`);
    if (HOST === '0.0.0.0') {
      console.log(`- Network: http://<IP-вашего-компьютера>:${PORT}`);
    }
    console.log(`Responses directory: ${RESPONSES_DIR}`);
  });
}

start();
