// Netlify adapter: serves /api/* by running the handlers in api/*.js unchanged
// (they use the Vercel-style req.query / req.body / res.status().json() shape, same as dev-server.js).
import vision from '../../api/vision.js';
import route from '../../api/route.js';
import geocode from '../../api/geocode.js';
import places from '../../api/places.js';

const HANDLERS = { vision, route, geocode, places };

export default async (request) => {
  const url = new URL(request.url);
  const handler = HANDLERS[url.pathname.split('/').pop()];
  if (!handler) return Response.json({ error: 'no such api' }, { status: 404 });

  const text = await request.text();
  let body;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    return Response.json({ error: 'invalid JSON' }, { status: 400 });
  }
  const req = { method: request.method, query: Object.fromEntries(url.searchParams), body };

  return new Promise((resolve) => {
    let status = 200;
    const res = {
      status: (code) => ((status = code), res),
      json: (obj) => resolve(Response.json(obj, { status })),
      end: (out = '') => resolve(new Response(out, { status })),
    };
    Promise.resolve(handler(req, res)).catch((e) => {
      console.error('api handler crashed:', e);
      resolve(Response.json({ error: 'server error' }, { status: 500 }));
    });
  });
};

export const config = { path: '/api/*' };
