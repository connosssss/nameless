export const pdf = 'application/pdf';
export const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const pptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const xls = 'application/vnd.ms-excel';
export const csv = 'text/csv';

const mimes: Record<string, string> = {
  pdf,
  docx,
  pptx,
  xlsx,
  xls,
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain',
  md: 'text/markdown',
  csv,
};

export const accept = Object.keys(mimes).map((ending) => `.${ending}`).join(',');

export function hasWholePages(mime: string) {
  return mime === pdf || mime.startsWith('image/');
}

export function placeLabel(mime: string, page: number) {
  if (mime === pdf) return `Page ${page}`;
  return mime === pptx ? `Slide ${page}` : '';
}

export function fileMime(name: string) {
  const ending = name.split('.').pop()!.toLowerCase();
  if (Object.hasOwn(mimes, ending)) return mimes[ending];
  if (ending === 'doc' || ending === 'ppt') {
    throw new Error(`Old .${ending} files don't work. Save it as .${ending}x and add that`);
  }
  throw new Error('Add a PDF, Word, PowerPoint, Excel, image or text file');
}

export function fileTitle(name: string) {
  return name.replace(/\.[^.]+$/, '').trim().slice(0, 200) || name;
}

export function filePath({ folder, title }: { folder?: string; title: string }) {
  return folder ? `${folder}/${title}` : title;
}

export type Folder<T> = { name: string; folders: Folder<T>[]; files: T[] };

export function folderTree<T extends { folder: string }>(files: T[]) {
  const top: Folder<T> = { name: '', folders: [], files: [] };
  for (const file of files) {
    let folder = top;
    for (const name of file.folder.split('/').filter(Boolean)) {
      let inner = folder.folders.find((other) => other.name === name);
      if (!inner) {
        inner = { name, folders: [], files: [] };
        folder.folders.push(inner);
        folder.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      }
      folder = inner;
    }
    folder.files.push(file);
  }
  return top;
}
