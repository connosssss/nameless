import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { api, errorText } from './api';
import {
  accept,
  cleanFolder,
  folderPaths,
  folderTree,
  hasFiles,
  joinFolder,
  withoutFolder,
  type Folder,
} from './files';
import { prepareMeanings } from './meanings';
import { Search } from './Search';
import { Button, ErrorMessage, Icon, IconButton, PaneHeader } from './ui';
import { useUploads } from './uploads';

export type Source = {
  id: string;
  folder: string;
  title: string;
  bytes: number;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
  error: string | null;
  withoutMeaning: number;
};

const dragType = 'application/x-course-file';

export function Sources({
  courseId,
  sources,
  loadError,
  openId,
  onChanged,
  onDeleted,
}: {
  courseId: string;
  sources?: Source[];
  loadError: string;
  openId?: string;
  onChanged: () => Promise<void>;
  onDeleted: (id: string) => void;
}) {
  const [meaningFailed, setMeaningFailed] = useState(false);
  const [typed, setTyped] = useState('');
  const [emptyFolders, setEmptyFolders] = useState(() => savedFolders(courseId));
  const [namingIn, setNamingIn] = useState<string>();
  const [dropFolder, setDropFolder] = useState<string>();
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const pickFolder = useRef('');
  const uploads = useUploads(courseId, onChanged);

  useEffect(() => {
    if (!sources?.some(needsMeaning)) return;
    let ignore = false;
    void prepareMeanings(courseId).then((done) => {
      if (ignore) return;
      setMeaningFailed(!done);
      if (done) onChanged().catch(() => {});
    });

    return () => {
      ignore = true;
    };
  }, [courseId, sources, onChanged]);

  useEffect(() => {
    const stayHere = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', stayHere);
    window.addEventListener('drop', stayHere);
    return () => {
      window.removeEventListener('dragover', stayHere);
      window.removeEventListener('drop', stayHere);
    };
  }, []);

  const tree = folderTree(sources ?? [], emptyFolders);
  const folders = folderPaths(tree);

  function saveFolders(folders: string[]) {
    localStorage.setItem(foldersKey(courseId), JSON.stringify(folders));
    setEmptyFolders(folders);
  }

  function keepFolder(folder: string) {
    if (folder && !emptyFolders.includes(folder)) saveFolders([...emptyFolders, folder]);
  }

  function makeFolder(parent: string, name: string) {
    const folder = cleanFolder(joinFolder(parent, name));
    if (folder === parent) return;
    if (folders.includes(folder)) throw new Error("There's already a folder with that name");
    keepFolder(folder);
  }

  function pickFiles(folder: string) {
    pickFolder.current = folder;
    picker.current!.click();
  }

  async function moveFile(id: string, folder: string) {
    const source = sources?.find((source) => source.id === id);
    if (!source || source.folder === folder) return;
    setError('');

    try {
      await api(`/api/sources/${id}`, 'PATCH', { folder });
      keepFolder(source.folder);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  }

  function dragOver(event: DragEvent, folder: string) {
    const { types } = event.dataTransfer;
    if (!types.includes('Files') && !types.includes(dragType)) return;
    event.preventDefault();
    event.stopPropagation();
    setDropFolder(folder);
  }

  function drop(event: DragEvent, folder: string) {
    event.preventDefault();
    event.stopPropagation();
    setDropFolder(undefined);
    const id = event.dataTransfer.getData(dragType);
    if (id) void moveFile(id, folder);
    else uploads.add([...event.dataTransfer.files], folder);
  }

  const actions: FolderActions = {
    dropFolder,
    namingIn,
    onAdd: pickFiles,
    onNaming: setNamingIn,
    onMake: makeFolder,
    onRemove: (folder) => saveFolders(withoutFolder(emptyFolders, folder)),
    onDragOver: dragOver,
    onDrop: drop,
  };
  const message = error || loadError;

  return (
    <div
      className={`min-h-full rounded-md ${dropFolder === '' ? 'bg-accent/10' : ''}`}
      onDragOver={(event) => dragOver(event, '')}
      onDrop={(event) => drop(event, '')}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropFolder(undefined);
      }}
      onDragEnd={() => setDropFolder(undefined)}
    >
      <PaneHeader title="Files">
        {sources && (
          <div className="flex">
            <IconButton
              icon="newFolder"
              label="New folder"
              onClick={() => {
                setTyped('');
                setNamingIn('');
              }}
            />
            <IconButton icon="add" label="Add files" onClick={() => pickFiles('')} />
          </div>
        )}
      </PaneHeader>
      <input
        ref={picker}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(event) => {
          uploads.add([...(event.target.files ?? [])], pickFolder.current);
          event.target.value = '';
        }}
      />
      <div className="px-2 *:pb-3">
        {message && <ErrorMessage>{message}</ErrorMessage>}
        {uploads.errors.map((error, index) => <ErrorMessage key={index}>{error}</ErrorMessage>)}
        <p role="status" className="wrap-anywhere empty:hidden">{uploads.status}</p>
      </div>
      {!sources && !loadError && <p className="px-2 py-1">Loading files…</p>}
      {sources && sources.length > 0 && (
        <Search courseId={courseId} typed={typed} onTyped={setTyped} />
      )}
      {sources && (
        <div className="pt-2" hidden={sources.length > 0 && typed.trim() !== ''}>
          {sources.length === 0 && !uploads.status && (
            <div className="grid gap-3 px-2 pb-3">
              <p>Add your notes, slides and exams to ask about them. You can also drop them here.</p>
              <Button variant="secondary" onClick={() => pickFiles('')}>Add files</Button>
            </div>
          )}
          <FolderFiles
            folder={tree}
            path=""
            actions={actions}
            item={(source) => (
              <SourceItem
                key={source.id}
                courseId={courseId}
                source={source}
                folders={folders}
                meaningFailed={meaningFailed}
                isWaiting={uploads.waiting.includes(source.id)}
                isOpen={source.id === openId}
                onChanged={onChanged}
                onLeftFolder={() => keepFolder(source.folder)}
                onDeleted={() => onDeleted(source.id)}
              />
            )}
          />
        </div>
      )}
    </div>
  );
}

