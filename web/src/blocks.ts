import type { Chunk, Piece, TextBlock } from './core.ts';
import { placeLabel } from './files.ts';

export type ImageBlock = {
  kind: 'image';
  name: string;
  state: 'waiting' | 'reading' | 'done';
  by?: 'tesseract' | 'rough' | 'llm';
  blocks: TextBlock[];
  note?: string;
};

export type Section = { label: string; blocks: (TextBlock | ImageBlock)[]; note?: string };

export type SavedChunk = Chunk & { page: number; ord: number };

export function waitingImage(name: string): ImageBlock {
  return { kind: 'image', name, state: 'waiting', blocks: [] };
}

export function isRead(section: Section) {
  return section.blocks.every(
    (block) => block.kind !== 'image' || (block.state === 'done' && (block.by || !block.note)),
  );
}

export function isUnclear(block: TextBlock | ImageBlock): block is ImageBlock {
  if (block.kind !== 'image') return false;
  return block.by === 'rough' || (block.by === 'tesseract' && !block.blocks.length);
}

export function sectionPieces(section: Section): Piece[] {
  const piece = (block: TextBlock, by: Piece['by']) => ({
    level: block.kind === 'heading' ? block.level : undefined,
    text: block.text,
    by,
  });
  return section.blocks.flatMap((block) =>
    block.kind === 'image'
      ? block.blocks.map((text) => piece(text, block.by ?? 'tesseract'))
      : [piece(block, 'file')],
  );
}

export function savedSection(mime: string, page: number, chunks: SavedChunk[]): Section {
  const blocks: Section['blocks'] = [];
  for (const { ord, content, by } of chunks) {
    const texts = content.split('\n\n').map((text) => savedBlock(text, ord));
    if (by === 'file') {
      blocks.push(...texts);
      continue;
    }
    const last = blocks.at(-1);
    if (last?.kind === 'image' && last.by === by) last.blocks.push(...texts);
    else blocks.push({ kind: 'image', name: String(page), state: 'done', by, blocks: texts });
  }
  return { label: placeLabel(mime, page), blocks };
}

function savedBlock(text: string, ord: number): TextBlock {
  const heading = text.match(/^(#{1,6}) (.*)$/s);
  if (heading) return { kind: 'heading', level: heading[1].length, text: heading[2], ord };
  return { kind: 'text', text: text.replace(/^\\(?=\\*#{1,6} )/, ''), ord };
}
