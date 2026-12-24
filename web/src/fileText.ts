import { api, errorText } from './api';
import {
  isRead,
  isUnclear,
  savedSection,
  sectionPieces,
  waitingImage,
  type ImageBlock,
  type SavedChunk,
  type Section,
} from './blocks';
import { chunkSections, type Chunk, type TextBlock } from './core';
import type { OpenDocument } from './documents';
import { docx, hasWholePages } from './files';
import type { ImageReader } from './images';

type Saved = {
  title: string;
  mime: string;
  status: string;
  pageCount: number | null;
  chunks: SavedChunk[];
};

export type View = {
  title: string;
  wholePages: boolean;
  sections?: Section[];
  saved: boolean;
  error: string;
};

type Opened = { document: OpenDocument; reader: ImageReader };

const maxChars = 5_000_000;
const batchChars = 300_000;
const unknown = 'unknown';

export class FileText {
  private view: View = { title: '', wholePages: false, saved: false, error: '' };
  private mime = '';
  private savedPages = new Map<number, string>();
  private queue = Promise.resolve();
  private opened?: Promise<Opened>;
  private sourceId: string;
  private signal: AbortSignal;
  private onChange: (file: FileText, view: View) => void;

  constructor(
    sourceId: string,
    signal: AbortSignal,
    onChange: (file: FileText, view: View) => void,
  ) {
    this.sourceId = sourceId;
    this.signal = signal;
    this.onChange = onChange;
    signal.addEventListener('abort', () => {
      this.opened?.then(({ document }) => document.close(), () => {});
    });
  }

  load() {
    return this.run(async () => {
      const saved = await api<Saved>(`/api/sources/${this.sourceId}/text`);
      this.signal.throwIfAborted();
      this.mime = saved.mime;

      const pages = new Map<number, SavedChunk[]>();
      for (const chunk of saved.chunks) {
        pages.set(chunk.page, [...(pages.get(chunk.page) ?? []), chunk]);
      }
      for (const [page, chunks] of pages) this.savedPages.set(page, fingerprint(chunks));
      this.show({ title: saved.title, wholePages: hasWholePages(saved.mime) });

      if (saved.status === 'ready') {
        const sections = Array.from({ length: saved.pageCount ?? 1 }, (_, index) =>
          savedSection(saved.mime, index + 1, pages.get(index + 1) ?? []),
        );
        this.show({ sections, saved: true });
      } else {
        const kept = [...pages].map(
          ([page, chunks]) => [page, savedSection(saved.mime, page, chunks)] as const,
        );
        await this.read(new Map(saved.mime === docx ? [] : kept));
      }
    });
  }

  readAgain() {
    const { sections } = this.view;
    this.show({ sections: undefined, saved: false });
    return this.run(async () => {
      try {
        await this.open();
      } catch (e) {
        this.show({ sections, saved: true });
        throw e;
      }
      await this.read(new Map());
    });
  }

  askLlm(page: number, block?: number) {
    this.show({ saved: false });
    return this.run(async () => {
      const before = this.sections[page];
      const old = block === undefined ? undefined : (before.blocks[block] as ImageBlock);
      const image: ImageBlock = {
        ...(old ?? { ...waitingImage(String(page + 1)), blocks: before.blocks as TextBlock[] }),
        state: 'reading',
        note: undefined,
      };
      const index = block ?? 0;
      if (old) this.changeImage(page, index, image);
      else this.changeSection(page, { ...before, note: undefined, blocks: [image] });

      try {
        const { document, reader } = await this.open();
        const canvas = await document.picture(image.name);
        if (!canvas) throw new Error("This image couldn't be opened");
        const result = await reader.askLlm(canvas);
        if (!result.blocks.length && image.blocks.length) {
          throw new Error('The LLM found no text, so the earlier text was kept');
        }
        this.changeImage(page, index, { state: 'done', ...result });
      } catch (e) {
        this.signal.throwIfAborted();
        if (old) this.changeImage(page, index, { state: 'done', by: old.by, note: errorText(e) });
        else this.changeSection(page, { ...before, note: errorText(e) });
      }
      await this.finish();
    });
  }

