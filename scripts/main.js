(() => {
  'use strict';

  const EMOJIS = ['👀', '🧸', '⛸️', '🍫'];
  const QUESTIONS_WITH_RATING = ['q1', 'q2', 'q3'];
  const MAX_COMMENT_LENGTH = 1000;

  const form = document.getElementById('survey-form');
  const statusEl = document.getElementById('form-status');
  const submitBtn = document.getElementById('submit-btn');
  const surveyCard = document.getElementById('survey-card');
  const finalScreen = document.getElementById('final-screen');
  const emojiBg = document.getElementById('emoji-bg');

  function buildEmojiBackground() {
    if (!emojiBg) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSmall = window.innerWidth <= 560;
    const rowCount = isSmall ? 10 : 14;
    const sequenceCount = isSmall ? 10 : 14;

    const layer = document.createElement('div');
    layer.className = 'emoji-layer';

    const sequence = [];
    for (let i = 0; i < sequenceCount; i += 1) {
      for (const emoji of EMOJIS) sequence.push(emoji);
    }

    for (let r = 0; r < rowCount; r += 1) {
      const row = document.createElement('div');
      row.className = 'emoji-row';
      if (reduceMotion) {
        row.style.animation = 'none';
      } else {
        const duration = 32 + (r % 5) * 3;
        const delay = -(r * 2.2);
        row.style.animationDuration = `${duration}s`;
        row.style.animationDelay = `${delay}s`;
      }

      // Two identical tracks for seamless -50% loop
      for (let t = 0; t < 2; t += 1) {
        const track = document.createElement('div');
        track.className = 'emoji-track';
        track.setAttribute('aria-hidden', 'true');
        for (const emoji of sequence) {
          const span = document.createElement('span');
          span.textContent = emoji;
          track.appendChild(span);
        }
        row.appendChild(track);
      }
      layer.appendChild(row);
    }

    emojiBg.innerHTML = '';
    emojiBg.appendChild(layer);
  }

  function setStatus(message, isError = false) {
    statusEl.textContent = message || '';
    statusEl.classList.toggle('is-error', Boolean(isError));
  }

  function getSelectedRating(name) {
    const checked = form.querySelector(`input[name="${name}"]:checked`);
    if (!checked) return null;
    const value = Number(checked.value);
    if (!Number.isInteger(value) || value < 1 || value > 10) return null;
    return value;
  }

  function getComment(id) {
    const el = document.getElementById(id);
    const value = el ? String(el.value || '').replace(/\r\n/g, '\n').trim() : '';
    return value;
  }

  function collectPayload() {
    const payload = {
      q1: { rating: getSelectedRating('q1_rating'), comment: getComment('q1_comment') },
      q2: { rating: getSelectedRating('q2_rating'), comment: getComment('q2_comment') },
      q3: { rating: getSelectedRating('q3_rating'), comment: getComment('q3_comment') },
      q4: { comment: getComment('q4_comment') },
    };
    return payload;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function buildResponseText(payload) {
    const now = new Date();
    const human = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const commentText = (c) => (c ? c : 'Не указан');
    return [
      'RATE MEETING SITE НОВАЯ АНКЕТА',
      '',
      `Дата отправки: ${human}`,
      '',
      'Как тебе прогулочный маршрут?',
      '',
      `Оценка: ${payload.q1.rating === null ? 'Не указана' : `${payload.q1.rating}/10`} Комментарий: ${commentText(payload.q1.comment)}`,
      '',
      'Как атмосфера встречи?',
      '',
      `Оценка: ${payload.q2.rating === null ? 'Не указана' : `${payload.q2.rating}/10`} Комментарий: ${commentText(payload.q2.comment)}`,
      '',
      'Как спутник?',
      '',
      `Оценка: ${payload.q3.rating === null ? 'Не указана' : `${payload.q3.rating}/10`} Комментарий: ${commentText(payload.q3.comment)}`,
      '',
      'Пожелания на следующий раз?',
      '',
      `Комментарий: ${commentText(payload.q4.comment)}`,
      '',
      'КОНЕЦ АНКЕТЫ',
      '',
    ].join('\n');
  }

  function downloadResponseLocally(payload) {
    try {
      const now = new Date();
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const id = Math.random().toString(16).slice(2, 8);
      const filename = `response_${stamp}_${id}.txt`;
      const content = buildResponseText(payload);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Local download failed:', e);
    }
  }

  function validatePayload(payload) {
    for (const q of QUESTIONS_WITH_RATING) {
      if (payload[q].comment.length > MAX_COMMENT_LENGTH) {
        return `Комментарий слишком длинный (максимум ${MAX_COMMENT_LENGTH} символов).`;
      }
    }
    if (payload.q4.comment.length > MAX_COMMENT_LENGTH) {
      return `Комментарий слишком длинный (максимум ${MAX_COMMENT_LENGTH} символов).`;
    }
    return null;
  }

  function setSubmitting(isSubmitting) {
    submitBtn.disabled = isSubmitting;
    submitBtn.classList.toggle('is-loading', isSubmitting);
    submitBtn.querySelector('.submit-btn-text').textContent = isSubmitting ? 'Отправка...' : 'Завершить';
  }

  function showFinalScreen() {
    surveyCard.classList.add('is-leaving');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = reduceMotion ? 0 : 280;

    window.setTimeout(() => {
      surveyCard.classList.add('hidden');
      finalScreen.classList.remove('hidden');
      finalScreen.setAttribute('aria-hidden', 'false');
      // Force reflow then reveal for transition
      void finalScreen.offsetHeight; // eslint-disable-line no-unused-expressions
      finalScreen.classList.add('is-visible');
      finalScreen.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }, delay);
  }

  async function submitForm(event) {
    event.preventDefault();
    setStatus('');

    const payload = collectPayload();
    const validationError = validatePayload(payload);
    if (validationError) {
      setStatus(validationError, true);
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/responses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }

      if (!response.ok || !data || data.ok !== true) {
        // GitHub Pages is static-only: no /api/responses backend.
        if (response.status === 404 || response.status === 405) {
          downloadResponseLocally(payload);
          setStatus('На GitHub Pages нет сервера для сохранения. Ответ сохранён как TXT-файл на ваше устройство.', false);
          setSubmitting(false);
          showFinalScreen();
          return;
        }
        const message = (data && data.error) || 'Не удалось сохранить анкету. Попробуйте ещё раз.';
        setStatus(message, true);
        setSubmitting(false);
        return;
      }

      setStatus('');
      setSubmitting(false);
      showFinalScreen();
    } catch (error) {
      console.error('Submit failed:', error);
      // Static hosting fallback
      downloadResponseLocally(payload);
      setStatus('Сервер недоступен. Ответ сохранён как TXT-файл на ваше устройство.', false);
      setSubmitting(false);
      showFinalScreen();
    }
  }

  function init() {
    buildEmojiBackground();

    // Rebuild on significant resize to keep density reasonable
    let resizeTimer = null;
    let lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const widthChanged = Math.abs(window.innerWidth - lastWidth) > 80;
        if (widthChanged) {
          lastWidth = window.innerWidth;
          buildEmojiBackground();
        }
      }, 200);
    });

    form.addEventListener('submit', submitForm);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
