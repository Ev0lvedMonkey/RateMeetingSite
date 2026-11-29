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
    const blobToken =
      process.env.BLOB_READ_WRITE_TOKEN ||
      Object.entries(process.env).find(([k, v]) => k.endsWith('_READ_WRITE_TOKEN') && v)?.[1];

    if (blobToken || process.env.VERCEL) {
      try {
        const { put } = await import('@vercel/blob');
        const putOptions = {
          access: 'private',
          addRandomSuffix: false,
          contentType: 'text/plain; charset=utf-8',
        };
        if (blobToken) putOptions.token = blobToken;
        await put(`responses/${filename}`, content, putOptions);
        return res.status(200).json({ ok: true, storage: 'blob' });
      } catch (blobError) {
        console.error('Blob save failed:', blobError);
        if (process.env.VERCEL) {
          const detail = blobError && blobError.message ? ` (${blobError.message})` : '';
          const hasAnyBlobEnv = Object.keys(process.env).some((k) => k.includes('BLOB') || k === 'VERCEL_OIDC_TOKEN');
          const hint = hasAnyBlobEnv
            ? 'Blob-переменные найдены, но запись не удалась. Проверьте подключение Blob store к проекту и Redeploy.'
            : 'BLOB_READ_WRITE_TOKEN не найден. В Vercel: Storage → Blob → Connect to Project, затем Redeploy.';
          return res.status(500).json({ ok: false, error: `Не удалось сохранить в Vercel Blob${detail}. ${hint}` });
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
