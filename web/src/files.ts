export const pdf = 'application/pdf';
export const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const pptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const xls = 'application/vnd.ms-excel';
export const csv = 'text/csv';

const maxFolderChars = 500;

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

export function folderTree<T extends { folder: string }>(files: T[], emptyFolders: string[] = []) {
  const top: Folder<T> = { name: '', folders: [], files: [] };
  const open = (path: string) => {
    let folder = top;
    for (const name of path.split('/').filter(Boolean)) {
      let inner = folder.folders.find((other) => other.name === name);
      if (!inner) {
        inner = { name, folders: [], files: [] };
        folder.folders.push(inner);
        folder.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      }
      folder = inner;
    }
    return folder;
  };
  emptyFolders.forEach(open);
  for (const file of files) open(file.folder).files.push(file);
  return top;
}

export function hasFiles(folder: Folder<unknown>): boolean {
  return folder.files.length > 0 || folder.folders.some(hasFiles);
}

export function folderPaths({ folders }: Folder<unknown>, parent = ''): string[] {
  return folders.flatMap((folder) => {
    const path = joinFolder(parent, folder.name);
    return [path, ...folderPaths(folder, path)];
  });
}

export function joinFolder(parent: string, name: string) {
  return parent ? `${parent}/${name}` : name;
}

export function cleanFolder(folder: string) {
  const names = folder
    .split(/[/\\]/)
    .map((name) => name.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (names.some((name) => name === '.' || name === '..')) throw new Error("That folder name can't be used");
  const path = names.join('/');
  if ([...path].length > maxFolderChars) throw new Error("That folder's path is too long");
  return path;
}

export function withoutFolder(folders: string[], removed: string) {
  const parent = removed.slice(0, Math.max(removed.lastIndexOf('/'), 0));
  const kept = folders.filter((folder) => folder !== removed && !folder.startsWith(`${removed}/`));
  return parent && !kept.includes(parent) ? [...kept, parent] : kept;
}
