import { api, errorText } from './api';
import type { SavedChunk } from './blocks';
import type { CourseMap } from './concepts';
import { zipNotes } from './core';
import { exportedFiles, noteName, vaultNotes } from './obsidian';

export async function downloadVault(map: CourseMap) {
  const texts = await Promise.all(
    exportedFiles(map).map(async ({ id }) => {
      const { chunks } = await api<{ chunks: SavedChunk[] }>(`/api/sources/${id}/text`).catch((e) => {
        if (errorText(e) === 'Not found') return { chunks: [] };
        throw e;
      });
      return [id, chunks] as const;
    }),
  );
  const bytes = await zipNotes(vaultNotes(map, new Map(texts)));

  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  link.download = `${noteName(map.course)}.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
