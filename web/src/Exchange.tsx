import 'katex/dist/katex.min.css';
import { answerParts, checkedStatus, citedPassages, readStatus, type Message, type Passage } from './answers';
import { filePath, placeLabel } from './files';
import { formulaHtml } from './formula';

const coverageLabels = {
  full: 'Covered in files',
  partial: 'Partially covered in files',
  none: 'Not covered in files',
};

const unlinkedNotes = {
  full: '',
  partial: 'Some of this answer has no link to your files.',
  none: 'This answer has no links to your files.',
};

const coverageDots = {
  full: 'bg-accent',
  partial: 'border-2 border-accent',
  none: 'border-2 border-body',
};

type ExchangeProps = { courseId: string; message: Message; writing?: boolean };

export function Exchange({ courseId, message, writing = false }: ExchangeProps) {
  const cited = citedPassages(message);
  const citedFiles = [...new Set(cited.map(({ id }) => id))].map((id) =>
    cited.filter((passage) => passage.id === id),
  );
  const status = writing ? readStatus(message.answer) : checkedStatus(message);
  const { coverage, missing, text: answer } = status;
  const link = ({ id, page, ord }: Passage) => `#/courses/${courseId}/files/${id}/${page}/${ord}`;

  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="rounded-md bg-heading/7 px-4 py-3 text-lg whitespace-pre-wrap wrap-anywhere text-heading">
        {message.question}
      </h2>
      {coverage && (
        <div className="flex gap-2 text-sm wrap-anywhere">
          <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${coverageDots[coverage]}`} />
          <div className="min-w-0">
            <p>{coverageLabels[coverage]}</p>
            {(missing || (coverage !== 'full' && !writing)) && (
              <p>
                {missing
                  ? `${coverage === 'full' ? 'Except' : 'Not in your files'}: ${missing}`
                  : unlinkedNotes[coverage]}
              </p>
            )}
          </div>
        </div>
      )}
      <p className="leading-7 whitespace-pre-wrap wrap-anywhere text-heading">
        {answerParts(answer).map(({ text, math, numbers }, index) => {
          if (math) return <Formula key={index} tex={text} block={math === 'block'} answer={answer} />;
          const passages = cited.filter(({ number }) => numbers.includes(number));
          if (!passages.length) return text;
          return passages.map((passage) => (
            <a key={`${index}/${passage.number}`} href={link(passage)} className="text-accent hover:underline">
              [{passage.number}]
            </a>
          ));
        })}
      </p>
      {cited.length > 0 && (
        <ul className="grid gap-1 text-xs">
          {citedFiles.map(([file, ...others]) => (
            <li key={file.id} className="flex flex-wrap gap-x-2 gap-y-0.5">
              <span className="min-w-0 wrap-anywhere">{filePath(file)}</span>
              {[file, ...others].map((passage) => (
                <a key={passage.number} href={link(passage)} className="hover:text-heading hover:underline">
                  {`[${passage.number}] ${placeLabel(passage.mime, passage.page)}`.trim()}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Formula({ tex, block, answer }: { tex: string; block: boolean; answer: string }) {
  const html = formulaHtml(tex, block, answer);
  return (
    <span
      className={block ? 'block overflow-x-auto overflow-y-hidden' : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