type FolderActions = {
  dropFolder?: string;
  namingIn?: string;
  onAdd: (folder: string) => void;
  onNaming: (parent?: string) => void;
  onMake: (parent: string, name: string) => void;
  onRemove: (folder: string) => void;
  onDragOver: (event: DragEvent, folder: string) => void;
  onDrop: (event: DragEvent, folder: string) => void;
};

type FolderProps = {
  folder: Folder<Source>;
  path: string;
  actions: FolderActions;
  item: (source: Source) => ReactNode;
};

function FolderFiles({ folder: { folders, files }, path, actions, item }: FolderProps) {
  return (
    <ul>
      {actions.namingIn === path && (
        <li>
          <NewFolder
            onMake={(name) => actions.onMake(path, name)}
            onClose={() => actions.onNaming(undefined)}
          />
        </li>
      )}
      {folders.map((folder) => (
        <FolderItem
          key={folder.name}
          folder={folder}
          path={joinFolder(path, folder.name)}
          actions={actions}
          item={item}
        />
      ))}
      {files.map(item)}
    </ul>
  );
}

function FolderItem({ folder, path, actions, item }: FolderProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [showsActions, setShowsActions] = useState(false);
  const isEmpty = !hasFiles(folder);

  return (
    <li
      className={`rounded-md ${actions.dropFolder === path ? 'bg-accent/10' : ''}`}
      onDragOver={(event) => actions.onDragOver(event, path)}
      onDrop={(event) => {
        setIsOpen(true);
        actions.onDrop(event, path);
      }}
    >
      <div className="group flex items-start rounded-md hover:bg-heading/5">
        <button
          type="button"
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-1 rounded-md py-1.5 pl-0.5 text-left font-medium text-heading"
          onClick={() => setIsOpen(!isOpen)}
        >
          <span className={`mt-px text-body ${isOpen ? 'rotate-90' : ''}`}>
            <Icon name="folder" />
          </span>
          <span className="min-w-0 wrap-anywhere">{folder.name}</span>
        </button>
        <RowButtons isShown={showsActions}>
          <IconButton
            icon="add"
            size="small"
            label={`Add files to ${folder.name}`}
            onClick={() => {
              setIsOpen(true);
              actions.onAdd(path);
            }}
          />
          <IconButton
            icon="more"
            size="small"
            label={`Options for ${folder.name}`}
            aria-expanded={showsActions}
            onClick={() => setShowsActions(!showsActions)}
          />
        </RowButtons>
      </div>
      {showsActions && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 pt-0.5 pb-2">
          <Action
            onClick={() => {
              setShowsActions(false);
              setIsOpen(true);
              actions.onNaming(path);
            }}
          >
            New folder inside
          </Action>
          {isEmpty && <Action onClick={() => actions.onRemove(path)}>Remove</Action>}
        </div>
      )}
      <div className="ml-2.5 border-l border-line pl-1.5" hidden={!isOpen}>
        {isEmpty && !folder.folders.length && actions.namingIn !== path && (
          <p className="px-2 py-1.5 text-xs">No files yet.</p>
        )}
        <FolderFiles folder={folder} path={path} actions={actions} item={item} />
      </div>
    </li>
  );
}

function NewFolder({ onMake, onClose }: { onMake: (name: string) => void; onClose: () => void }) {
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      onMake(new FormData(event.currentTarget).get('name') as string);
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <form className="grid gap-1 p-1" onSubmit={submit}>
      <input
        name="name"
        aria-label="Folder name"
        placeholder="Folder name"
        className="min-w-0 rounded-md border border-line bg-page px-2 py-1 text-heading placeholder:text-body"
        maxLength={200}
        autoComplete="off"
        autoFocus
        onBlur={(event) => !event.target.value.trim() && onClose()}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          onClose();
        }}
      />
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </form>
  );
}

function RowButtons({ isShown, children }: { isShown: boolean; children: ReactNode }) {
  return (
    <div
      className={`flex pt-0.5 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 ${isShown ? '' : 'opacity-0'}`}
    >
      {children}
    </div>
  );
}

