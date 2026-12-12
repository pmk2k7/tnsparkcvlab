import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function sanitizeFolder(name) {
  const clean = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!clean || clean === '.' || clean === '..') throw new Error('Invalid model folder name.');
  return clean;
}

function readModelEntry(dir, folder) {
  const metadata = readJson(path.join(dir, 'metadata.json')) ?? {};
  const modelJson = readJson(path.join(dir, 'model.json')) ?? {};
  const labelsRaw = Array.isArray(metadata.labels) ? metadata.labels : [];
  const labels = labelsRaw.map((l) => String(l));
  const modelTopology = modelJson.modelTopology;
  const hasDetectorHead = !!(modelTopology && JSON.stringify(modelTopology).includes('Identity'));
  const kind = metadata.type === 'detector' || hasDetectorHead ? 'detector' : 'classifier';
  return {
    folder,
    url: `models/${encodeURIComponent(folder)}/`,
    kind,
    labels,
    labelCount: labels.length,
  };
}

function upsertModelIndex(modelsRoot, entry) {
  const indexPath = path.join(modelsRoot, 'index.json');
  const index = readJson(indexPath) ?? { generated: new Date().toISOString(), models: [] };
  const models = Array.isArray(index.models) ? index.models : [];
  const i = models.findIndex((m) => m && m.folder === entry.folder);
  if (i >= 0) models[i] = entry;
  else models.push(entry);
  models.sort((a, b) => String(a.folder).localeCompare(String(b.folder)));
  writeJson(indexPath, { generated: new Date().toISOString(), models });
  return models;
}

function removeFromModelIndex(modelsRoot, folder) {
  const indexPath = path.join(modelsRoot, 'index.json');
  const index = readJson(indexPath) ?? { generated: new Date().toISOString(), models: [] };
  const models = (Array.isArray(index.models) ? index.models : []).filter(
    (m) => !(m && m.folder === folder),
  );
  writeJson(indexPath, { generated: new Date().toISOString(), models });
  return models;
}

function localModelsPlugin() {
  return {
    name: 'cvlab-local-models',
    configureServer(server) {
      const modelsRoot = path.resolve(process.cwd(), 'public/models');
      server.middlewares.use('/__cvlab/models/import', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }
        let body = '';
        req.on('data', (c) => {
          body += c;
          if (body.length > 80 * 1024 * 1024) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const folder = sanitizeFolder(payload.folder);
            const files = Array.isArray(payload.files) ? payload.files : [];
            if (!files.length) throw new Error('No model files provided.');
            const dir = path.join(modelsRoot, folder);
            fs.mkdirSync(dir, { recursive: true });
            for (const file of files) {
              const name = path.basename(String(file.name || ''));
              if (!name || name === '.' || name === '..') continue;
              const data = String(file.data || '');
              const buf = Buffer.from(data.includes(',') ? data.split(',').pop() : data, 'base64');
              fs.writeFileSync(path.join(dir, name), buf);
            }
            const entry = readModelEntry(dir, folder);
            if (payload.kind === 'classifier' || payload.kind === 'detector')
              entry.kind = payload.kind;
            const models = upsertModelIndex(modelsRoot, entry);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, entry, models }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              }),
            );
          }
        });
      });
      server.middlewares.use('/__cvlab/models/delete', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }
        let body = '';
        req.on('data', (c) => {
          body += c;
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const folder = sanitizeFolder(payload.folder);
            const dir = path.join(modelsRoot, folder);
            fs.rmSync(dir, { recursive: true, force: true });
            const models = removeFromModelIndex(modelsRoot, folder);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, folder, models }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              }),
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localModelsPlugin()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        mobile: fileURLToPath(new URL('./mobile.html', import.meta.url)),
      },
    },
  },
});