  askLlmForUnclear() {
    this.show({ saved: false });
    return this.run(async () => {
      const [{ document, reader }, { fitsTogether, jpeg, Unreadable }] = await Promise.all([
        this.open(),
        import('./images'),
      ]);
      const reopened = (block: Section['blocks'][number]) => isUnclear(block) && !block.name.includes('/');
      if (this.sections.some(({ blocks }) => blocks.some(reopened))) {
        const kept = this.sections
          .map((section, index) => [index + 1, section] as const)
          .filter(([, { blocks }]) => !blocks.some(reopened))
          .filter(([, { blocks }]) => blocks.some((block) => block.kind === 'image' && block.by === 'llm'));
        await this.read(new Map(kept));
        this.show({ saved: false });
      }

      let group: { page: number; block: number; image: Blob }[] = [];
      const send = async () => {
        const sent = group;
        group = [];
        if (!sent.length) return;
        try {
          const texts = await reader.readTogether(sent.map(({ image }) => image));
          sent.forEach(({ page, block }, index) =>
            this.changeImage(page, block, { state: 'done', by: 'llm', blocks: texts[index] }),
          );
          this.save().catch(() => {});
        } catch (e) {
          if (!(e instanceof Unreadable)) throw e;
          for (const { page, block } of sent) {
            this.changeImage(page, block, { state: 'done', note: errorText(e) });
          }
        }
      };

      const unclear = this.sections.flatMap(({ blocks }, page) =>
        blocks.flatMap((image, block) => (isUnclear(image) ? [{ page, block, name: image.name }] : [])),
      );
      for (const { page, block } of unclear) {
        this.changeImage(page, block, { state: 'reading', note: undefined });
      }
      let stopped: unknown;
      try {
        for (const { page, block, name } of unclear) {
          const canvas = await document.picture(name);
          const image = canvas && (await jpeg(canvas).catch((e) => errorText(e)));
          if (!image) continue;
          if (typeof image === 'string') {
            this.changeImage(page, block, { state: 'done', note: image });
            continue;
          }
          if (!fitsTogether([...group.map(({ image }) => image), image])) await send();
          group.push({ page, block, image });
        }
        await send();
      } catch (e) {
        this.signal.throwIfAborted();
        stopped = e;
      }
      for (const { page, block } of unclear) this.changeImage(page, block, { state: 'done' });
      await this.finish();
      if (stopped) throw stopped;
    });
  }

  private get sections() {
    return this.view.sections ?? [];
  }

  private show(changes: Partial<View>) {
    this.view = { ...this.view, ...changes };
    if (!this.signal.aborted) this.onChange(this, this.view);
  }

  private changeSection(page: number, section: Section) {
    this.show({ sections: this.sections.map((old, index) => (index === page ? section : old)) });
  }

  private changeImage(page: number, block: number, changes: Partial<ImageBlock>) {
    const section = this.sections[page];
    this.changeSection(page, {
      ...section,
      blocks: section.blocks.map((old, index) =>
        index === block && old.kind === 'image' ? { ...old, ...changes } : old,
      ),
    });
  }

  private async run(work: () => Promise<void>) {
    this.show({ error: '' });
    try {
      await work();
    } catch (e) {
      if (!this.signal.aborted) this.show({ error: errorText(e) });
    }
  }

  private open() {
    this.opened ??= this.download().catch((e) => {
      this.opened = undefined;
      throw e;
    });
    return this.opened;
  }

  private async download(): Promise<Opened> {
    const [{ url }, { openDocument }, { ImageReader }] = await Promise.all([
      api<{ url: string }>(`/api/sources/${this.sourceId}/file`),
      import('./documents'),
      import('./images'),
    ]);
    const response = await fetch(url, { signal: this.signal });
    if (!response.ok) throw new Error("The file couldn't be downloaded. Reload to try again");
    const document = await openDocument(await response.blob(), this.mime);
    return { document, reader: new ImageReader(this.signal) };
  }

  private async read(kept: Map<number, Section>) {
    const { document, reader } = await this.open();
    this.signal.throwIfAborted();

    this.show({
      sections: document.sections.map((section, index) => {
        const old = kept.get(index + 1);
        const readImage = [section, old].some((side) =>
          side?.blocks.some((block) => block.kind === 'image'),
        );
        return old && readImage ? old : section;
      }),
    });
    await this.save();

    for (let page = 0; page < this.sections.length; page++) {
      for (let block = 0; block < this.sections[page].blocks.length; block++) {
        const image = this.sections[page].blocks[block];
        if (image.kind !== 'image' || image.state !== 'waiting') continue;

        this.changeImage(page, block, { state: 'reading' });
        const result = await this.readImage(document, reader, image.name);
        this.signal.throwIfAborted();
        this.changeImage(page, block, { state: 'done', ...result });
        if (isRead(this.sections[page])) this.save().catch(() => {});
      }
    }

    await this.finish();
  }