function SourceItem({
  courseId,
  source,
  folders,
  meaningFailed,
  isWaiting,
  isOpen,
  onChanged,
  onLeftFolder,
  onDeleted,
}: {
  courseId: string;
  source: Source;
  folders: string[];
  meaningFailed: boolean;
  isWaiting: boolean;
  isOpen: boolean;
  onChanged: () => Promise<void>;
  onLeftFolder: () => void;
  onDeleted: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [showsActions, setShowsActions] = useState(false);

  async function open() {
    const tab = window.open('', '_blank');
    setError('');

    try {
      const { url } = await api<{ url: string }>(`/api/sources/${source.id}/file`);
      if (!tab) throw new Error('Allow pop-ups for this site to open files');
      tab.opener = null;
      tab.location.href = url;
    } catch (e) {
      tab?.close();
      setError(errorText(e));
    }
  }

  function rename() {
    const title = window.prompt('New name', source.title);
    if (title !== null) void change({ title });
  }

  function move(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change({ folder: new FormData(event.currentTarget).get('folder') as string });
  }

  async function change(changes: { title: string } | { folder: string }) {
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'PATCH', changes);
      setMoving(false);
      if ('folder' in changes) onLeftFolder();
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${source.title}? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'DELETE');
      onLeftFolder();
      onDeleted();
      await onChanged();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const canRead = source.status !== 'uploading' && !isWaiting;
  const status = isWaiting ? 'Waiting to be read. Keep this page open' : statusText(source, meaningFailed);
  const needsAttention = isWaiting || source.status !== 'ready';
  const destinations = ['', ...folders].filter((folder) => folder !== source.folder);
  const nameStyle = 'min-w-0 flex-1 rounded-md px-2 py-1.5 wrap-anywhere';

  return (
    <li>
      <div
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(dragType, source.id);
          event.dataTransfer.effectAllowed = 'move';
        }}
        className={`group flex items-start rounded-md ${isOpen ? 'bg-heading/8 text-heading' : 'hover:bg-heading/5'}`}
      >
        {canRead ? (
          <a
            href={`#/courses/${courseId}/files/${source.id}`}
            draggable={false}
            aria-current={isOpen ? 'page' : undefined}
            className={`${nameStyle} hover:text-heading`}
          >
            {source.title}
          </a>
        ) : (
          <span className={nameStyle}>{source.title}</span>
        )}
        <RowButtons isShown={showsActions}>
          <IconButton
            icon="more"
            size="small"
            label={`Options for ${source.title}`}
            aria-expanded={showsActions}
            onClick={() => {
              setShowsActions(!showsActions);
              setMoving(false);
            }}
          />
        </RowButtons>
      </div>
      {needsAttention && !showsActions && <p className="px-2 pb-1.5 text-xs wrap-anywhere">{status}</p>}
      {error && (
        <div className="px-2 pb-1.5">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
      )}
      {showsActions && (
        <div className="grid gap-2 px-2 pt-0.5 pb-3">
          <p className="text-xs wrap-anywhere">{formatSize(source.bytes)}, {lowerFirst(status)}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {source.status !== 'uploading' && <Action onClick={open}>Open original</Action>}
            <Action disabled={busy} onClick={rename}>Rename</Action>
            <Action disabled={busy} aria-expanded={moving} onClick={() => setMoving(!moving)}>Move</Action>
            <Action disabled={busy} onClick={remove}>Delete</Action>
          </div>
          {moving && destinations.length === 0 && <p>Make a folder first, then move this file into it.</p>}
          {moving && destinations.length > 0 && (
            <form className="grid gap-2 pt-1" onSubmit={move}>
              <label className="grid gap-1">
                Move to
                <select
                  name="folder"
                  className="w-full rounded-md border border-line bg-page px-2 py-1.5 text-heading"
                  autoFocus
                >
                  {destinations.map((folder) => (
                    <option key={folder} value={folder}>{folder || 'No folder'}</option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={busy}>Move file</Button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

function Action(props: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className="cursor-pointer text-heading underline decoration-line underline-offset-4 hover:decoration-heading disabled:cursor-default"
      {...props}
    />
  );
}

function foldersKey(courseId: string) {
  return `folders/${courseId}`;
}

function savedFolders(courseId: string): string[] {
  return JSON.parse(localStorage.getItem(foldersKey(courseId)) ?? '[]');
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function lowerFirst(text: string) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function needsMeaning({ status, withoutMeaning }: Source) {
  return status === 'ready' && withoutMeaning > 0;
}

function statusText(source: Source, meaningFailed: boolean) {
  const { status, error } = source;
  if (status === 'uploading') return 'Upload not finished, choose the file again';
  if (status === 'failed') return `${error} · Choose the file again to retry`;
  if (status !== 'ready') return 'Not finished reading, open it to finish';
  if (!needsMeaning(source)) return 'Searchable';
  return meaningFailed
    ? "Searchable by words only. Search by meaning isn't ready, reload to try again"
    : 'Searchable by words. Getting search by meaning ready…';
}
