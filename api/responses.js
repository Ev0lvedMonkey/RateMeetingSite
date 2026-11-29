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
    const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
    if (hasBlobToken || process.env.VERCEL) {
      try {
        const { put } = await import('@vercel/blob');
        await put(`responses/${filename}`, content, {
          access: 'private',
          addRandomSuffix: false,
          contentType: 'text/plain; charset=utf-8',
        });
        return res.status(200).json({ ok: true, storage: 'blob' });
      } catch (blobError) {
        console.error('Blob save failed:', blobError);
        if (process.env.VERCEL) {
          const detail = blobError && blobError.message ? ` (${blobError.message})` : '';
          return res.status(500).json({
            ok: false,
            error: `Не удалось сохранить в Vercel Blob${detail}. Проверьте, что Blob store подключён к проекту и выполнен Redeploy.`,
          });
        }
        // Local fallback below if Blob failed outside Vercel.
      }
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
