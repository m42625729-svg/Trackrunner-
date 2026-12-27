/**
 * Production-ready zero-dependency HTTP server for TRACKRUNNER.
 * Works locally and on cloud platforms (Render, Railway, Fly, Docker).
 * Binds to HOST (default 0.0.0.0) and process.env.PORT (default 5173).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 5173;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname);

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.wasm': 'application/wasm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md']);
const BLOCKED_TOP_DIRS = new Set(['backup', 'node_modules']);
const BLOCKED_ROOT_FILES = new Set(['server.js', 'package.json', 'package-lock.json', 'render.yaml']);

function sendText(res, statusCode, message, method = 'GET') {
    const body = Buffer.from(message, 'utf8');
    res.writeHead(statusCode, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': body.length,
        'X-Content-Type-Options': 'nosniff',
    });
    if (method === 'HEAD') {
        res.end();
    } else {
        res.end(body);
    }
}

function getCacheControl(ext) {
    if (ext === '.glb' || ext === '.gltf' || ext === '.woff2' || ext === '.png' || ext === '.jpg') {
        return 'public, max-age=86400';
    }
    return 'public, max-age=0, must-revalidate';
}

const server = http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
        sendText(res, 405, 'Method Not Allowed', method);
        return;
    }

    let rawPath;
    try {
        const rawUrl = req.url || '/';
        rawPath = decodeURIComponent(rawUrl.split('?')[0]);
    } catch {
        sendText(res, 400, 'Bad Request', method);
        return;
    }

    if (rawPath === '/healthz' || rawPath === '/health') {
        const payload = Buffer.from(JSON.stringify({ ok: true, service: 'trackrunner' }), 'utf8');
        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': payload.length,
            'Cache-Control': 'no-store',
        });
        res.end(method === 'HEAD' ? undefined : payload);
        return;
    }

    const segments = rawPath.split('/').filter(Boolean);
    if (
        segments.some((seg) => seg.startsWith('.') || seg === '..') ||
        (segments[0] && BLOCKED_TOP_DIRS.has(segments[0])) ||
        (segments.length === 1 && BLOCKED_ROOT_FILES.has(segments[0]))
    ) {
        sendText(res, 404, 'Not Found', method);
        return;
    }

    const relPath = segments.length === 0 ? 'index.html' : segments.join(path.sep);
    let filePath = path.resolve(ROOT, relPath);

    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
        sendText(res, 403, 'Forbidden', method);
        return;
    }

    fs.stat(filePath, (statErr, stats) => {
        if (statErr) {
            sendText(res, 404, 'Not Found', method);
            return;
        }

        if (stats.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }

        fs.stat(filePath, (targetErr, targetStats) => {
            if (targetErr || !targetStats.isFile()) {
                sendText(res, 404, 'Not Found', method);
                return;
            }

            const etag = `W/"${targetStats.size}-${Math.floor(targetStats.mtimeMs)}"`;
            const ext = path.extname(filePath).toLowerCase();
            const baseHeaders = {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Cache-Control': getCacheControl(ext),
                'ETag': etag,
                'X-Content-Type-Options': 'nosniff',
                'Referrer-Policy': 'strict-origin-when-cross-origin',
            };

            if (req.headers['if-none-match'] === etag) {
                res.writeHead(304, baseHeaders);
                res.end();
                return;
            }

            fs.readFile(filePath, (readErr, data) => {
                if (readErr) {
                    sendText(res, 404, 'Not Found', method);
                    return;
                }

                const headers = { ...baseHeaders };
                const acceptEncoding = String(req.headers['accept-encoding'] || '');
                const canGzip = COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEncoding) && data.length >= 1024;

                if (canGzip && method !== 'HEAD') {
                    zlib.gzip(data, (zipErr, compressed) => {
                        if (zipErr) {
                            headers['Content-Length'] = data.length;
                            res.writeHead(200, headers);
                            res.end(data);
                            return;
                        }
                        headers['Content-Encoding'] = 'gzip';
                        headers['Vary'] = 'Accept-Encoding';
                        headers['Content-Length'] = compressed.length;
                        res.writeHead(200, headers);
                        res.end(compressed);
                    });
                    return;
                }

                headers['Content-Length'] = data.length;
                res.writeHead(200, headers);
                if (method === 'HEAD') {
                    res.end();
                } else {
                    res.end(data);
                }
            });
        });
    });
});

server.listen(PORT, HOST, () => {
    console.log(`TRACKRUNNER server listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/ (host ${HOST}, port ${PORT})`);
});

function shutdown(signal) {
    console.log(`Received ${signal}, shutting down TRACKRUNNER server...`);
    server.close(() => {
        process.exit(0);
    });
    setTimeout(() => process.exit(0), 4000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
