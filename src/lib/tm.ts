import * as tmImage from '@teachablemachine/image';

export type ModelPrediction = {
  className: string;
  probability: number;
};

/** Teachable Machine model state shared by the Model blocks. */
class ModelState {
  private model: tmImage.CustomMobileNet | null = null;
  private labels: string[] = [];
  private url = '';
  private threshold = 0.7;
  private smoothCount = 5;
  private history: ModelPrediction[] = [];
  private last: ModelPrediction | null = null;

  get isLoaded() {
    return this.model !== null;
  }

  get loadedUrl() {
    return this.url;
  }

  getLabels() {
    return [...this.labels];
  }

  getLabel() {
    return this.last?.className ?? '—';
  }

  getConfidence() {
    return this.last?.probability ?? 0;
  }

  private normalizeUrl(input: string) {
    let base = input.trim();
    if (!base) return '';
    // Allow users to paste model.json as well as the share link.
    base = base.replace(/\/model\.json(?:\?.*)?$/, '/');
    if (!base.endsWith('/')) base += '/';
    return base;
  }

  async load(input: string) {
    const base = this.normalizeUrl(input);
    if (!base) throw new Error('Give a Teachable Machine model link first.');

    this.model = await tmImage.load(base + 'model.json', base + 'metadata.json');
    this.url = base;
    this.labels = this.model.getClassLabels();
    this.history = [];
    this.last = null;
    return [...this.labels];
  }

  setThreshold(value: number) {
    if (!Number.isFinite(value)) return;
    this.threshold = Math.max(0, Math.min(1, value));
  }

  setSmooth(value: number) {
    if (!Number.isFinite(value)) return;
    this.smoothCount = Math.max(1, Math.min(20, Math.round(value)));
    if (this.history.length > this.smoothCount) {
      this.history = this.history.slice(-this.smoothCount);
    }
  }

  async predict(source: HTMLCanvasElement) {
    if (!this.model) throw new Error('Load a model before predicting.');

    const raw = await this.model.predict(source);
    const top = raw.reduce<ModelPrediction>(
      (best, item) => (item.probability > best.probability ? item : best),
      { className: '', probability: -1 },
    );

    this.history.push({ className: top.className, probability: top.probability });
    if (this.history.length > this.smoothCount) this.history.shift();

    const accepted = this.history.filter((p) => p.probability >= this.threshold);
    if (!accepted.length) {
      this.last = { className: 'Unknown', probability: 0 };
      return this.last;
    }

    const votes = new Map<string, { count: number; sum: number }>();
    for (const p of accepted) {
      const entry = votes.get(p.className) ?? { count: 0, sum: 0 };
      entry.count += 1;
      entry.sum += p.probability;
      votes.set(p.className, entry);
    }

    let winner = accepted[0].className;
    let bestCount = -1;
    let bestSum = -1;
    for (const [name, entry] of votes) {
      if (entry.count > bestCount || (entry.count === bestCount && entry.sum > bestSum)) {
        winner = name;
        bestCount = entry.count;
        bestSum = entry.sum;
      }
    }

    this.last = { className: winner, probability: bestSum / bestCount };
    return this.last;
  }
}

export const modelState = new ModelState();
