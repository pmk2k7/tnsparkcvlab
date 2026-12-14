import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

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



function findPython() {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3', '--version']], ['python', ['--version']], ['python3', ['--version']]]
    : [['python3', ['--version']], ['python', ['--version']]];
  for (const [cmd, args] of candidates) {
    const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
    if (r.status === 0) {
      const out = ((r.stdout || '') + (r.stderr || '')).trim();
      // return command to run
      if (cmd === 'py') return { cmd: 'py', prefix: ['-3'], version: out };
      return { cmd, prefix: [], version: out };
    }
  }
  return null;
}

function localTrainPlugin() {
  const jobs = new Map();
  return {
    name: 'cvlab-local-train',
    configureServer(server) {
      const root = process.cwd();
      const jobsRoot = path.join(root, 'trainer', 'jobs');

      server.middlewares.use('/__cvlab/train/python', (_req, res) => {
        const py = findPython();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(py ? { ok: true, version: py.version } : { ok: false }));
      });

      server.middlewares.use('/__cvlab/train/status', (req, res) => {
        const url = new URL(req.url || '', 'http://local');
        const jobId = String(url.searchParams.get('job') || '');
        const jobDir = path.join(jobsRoot, jobId);
        const statusPath = path.join(jobDir, 'status.json');
        const logPath = path.join(jobDir, 'runner.log');
        res.setHeader('Content-Type', 'application/json');
        try {
          const status = readJson(statusPath) || { stage: 'unknown', progress: 0, message: 'Waiting...' };
          let tail = [];
          if (fs.existsSync(logPath)) {
            const raw = fs.readFileSync(logPath, 'utf-8');
            const lines = raw.split(/\r?\n/).filter(Boolean);
            tail = lines.slice(-12);
          }
          res.end(JSON.stringify({ ok: true, jobId, status: { ...status, logTail: tail } }));
        } catch (err) {
          res.statusCode = 404;
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
        }
      });

      server.middlewares.use('/__cvlab/train/start', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405; res.end('Method not allowed'); return;
        }
        let body = '';
        req.on('data', (c) => { body += c; if (body.length > 120 * 1024 * 1024) req.destroy(); });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const py = findPython();
            if (!py) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: 'PYTHON_NOT_FOUND', message: 'Python 3.10+ is not installed. Please install Python and try again.' }));
              return;
            }
            const modelName = sanitizeFolder(payload.modelName || 'my-yolo-model');
            const epochs = Math.max(1, Math.min(300, Number(payload.epochs) || 30));
            const imgsz = Math.max(320, Math.min(1280, Number(payload.imgsz) || 640));
            const zipData = String(payload.zipBase64 || '');
            if (!zipData) throw new Error('Dataset zip is missing.');

            const jobId = `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
            const jobDir = path.join(jobsRoot, jobId);
            fs.mkdirSync(jobDir, { recursive: true });
            const zipPath = path.join(jobDir, 'dataset.zip');
            fs.writeFileSync(zipPath, Buffer.from(zipData, 'base64'));
            writeJson(path.join(jobDir, 'status.json'), { stage: 'queued', progress: 2, message: 'Starting local training...' });

            const script = path.join(root, 'trainer', 'train_local.py');
            const args = [...py.prefix, script, '--zip', zipPath, '--job-dir', jobDir, '--models-root', path.join(root, 'public', 'models'), '--model-name', modelName, '--epochs', String(epochs), '--imgsz', String(imgsz)];
            const child = spawn(py.cmd, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
            const logPath = path.join(jobDir, 'runner.log');
            const append = (chunk) => { try { fs.appendFileSync(logPath, chunk.toString()); } catch {} };
            child.stdout?.on('data', append);
            child.stderr?.on('data', append);
            child.on('close', (code) => {
              const st = readJson(path.join(jobDir, 'status.json')) || {};
              if (code !== 0 && st.stage !== 'done') {
                writeJson(path.join(jobDir, 'status.json'), { ...st, stage: 'error', progress: 100, message: st.message || `Training failed (exit ${code}).` });
              }
            });
            jobs.set(jobId, { pid: child.pid, jobDir });

            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, jobId }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
          }
        });
      });
    },
  };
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
  plugins: [react(), localModelsPlugin(), localTrainPlugin()],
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


