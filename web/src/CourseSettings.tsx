import { Button, ErrorMessage, TextLink, Title } from './ui';

export type Side = 'left' | 'right';

export function CourseSettings({
  filesSide,
  onFilesSide,
  busy,
  error,
  onRename,
  onDelete,
}: {
  filesSide: Side;
  onFilesSide: (side: Side) => void;
  busy: boolean;
  error: string;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <Title>Settings</Title>
      <fieldset className="mt-4 grid gap-3">
        <legend className="mb-3 font-medium text-heading">Layout</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(['left', 'right'] as const).map((side) => (
            <label
              key={side}
              className="grid cursor-pointer gap-3 rounded-lg border border-line p-3 hover:border-body has-checked:border-heading has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <LayoutPicture filesSide={side} />
              <span className="flex items-center gap-2 text-heading">
                <input
                  type="radio"
                  name="filesSide"
                  className="accent-heading outline-none"
                  checked={filesSide === side}
                  onChange={() => onFilesSide(side)}
                />
                Files on the {side}
              </span>
            </label>
          ))}
        </div>
        <p className="text-sm">Chats and artifacts go on the other side. This is saved in this browser for all of your courses.</p>
      </fieldset>
      <section className="mt-6 grid gap-3">
        <h2 className="font-medium text-heading">Course</h2>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex gap-2">
          <div>
            <Button variant="secondary" disabled={busy} onClick={onRename}>Rename course</Button>
          </div>
          <div>
            <Button variant="secondary" disabled={busy} onClick={onDelete}>Delete course</Button>
          </div>
        </div>
      </section>
      <section className="mt-6 grid gap-3">
        <h2 className="font-medium text-heading">Account</h2>
        <TextLink href="#/account">Your account</TextLink>
      </section>
    </>
  );
}

function LayoutPicture({ filesSide }: { filesSide: Side }) {
  return (
    <span
      aria-hidden
      className={`flex h-24 gap-2 rounded-md bg-pane px-2 pt-2 ${filesSide === 'right' ? 'flex-row-reverse' : ''}`}
    >
      <span className="grid w-1/5 content-start gap-1.5 pt-1">
        <Line width="w-3/4" />
        <span className="grid gap-1.5 border-l border-body/40 pl-1.5">
          <Line width="w-full" />
          <Line width="w-2/3" />
        </span>
        <Line width="w-1/2" />
      </span>
      <span className="grid flex-1 content-start gap-1.5 rounded-t border border-b-0 border-line bg-page p-2">
        <span className="h-1.5 w-1/2 rounded-full bg-heading" />
        <Line width="w-full" />
        <Line width="w-5/6" />
      </span>
      <span className="grid w-1/5 content-start gap-1.5 pt-1">
        <Line width="w-full" />
        <Line width="w-full" />
        <Line width="w-full" />
      </span>
    </span>
  );
}

function Line({ width }: { width: string }) {
  return <span className={`h-1 rounded-full bg-body/40 ${width}`} />;
}
