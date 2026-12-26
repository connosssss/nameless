import { useState, type KeyboardEvent } from 'react';
import { defaultSettings, type Settings } from './graphView';
import { Button, IconButton } from './ui';

type Slider = { key: keyof Settings; label: string; min: number; max: number };

const sections: { title: string; sliders: Slider[] }[] = [
  {
    title: 'Display',
    sliders: [
      { key: 'dotSize', label: 'Dot size', min: 0.3, max: 3 },
      { key: 'lineWidth', label: 'Line thickness', min: 0.3, max: 5 },
      { key: 'textFade', label: 'Hide names of small dots', min: 0, max: 20 },
    ],
  },
  {
    title: 'Forces',
    sliders: [
      { key: 'center', label: 'Center force', min: 0, max: 4 },
      { key: 'repel', label: 'Repel force', min: 0, max: 4 },
      { key: 'link', label: 'Link force', min: 0, max: 2 },
      { key: 'distance', label: 'Link distance', min: 0.2, max: 4 },
    ],
  },
];

export function GraphSettings({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  function close(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !isOpen) return;
    event.stopPropagation();
    setIsOpen(false);
  }

  return (
    <div
      className="pointer-events-none absolute inset-y-3 right-3 flex flex-col items-end gap-1 *:pointer-events-auto"
      onKeyDown={close}
    >
      <div className="rounded-md bg-page">
        <IconButton
          icon="settings"
          label="Graph settings"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        />
      </div>
      {isOpen && (
        <div
          role="group"
          aria-label="Graph settings"
          className="grid min-h-0 w-60 gap-4 overflow-y-auto rounded-md border border-line bg-page p-3 text-sm shadow-lg"
        >
          {sections.map(({ title, sliders }) => (
            <section key={title} className="grid gap-2.5">
              <h2 className="font-medium text-heading">{title}</h2>
              {sliders.map(({ key, label, min, max }) => (
                <label key={key} className="grid gap-1">
                  {label}
                  <input
                    type="range"
                    className="w-full cursor-pointer accent-accent"
                    min={min}
                    max={max}
                    step={0.1}
                    value={settings[key]}
                    onChange={(event) => onChange({ ...settings, [key]: event.target.valueAsNumber })}
                  />
                </label>
              ))}
            </section>
          ))}
          <Button variant="secondary" onClick={() => onChange(defaultSettings)}>
            Reset to defaults
          </Button>
        </div>
      )}
    </div>
  );
}
