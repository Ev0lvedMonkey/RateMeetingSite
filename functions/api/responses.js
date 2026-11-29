import { createResponseRecord, validatePayload } from '../_lib/response-utils.js';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: 'Некорректный формат запроса.' }, 400);
  }

  const validation = validatePayload(body);
  if (validation.error) {
    return json({ ok: false, error: validation.error }, 400);
  }

  try {
    const { filename, content } = createResponseRecord(validation.data);

    // Cloudflare Pages: persist to R2 bucket binding named RESPONSES_BUCKET
    if (context.env && context.env.RESPONSES_BUCKET) {
      await context.env.RESPONSES_BUCKET.put(`responses/${filename}`, content, {
        httpMetadata: { contentType: 'text/plain; charset=utf-8' },
      });
      return json({ ok: true, storage: 'r2' });
    }

    // Vercel Blob fallback (if deployed on Vercel with token)
    const blobToken =
      context.env?.BLOB_READ_WRITE_TOKEN ||
      Object.entries(context.env || {}).find(([k, v]) => k.endsWith('_READ_WRITE_TOKEN') && v)?.[1];
    if (blobToken) {
      const { put } = await import('@vercel/blob');
      await put(`responses/${filename}`, content, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'text/plain; charset=utf-8',
        token: blobToken,
      });
      return json({ ok: true, storage: 'blob' });
    }

    return json({
      ok: false,
      error: 'Хранилище не настроено. Для Cloudflare Pages добавьте R2 binding RESPONSES_BUCKET, для Vercel - BLOB_READ_WRITE_TOKEN, затем сделайте redeploy.',
    }, 500);
  } catch (error) {
    console.error('Failed to save response:', error);
    return json({ ok: false, error: 'Не удалось сохранить анкету. Попробуйте ещё раз.' }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: { Allow: 'POST, OPTIONS' },
  });
}
