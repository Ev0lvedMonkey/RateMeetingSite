const crypto = require('crypto');

const MAX_COMMENT_LENGTH = 1000;
const QUESTIONS = [
  { id: 'q1', label: 'Как тебе прогулочный маршрут?', hasRating: true },
  { id: 'q2', label: 'Как атмосфера встречи?', hasRating: true },
  { id: 'q3', label: 'Как спутник?', hasRating: true },
  { id: 'q4', label: 'Пожелания на следующий раз?', hasRating: false },
];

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

function createResponseRecord(data, date = new Date()) {
  const { fileStamp, human } = formatDateParts(date);
  const id = crypto.randomBytes(3).toString('hex');
  const filename = `response_${fileStamp}_${id}.txt`;
  const content = buildResponseText(data, human);
  return { filename, content, humanDate: human };
}

module.exports = {
  MAX_COMMENT_LENGTH,
  QUESTIONS,
  validatePayload,
  formatDateParts,
  buildResponseText,
  createResponseRecord,
};
