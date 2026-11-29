const { createResponseRecord, validatePayload } = require('../server/response-utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const validation = validatePayload(req.body);
  if (validation.error) {
    return res.status(400).json({ ok: false, error: validation.error });
  }

  try {
    const { filename, content } = createResponseRecord(validation.data);

    // On Vercel, filesystem is ephemeral/read-only. Persist to Blob.
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { put } = await import('@vercel/blob');
      await put(`responses/${filename}`, content, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'text/plain; charset=utf-8',
      });
      return res.status(200).json({ ok: true, storage: 'blob' });
    }

    // If deployed on Vercel without Blob configured, fail explicitly.
    if (process.env.VERCEL) {
      return res.status(500).json({
        ok: false,
        error: 'Хранилище не настроено: подключите Vercel Blob и добавьте BLOB_READ_WRITE_TOKEN, затем сделайте Redeploy.',
      });
    }

    // Local/non-Vercel fallback: persist to disk.
    const fs = require('fs/promises');
    const path = require('path');
    const responsesDir = path.join(process.cwd(), 'responses');
    await fs.mkdir(responsesDir, { recursive: true });
    await fs.writeFile(path.join(responsesDir, filename), content, { encoding: 'utf8', flag: 'wx' });
    return res.status(200).json({ ok: true, storage: 'file' });
  } catch (error) {
    console.error('Failed to save response:', error);
    const isVercelFsError = process.env.VERCEL && (error.code === 'EROFS' || error.code === 'EACCES' || error.code === 'ENOENT');
    return res.status(500).json({
      ok: false,
      error: isVercelFsError
        ? 'На Vercel нельзя сохранять в файл. Подключите Vercel Blob и BLOB_READ_WRITE_TOKEN, затем Redeploy.'
        : 'Не удалось сохранить анкету. Попробуйте ещё раз.',
    });
  }
};
