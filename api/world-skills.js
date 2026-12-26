/**
 * Vercel Serverless Function: Official VEX World Skills Standings Proxy
 * Location: api/world-skills.js
 *
 * Fetches real live official World Skills standings from events.vex.com
 * for VIQRC seasons (`Middle School` or `Elementary`) with strict parameter
 * allowlisting and 5-minute Vercel Edge CDN caching.
 */

function sendJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify(data));
}

function resolveGradeLevel(rawGrade) {
  const g = String(rawGrade || 'ms').trim().toLowerCase();
  if (g === 'es' || g === 'elementary' || g === 'elementary school') {
    return 'Elementary';
  }
  return 'Middle School';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  const host = req.headers?.host || 'localhost';
  const reqUrl = new URL(req.url, `http://${host}`);

  const rawSeason = String(
    req.query?.season ?? reqUrl.searchParams.get('season') ?? '203'
  ).trim();

  if (!/^\d{1,5}$/.test(rawSeason)) {
    return sendJson(res, 400, { error: 'Invalid season parameter' });
  }

  const rawGrade = req.query?.grade ?? reqUrl.searchParams.get('grade') ?? 'ms';
  const gradeLevel = resolveGradeLevel(rawGrade);

  const upstreamUrl = `https://events.vex.com/api/seasons/${rawSeason}/skills?post_season=0&grade_level=${encodeURIComponent(gradeLevel)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LevelUp-VexIQ-Calculator/1.0'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!upstreamRes.ok) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return sendJson(res, upstreamRes.status, {
        error: `Upstream World Skills returned HTTP ${upstreamRes.status}`
      });
    }

    const rawData = await upstreamRes.json();
    if (!Array.isArray(rawData)) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return sendJson(res, 502, { error: 'Unexpected World Skills payload format' });
    }

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    return sendJson(res, 200, {
      seasonId: Number(rawSeason),
      gradeLevel,
      updatedAt: new Date().toISOString(),
      data: rawData
    });
  } catch (err) {
    clearTimeout(timeoutId);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (err.name === 'AbortError') {
      return sendJson(res, 504, { error: 'Gateway Timeout fetching World Skills standings' });
    }
    return sendJson(res, 502, {
      error: 'Bad Gateway fetching World Skills standings',
      details: err.message
    });
  }
}