  private finish() {
    return this.inTurn(async () => {
      const chunkCount = await this.saveChanges();
      const blocks = this.sections.flatMap((section) => section.blocks);
      if (blocks.some((block) => block.kind === 'image' && block.state !== 'done')) return;
      if (!this.sections.every(isRead)) {
        throw new Error("Some images couldn't be read. Reload to try them again");
      }
      await api(`/api/sources/${this.sourceId}/finish`, 'POST', {
        pageCount: this.sections.length || 1,
        chunkCount,
      });
      this.show({ saved: this.sections.every(isRead), error: '' });
    });
  }

  private async readImage(document: OpenDocument, reader: ImageReader, name: string) {
    let canvas;
    try {
      canvas = await document.picture(name);
    } catch (e) {
      return { by: 'tesseract' as const, blocks: [], note: errorText(e) };
    }
    try {
      return canvas ? await reader.read(canvas, this.view.wholePages) : { blocks: [] };
    } catch (e) {
      return { note: errorText(e) };
    }
  }

  private save() {
    return this.inTurn(() => this.saveChanges());
  }

  private inTurn<T>(work: () => Promise<T>) {
    const turn = this.queue.then(work);
    this.queue = turn.then(() => {}, () => {});
    return turn;
  }

  private async saveChanges() {
    this.signal.throwIfAborted();
    const sections = this.sections;
    const pages = await chunkSections(sections.map(sectionPieces));
    const all = pages.flat();
    if (all.reduce((sum, chunk) => sum + chunk.content.length, 0) > maxChars) {
      throw new Error('This file has too much text to save');
    }

    const changed = new Map<number, Chunk[]>();
    for (const [index, chunks] of pages.entries()) {
      const saved = this.savedPages.get(index + 1) ?? fingerprint([]);
      if (isRead(sections[index]) && fingerprint(chunks) !== saved) changed.set(index + 1, chunks);
    }
    for (const page of this.savedPages.keys()) {
      if (page > pages.length) changed.set(page, []);
    }
    for (const page of changed.keys()) this.savedPages.set(page, unknown);

    for (const batch of batches(changed)) {
      this.signal.throwIfAborted();
      await api(`/api/sources/${this.sourceId}/text`, 'PUT', batch);
    }
    for (const [page, chunks] of changed) {
      if (page > pages.length) this.savedPages.delete(page);
      else this.savedPages.set(page, fingerprint(chunks));
    }
    return all.length;
  }
}

export function statusText({ sections, saved }: View) {
  if (saved) return 'Saved and searchable';
  if (!sections) return 'Reading the file…';
  const images = sections.flatMap(({ blocks }) => blocks.filter((block) => block.kind === 'image'));
  const done = images.filter((image) => image.state === 'done').length;
  return done < images.length
    ? `Reading images… ${done} of ${images.length} done. Keep this page open`
    : 'Saving…';
}

export async function readFile(
  sourceId: string,
  left: AbortSignal,
  onProgress: (text: string) => void,
) {
  const done = new AbortController();
  let last: View | undefined;
  const file = new FileText(sourceId, AbortSignal.any([left, done.signal]), (_, view) => {
    last = view;
    onProgress(statusText(view));
  });
  await file.load();
  done.abort();
  left.throwIfAborted();
  if (!last?.saved) throw new Error(last?.error || "This file couldn't be read");
}

function fingerprint(chunks: Chunk[]) {
  return JSON.stringify(chunks.map(({ heading, content, by }) => [heading ?? null, content, by]));
}

function chars({ heading, content }: Chunk) {
  return content.length + (heading?.length ?? 0) + 60;
}

function batches(pages: Map<number, Chunk[]>) {
  const batches: { clear: number[]; chunks: SavedChunk[] }[] = [];
  let size = Infinity;
  const makeRoom = (needed: number) => {
    if (size + needed > batchChars) {
      batches.push({ clear: [], chunks: [] });
      size = 0;
    }
    size += needed;
    return batches.at(-1)!;
  };

  for (const [page, chunks] of pages) {
    if (size + chunks.reduce((sum, chunk) => sum + chars(chunk), 10) > batchChars) size = Infinity;
    makeRoom(10).clear.push(page);
    for (const [ord, chunk] of chunks.entries()) {
      makeRoom(chars(chunk)).chunks.push({ page, ord, ...chunk });
    }
  }
  return batches;
}
