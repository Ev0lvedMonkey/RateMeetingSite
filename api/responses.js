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

    // On Vercel, the filesystem is read-only/ephemeral. Use Vercel Blob for persistent storage.
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { put } = await import('@vercel/blob');
      await put(`responses/${filename}`, content, {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'text/plain; charset=utf-8',
      });
      return res.status(200).json({ ok: true, storage: 'blob' });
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
    return res.status(500).json({ ok: false, error: 'Не удалось сохранить анкету. Попробуйте ещё раз.' });
  }
};
