import { createWorker, OEM, type Worker } from 'tesseract.js';
import { apiFetch } from './auth';
import { errorText } from './api';
import { readPlain } from './core';
import type { ImageBlock } from './blocks';

type Result = Pick<ImageBlock, 'by' | 'blocks' | 'note'>;

const maxImageBytes = 2_000_000;
const maxWaitSeconds = 65;

class Unreadable extends Error {}

export class ImageReader {
  private tesseract?: Promise<Worker>;
  private limit?: Error;
  private signal: AbortSignal;

  constructor(signal: AbortSignal) {
    this.signal = signal;
    signal.addEventListener('abort', () => void this.tesseract?.then((worker) => worker.terminate(), () => {}));
  }

  async read(image: HTMLCanvasElement, wholePage: boolean): Promise<Result> {
    const seen = await this.recognize(image).catch(() => undefined);
    this.signal.throwIfAborted();
    if (seen?.clear) return { by: 'tesseract', blocks: await readPlain(seen.text) };
    if (seen && !wholePage && seen.words < 3) return { by: 'tesseract', blocks: [] };

    try {
      if (this.limit) throw this.limit;
      return await this.askGemini(image);
    } catch (e) {
      this.signal.throwIfAborted();
      if (!seen?.words && !(e instanceof Unreadable)) throw e;
      return { by: 'rough', blocks: await readPlain(seen?.text ?? ''), note: errorText(e) };
    }
  }

  async askGemini(image: HTMLCanvasElement): Promise<Result> {
    const body = await jpeg(image);

    for (let attempt = 1; ; attempt++) {
      this.signal.throwIfAborted();
      const response = await apiFetch('/api/read-image', {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body,
        signal: this.signal,
      });
      const reply = await response.json().catch(() => ({}));
      if (response.ok) return { by: 'gemini', blocks: await readPlain(reply.text) };

      const message = reply.error || `The API answered ${response.status}`;
      const seconds = Number(response.headers.get('Retry-After'));
      if (response.status === 409) throw new Unreadable(message);
      if (response.status === 429 && !seconds) throw (this.limit = new Error(message));
      if (!seconds || seconds > maxWaitSeconds || attempt === 3) throw new Error(message);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  }

  private async recognize(image: HTMLCanvasElement) {
    this.signal.throwIfAborted();
    this.tesseract ??= new Promise((resolve, reject) => {
      createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract',
        langPath: '/tesseract',
        workerBlobURL: false,
        errorHandler: reject,
      }).then(resolve, reject);
    });
    const worker = await this.tesseract;
    this.signal.throwIfAborted();

    const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
    const words = (data.blocks ?? [])
      .flatMap((block) => block.paragraphs)
      .flatMap((paragraph) => paragraph.lines)
      .flatMap((line) => line.words);
    const average = words.reduce((sum, word) => sum + word.confidence, 0) / words.length;
    const unsure = words.filter((word) => word.confidence < 60).length / words.length;

    return {
      text: data.text,
      words: words.length,
      clear: words.length >= 3 && average >= 85 && unsure <= 0.08,
    };
  }
}

async function jpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.85, 0.6, 0.35]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (blob && blob.size < maxImageBytes) return blob;
  }
  throw new Unreadable('This image is too detailed to send to Gemini');
}
