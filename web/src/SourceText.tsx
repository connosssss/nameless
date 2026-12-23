import { useEffect, useState } from 'react';
import { isUnclear, type ImageBlock } from './blocks';
import type { TextBlock } from './core';
import { FileText, type View } from './fileText';
import { prepareMeanings } from './meanings';
import { Button, Card, ErrorMessage, TextLink, Title } from './ui';

export type Found = { page: number; ord: number };

const readers = {
  tesseract: 'Read by Tesseract',
  rough: 'Read by Tesseract, which was not sure. Check it for mistakes',
  llm: 'Read by an LLM',
};

export default function SourceText({
  courseId,
  sourceId,
  found,
}: {
  courseId: string;
  sourceId: string;
  found?: Found;
}) {
  const [state, setState] = useState<{ file: FileText; view: View }>();

  useEffect(() => {
    const stop = new AbortController();
    const file = new FileText(sourceId, stop.signal, (file, view) => setState({ file, view }));
    void file.load();
    return () => stop.abort();
  }, [sourceId]);

  const isSaved = state?.view.saved;
  useEffect(() => {
    if (isSaved) void prepareMeanings(courseId);
  }, [courseId, isSaved]);

  const loaded = state?.view.sections !== undefined;
  useEffect(() => {
    if (!loaded) return;
    const block = document.querySelector('[data-found]');
    if (block) block.scrollIntoView({ block: 'center' });
    else document.querySelector(`[data-page="${found?.page}"]`)?.scrollIntoView();
  }, [loaded, found?.page, found?.ord]);

  if (!state) return <Card wide>Loading…</Card>;
  const { file, view } = state;
  const { title, sections, wholePages, saved, error } = view;

  return (
    <Card wide>
      <TextLink href={`#/courses/${courseId}`}>Back to the course</TextLink>
      {title && <Title>{title}</Title>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!error && <p role="status">{statusText(view)}</p>}
      {sections?.map((section, page) => {
        const isFound = (block: TextBlock) => found?.page === page + 1 && found.ord === block.ord;
        return (
          <section key={page} data-page={page + 1} className="grid gap-3 border-t border-line pt-4">
            {section.label && <span className="text-sm">{section.label}</span>}
            {section.blocks.length === 0 && <p>No text here.</p>}
            {section.blocks.map((block, index) =>
              block.kind === 'image' ? (
                <ImageText
                  key={index}
                  image={block}
                  wholePage={wholePages}
                  isFound={isFound}
                  onAskLlm={() => void file.askLlm(page, index)}
                />
              ) : (
                <Text key={index} block={block} found={isFound(block)} />
              ),
            )}
            {section.note && <ErrorMessage>{section.note}</ErrorMessage>}
            {wholePages && section.blocks.every((block) => block.kind !== 'image') && (
              <Button variant="link" onClick={() => void file.askLlm(page)}>
                Read this page with an LLM instead
              </Button>
            )}
          </section>
        );
      })}
      {saved && !wholePages && sections?.some(({ blocks }) => blocks.some(isUnclear)) && (
        <Button onClick={() => void file.askLlmForUnclear()}>
          Read unclear pictures and diagrams with an LLM
        </Button>
      )}
      {saved && (
        <Button variant="secondary" onClick={() => void file.readAgain()}>
          Read the whole file again
        </Button>
      )}
    </Card>
  );
}

function statusText({ sections, saved }: View) {
  if (saved) return 'Saved and searchable';
  if (!sections) return 'Reading the file…';
  const images = sections.flatMap(({ blocks }) => blocks.filter((block) => block.kind === 'image'));
  const done = images.filter((image) => image.state === 'done').length;
  return done < images.length
    ? `Reading images… ${done} of ${images.length} done. Keep this page open`
    : 'Saving…';
}

function ImageText({
  image,
  wholePage,
  isFound,
  onAskLlm,
}: {
  image: ImageBlock;
  wholePage: boolean;
  isFound: (block: TextBlock) => boolean;
  onAskLlm: () => void;
}) {
  if (image.state === 'waiting') return <p>Waiting to be read…</p>;
  if (image.state === 'done' && !image.blocks.length && !image.note && !wholePage) return null;
  const canAskLlm = image.by !== 'llm' && (wholePage || image.name.includes('/'));

  return (
    <div className="grid gap-3">
      {image.blocks.map((block, index) => (
        <Text key={index} block={block} found={isFound(block)} />
      ))}
      {image.state === 'reading' && <p>Reading this image…</p>}
      {image.state === 'done' && (
        <>
          {!image.blocks.length && !image.note && <p>No text here.</p>}
          {image.note && <ErrorMessage>{image.note}</ErrorMessage>}
          {image.by && <span className="text-sm">{readers[image.by]}</span>}
          {canAskLlm && (
            <Button variant="link" onClick={onAskLlm}>Read with an LLM instead</Button>
          )}
        </>
      )}
    </div>
  );
}

function Text({ block, found }: { block: TextBlock; found: boolean }) {
  const props = found ? { 'data-found': true } : {};
  const mark = found ? 'border-l-2 border-heading pl-3' : '';

  if (block.kind === 'heading') {
    return (
      <p
        role="heading"
        aria-level={Math.min(block.level + 1, 6)}
        className={`wrap-anywhere font-medium text-heading ${mark} ${block.level === 1 ? 'text-xl' : 'text-lg'}`}
        {...props}
      >
        {block.text}
      </p>
    );
  }
  return (
    <p className={`whitespace-pre-wrap wrap-anywhere text-heading ${mark}`} {...props}>
      {block.text}
    </p>
  );
}
