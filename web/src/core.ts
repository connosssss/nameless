import type { Note } from './obsidian.ts';

export type TextBlock =
  | { kind: 'heading'; level: number; text: string; ord?: number }
  | { kind: 'text'; text: string; ord?: number };

export type ReadBy = 'file' | 'tesseract' | 'rough' | 'llm';
export type Piece = { level?: number; text: string; by: ReadBy };
export type Chunk = { heading?: string | null; content: string; by: ReadBy };

type CoreBlock = TextBlock | { kind: 'image'; name: string };
type CoreSection = { label: string; blocks: CoreBlock[] };
type Office = { sections: CoreSection[]; images: { name: string; data: Uint8Array<ArrayBuffer> }[] };

export type PdfPage = {
  height: number;
  items: { text: string; x: number; y: number; width: number; size: number; angle: number }[];
};

type Pending = { resolve: (value: never) => void; reject: (error: Error) => void };

const pending = new Map<number, Pending>();
let worker: Worker | undefined;
let nextId = 0;

function start() {
  const started = new Worker(new URL('./core.worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data: { id, result, error } }) => {
    const call = pending.get(id);
    pending.delete(id);
    if (error === undefined) call?.resolve(result as never);
    else call?.reject(new Error(error));
  };
  started.onerror = () => {
    for (const call of pending.values()) call.reject(new Error("This file couldn't be read"));
    pending.clear();
    started.terminate();
    worker = undefined;
  };
  return started;
}

function call<T>(name: string, input: unknown) {
  const moved = input instanceof Uint8Array ? [input.buffer as ArrayBuffer] : [];
  return new Promise<T>((resolve, reject) => {
    worker ??= start();
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, name, input }, moved);
  });
}

export const readPdf = (pages: PdfPage[]) => call<CoreSection[]>('read_pdf', pages);
export const readDocx = (bytes: Uint8Array) => call<Office>('read_docx', bytes);
export const readPptx = (bytes: Uint8Array) => call<Office>('read_pptx', bytes);
export const readSheet = (bytes: Uint8Array) => call<CoreSection[]>('read_sheet', bytes);
export const chunkSections = (sections: Piece[][]) => call<Chunk[][]>('chunk_sections', sections);
export const readPlain = (text: string) => call<TextBlock[]>('read_plain', text);
export const zipNotes = (notes: Note[]) => call<Uint8Array<ArrayBuffer>>('zip_notes', notes);
