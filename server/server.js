const express = require('express');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { createResponseRecord, validatePayload } = require('./response-utils');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = path.resolve(__dirname, '..');
const RESPONSES_DIR = path.join(ROOT_DIR, 'responses');
const PUBLIC_DIR = ROOT_DIR;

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

async function saveResponse(data) {
  ensureResponsesDir();
  const { filename, content } = createResponseRecord(data);
  const target = path.join(RESPONSES_DIR, filename);
  const resolved = path.resolve(target);

  if (!resolved.startsWith(path.resolve(RESPONSES_DIR) + path.sep)) {
    throw new Error('Invalid response path');
  }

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
