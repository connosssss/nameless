import { savedSection, type SavedChunk } from './blocks.ts';
import { buildGraph, connections, type CourseMap, type Place } from './concepts.ts';
import type { TextBlock } from './core.ts';
import { placeLabel } from './files.ts';

export type Note = { path: string; text: string };

const maxNameLength = 80;
const characters = new Intl.Segmenter();
const reserved = /^(con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])(?=\.|$)/i;
const pageHeading = /^(page|slide) \d+$/i;
const misread = '*Read from an unclear picture. Some words may be wrong.*';

export function exportedFiles({ files }: CourseMap) {
  return files.filter(({ ready, concepts }) => ready || concepts?.length);
}

export function vaultNotes(map: CourseMap, texts: Map<string, SavedChunk[]>): Note[] {
  const graph = buildGraph(map);
  const files = exportedFiles(map);
  const taken = new Set<string>();
  const names = new Map<unknown, string>();
  for (const file of files) names.set(file.id, freeName(file.title, taken));
  for (const concept of graph.concepts) names.set(concept, freeName(concept.name, taken));
  const link = (key: unknown) => `[[${names.get(key)}]]`;
  const title = (key: unknown, text: string) => (names.get(key) === text ? [] : [heading(1, text)]);

  const fileNotes = files.map(({ id, title: name, mime }) => {
    const chunks = texts.get(id) ?? [];
    const text = [...new Set(chunks.map(({ page }) => page))].flatMap((page) =>
      pageText(mime, page, chunks.filter((chunk) => chunk.page === page)),
    );
    return note(`Files/${names.get(id)}`, [...title(id, name), ...text]);
  });

  const conceptNotes = graph.concepts.map((concept) => {
    const sources = concept.parts.flatMap(({ file, explanation, places }) => {
      const pages = pageLabels(file.mime, places, texts.get(file.id) ?? []).map(
        (label) => `[[${names.get(file.id)}#${label}|${label}]]`,
      );
      const from = `From ${link(file.id)}`;
      return [inline(explanation), pages.length ? `${from}: ${pages.join(', ')}` : from];
    });
    const joined = connections(graph, concept).map(({ from, to, how }) => {
      const side = (other: typeof concept) => (other === concept ? inline(other.name) : link(other));
      return `- ${side(from)} ${inline(how)} ${side(to)}`;
    });
    return note(`Concepts/${names.get(concept)}`, [
      ...title(concept, concept.name),
      ...sources,
      ...(joined.length ? ['## Connections', joined.join('\n')] : []),
    ]);
  });

  return [...fileNotes, ...conceptNotes];
}

export function noteName(text: string) {
  const clean = text
    .normalize('NFC')
    .replace(/[*"\\/<>:|?#^[\]`$\p{Cc}\p{Cs}]|%(?=%)/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let name = '';
  for (const { segment } of characters.segment(clean)) {
    if (name.length + segment.length > maxNameLength) break;
    name += segment;
  }
  name = name.replace(/^[. ]+|[. ]+$/g, '').replace(/\.(?=\w*[a-z]\w*$)/i, ' ');
  return name.replace(reserved, '_$1') || 'Untitled';
}

function freeName(text: string, taken: Set<string>) {
  const name = noteName(text);
  let free = name;
  for (let count = 2; taken.has(free.toLowerCase()); count++) free = `${name} (${count})`;
  taken.add(free.toLowerCase());
  return free;
}

function note(name: string, parts: string[]): Note {
  return { path: `${name}.md`, text: `${parts.join('\n\n')}\n` };
}

function pageLabels(mime: string, places: Place[], chunks: SavedChunk[]) {
  const pages = new Set(chunks.map(({ page }) => page));
  const cited = places.filter(({ page }) => pages.has(page));
  return [...new Set(cited.map(({ page }) => placeLabel(mime, page)))].filter(Boolean);
}

function pageText(mime: string, page: number, chunks: SavedChunk[]) {
  const { label, blocks } = savedSection(mime, page, chunks);
  const text = blocks.flatMap((block) => {
    if (block.kind !== 'image') return [blockText(block)];
    return [...(block.by === 'rough' ? [misread] : []), ...block.blocks.map(blockText)];
  });
  return label ? [`## ${label}`, ...text] : text;
}

function blockText(block: TextBlock) {
  if (block.kind === 'heading') return heading(Math.min(block.level + 2, 6), block.text);
  return escape(block.text);
}

function heading(level: number, text: string) {
  const name = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return pageHeading.test(name) ? inline(text) : `${'#'.repeat(level)} ${inline(text)}`;
}

function inline(text: string) {
  return escape(text.replace(/\s+/g, ' ').trim());
}

function escape(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\\`*[\]<$~|#]|(?<!\w)_|_(?!\w)|(?<!\S)\^|%(?=%)|(?<=%)%|=(?==)|(?<==)=|&(?=#?\w+;)/g, '\\$&')
    .replace(/^[ \t]+/gm, (indent) => '\u00a0'.repeat(indent.replaceAll('\t', '    ').length))
    .replace(/^(\u00a0*(?:[-+]|\d+[.)]))[ \t]+/gm, '$1 ')
    .replace(/^(\u00a0*)(?=>|[-=]+[ \t]*$)/gm, '$1\\');
}
