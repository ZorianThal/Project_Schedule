export default async function (req: Request): Promise<Response> {
  const url = new URL(req.url);

  if (url.pathname === '/') {
    return new Response('OK', { status: 200 });
  }

  if (!url.pathname.startsWith('/bot') && !url.pathname.startsWith('/file/bot')) {
    return new Response('Not Found', { status: 404 });
  }

  const targetUrl = `https://api.telegram.org${url.pathname}${url.search}`;

  const headers = new Headers(req.headers);
  headers.delete('host');
  for (const key of [...headers.keys()]) {
    if (key.startsWith('cf-') || key.startsWith('x-forwarded-') || key === 'x-real-ip') {
      headers.delete(key);
    }
  }

  return fetch(targetUrl, {
    method: req.method,
    headers,
    body: req.method !== 'GET' && req.method !== 'HEAD' ? req.body : null,
    redirect: 'follow',
  });
}
