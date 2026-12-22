import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { waitingImage, type Section } from './blocks';
import { readDocx, readPdf, readPlain, readPptx, readSheet, type PdfPage, type TextBlock } from './core';
import { csv, docx, pdf, pptx, xls, xlsx } from './files';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type OpenDocument = {
  sections: Section[];
  picture: (name: string) => Promise<HTMLCanvasElement | null>;
  close: () => void;
};

const longSide = 2200;
const smallestPicture = 20_000;
const pictureShare = 0.1;
const hiddenAnnotation = 2;

export async function openDocument(file: Blob, mime: string): Promise<OpenDocument> {
  if (mime === pdf) return openPdf(await file.arrayBuffer());

  if (mime.startsWith('image/')) {
    const canvas = await drawPicture(file, 0);
    if (!canvas) throw new Error("This image couldn't be opened");
    return {
      sections: [{ label: '', blocks: [waitingImage('1')] }],
      picture: async () => canvas,
      close: () => {},
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (mime === docx || mime === pptx) {
    const { sections, images } = await (mime === docx ? readDocx : readPptx)(bytes);
    const pictures = new Map(images.map(({ name, data }) => [name, new Blob([data])]));
    return {
      ...textOnly(
        sections.map(({ label, blocks }) => ({
          label,
          blocks: blocks.map((block) => (block.kind === 'image' ? waitingImage(block.name) : block)),
        })),
      ),
      picture: async (name) => drawPicture(pictures.get(name), smallestPicture),
    };
  }

  if (mime === xlsx || mime === xls) return textOnly((await readSheet(bytes)) as Section[]);

  const text = decode(bytes).replace(/\r\n?/g, '\n');
  const blocks: TextBlock[] = mime === csv ? [{ kind: 'text', text }] : await readPlain(text);
  return textOnly([{ label: '', blocks }]);
}

function textOnly(sections: Section[]): OpenDocument {
  return { sections, picture: async () => null, close: () => {} };
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

async function openPdf(data: ArrayBuffer): Promise<OpenDocument> {
  const task = pdfjs.getDocument({
    data,
    cMapUrl: '/pdfjs/cmaps/',
    iccUrl: '/pdfjs/iccs/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
  });

  try {
    const file = await task.promise;
    const pages: PdfPage[] = [];
    for (let number = 1; number <= file.numPages; number++) {
      pages.push(await pageText(await file.getPage(number)));
    }

    const sections: Section[] = [];
    for (const [index, section] of (await readPdf(pages)).entries()) {
      const page = await file.getPage(index + 1);
      const typed = [...(section.blocks as TextBlock[]), ...(await annotationText(page))];
      const text = typed.map((block) => block.text).join('');
      const blocks = (await isImage(page, text)) ? [waitingImage(String(index + 1))] : typed;
      sections.push({ label: section.label, blocks });
      page.cleanup();
    }

    return {
      sections,
      picture: async (name) => drawPage(await file.getPage(Number(name))),
      close: () => void task.destroy(),
    };
  } catch (e) {
    void task.destroy();
    if (e instanceof pdfjs.PasswordException) throw new Error('This PDF has a password');
    if (e instanceof pdfjs.InvalidPDFException) throw new Error('This PDF is damaged');
    throw e;
  }
}

async function pageText(page: pdfjs.PDFPageProxy): Promise<PdfPage> {
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();

  return {
    height: viewport.height,
    items: items.flatMap((item) => {
      if (!('str' in item)) return [];
      const [a, b, c, d, x, y] = pdfjs.Util.transform(viewport.transform, item.transform);
      return [
        {
          text: item.str,
          x,
          y,
          width: item.width * page.userUnit,
          size: Math.hypot(c, d),
          angle: Math.atan2(b, a),
        },
      ];
    }),
  };
}

async function annotationText(page: pdfjs.PDFPageProxy): Promise<TextBlock[]> {
  const annotations = await page.getAnnotations();
  return annotations.flatMap(({ textContent, annotationFlags }) => {
    const text = textContent?.join('\n').trim();
    return text && !(annotationFlags & hiddenAnnotation) ? [{ kind: 'text' as const, text }] : [];
  });
}

async function isImage(page: pdfjs.PDFPageProxy, text: string) {
  const length = text.replace(/\s/g, '').length;
  const unreadable = text.match(/[\ufffd\ue000-\uf8ff]/g)?.length ?? 0;
  if (unreadable > length * 0.2) return true;
  if (length >= 200) return false;

  const operators = await page.getOperatorList();
  const [left, bottom, right, top] = page.view;
  const covered = pictureArea(operators) / ((right - left) * (top - bottom));
  if (length) return covered > pictureShare;
  return covered > 0 || operators.fnArray.includes(pdfjs.OPS.constructPath);
}

function pictureArea({ fnArray, argsArray }: { fnArray: number[]; argsArray: unknown[] }) {
  const { OPS } = pdfjs;
  const saved: number[] = [];
  let scale = 1;
  let area = 0;

  for (const [index, operator] of fnArray.entries()) {
    const args = argsArray[index] as number[];
    let matrix: number[] | null = null;
    switch (operator) {
      case OPS.save:
        saved.push(scale);
        break;
      case OPS.paintFormXObjectBegin:
        saved.push(scale);
        matrix = (args as unknown as [number[] | null])[0];
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        scale = saved.pop() ?? 1;
        break;
      case OPS.transform:
        matrix = args;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        area += scale;
        break;
      case OPS.paintInlineImageXObjectGroup:
      case OPS.paintImageMaskXObjectGroup:
      case OPS.paintImageXObjectRepeat:
      case OPS.paintImageMaskXObjectRepeat:
        return Infinity;
    }
    if (matrix) scale *= Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]);
  }
  return area;
}

async function drawPage(page: pdfjs.PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longSide / Math.max(width, height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, intent: 'print' }).promise;
  return canvas;
}

async function drawPicture(file: Blob | undefined, smallest: number) {
  const image = file && (await createImageBitmap(file).catch(() => null));
  if (!image || image.width * image.height < smallest) return null;

  const scale = Math.min(2, longSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
}
