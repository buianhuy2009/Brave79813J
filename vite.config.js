import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function resolveGradeLevel(rawGrade) {
  const g = String(rawGrade || 'ms').trim().toLowerCase();
  if (g === 'es' || g === 'elementary' || g === 'elementary school') {
    return 'Elementary';
  }
  return 'Middle School';
}

export default defineConfig(({ mode }) => {
  // Load server-side ROBOTEVENTS_API_KEY strictly for the Vite dev/preview proxy.
  // Never expose this key to client bundles via `define` or `VITE_` prefixes.
  const env = loadEnv(mode, process.cwd(), '');
  const apiKey = env.ROBOTEVENTS_API_KEY || process.env.ROBOTEVENTS_API_KEY || '';

  if (!apiKey) {
    console.warn('\x1b[33m%s\x1b[0m', '[Vite Dev Proxy] WARNING: ROBOTEVENTS_API_KEY is not set in .env.local. Upstream requests to /api/robotevents will fail with 401.');
  }

  const proxyConfig = {
    target: 'https://events.vex.com/api/v2',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => {
      // Support both /api/robotevents/events and /api/robotevents?path=/events
      const stripped = path.replace(/^\/api\/robotevents\/?/, '');
      if (stripped.startsWith('?')) {
        const url = new URL(`http://localhost${stripped}`);
        const upstreamPath = url.searchParams.get('path') || '';
        url.searchParams.delete('path');
        const remaining = url.searchParams.toString();
        const cleanPath = upstreamPath.startsWith('/') ? upstreamPath : `/${upstreamPath}`;
        return cleanPath + (remaining ? `?${remaining}` : '');
      }
      return `/${stripped.replace(/^\//, '')}`;
    },
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq) => {
        if (apiKey) {
          proxyReq.setHeader('Authorization', `Bearer ${apiKey.trim()}`);
        }
        proxyReq.setHeader('Accept', 'application/json');
        proxyReq.setHeader('User-Agent', 'LevelUp-VexIQ-Calculator/1.0-dev');
      });
      proxy.on('proxyRes', (proxyRes, req) => {
        // Route-aware cache-control parity with api/robotevents.js
        const reqPath = (req.url || '').split('?')[0].replace(/\/+$/, '');
        const isLiveEndpoint = /\/(matches|rankings|skills|awards)$/.test(reqPath);
        if (proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
          proxyRes.headers['cache-control'] = isLiveEndpoint
            ? 'public, s-maxage=30, stale-while-revalidate=60'
            : 'public, s-maxage=300, stale-while-revalidate=600';
        }
      });
      proxy.on('error', (err, _req, res) => {
        console.error('[Vite Dev Proxy Error]:', err.message);
        if (res && !res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Proxy Gateway Error', message: err.message }));
        }
      });
    }
  };

  const worldSkillsProxyConfig = {
    target: 'https://events.vex.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => {
      const url = new URL(`http://localhost${path}`);
      const rawSeason = String(url.searchParams.get('season') || '203').trim();
      const season = /^\d{1,5}$/.test(rawSeason) ? rawSeason : '203';
      const gradeLevel = resolveGradeLevel(url.searchParams.get('grade'));
      return `/api/seasons/${season}/skills?post_season=0&grade_level=${encodeURIComponent(gradeLevel)}`;
    },
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq) => {
        proxyReq.setHeader('Accept', 'application/json');
        proxyReq.setHeader('User-Agent', 'LevelUp-VexIQ-Calculator/1.0-dev');
      });
      proxy.on('error', (err, _req, res) => {
        console.error('[World Skills Dev Proxy Error]:', err.message);
        if (res && !res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'World Skills Proxy Error', message: err.message }));
        }
      });
    }
  };

  return {
    plugins: [react()],
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.{test,spec}.{js,jsx}']
    },
    server: {
      port: 3000,
      open: true,
      proxy: {
        '/api/robotevents': proxyConfig,
        '/api/world-skills': worldSkillsProxyConfig
      }
    },
    preview: {
      port: 3000,
      proxy: {
        '/api/robotevents': proxyConfig,
        '/api/world-skills': worldSkillsProxyConfig
      }
    }
  };
});
