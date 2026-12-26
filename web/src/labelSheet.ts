export type Ink = { font: string; text: string; page: string };
export type LabelSheet = {
  image: HTMLCanvasElement;
  ratio: number;
  places: { left: number; top: number; width: number }[];
};

export const spriteHeight = 20;
const baseline = 15;
const padding = 2;
const halo = 3;

export function measureLabels(names: string[], font: string) {
  const context = document.createElement('canvas').getContext('2d')!;
  context.font = font;
  return names.map((name) => context.measureText(name).width);
}

export function writeLabel(
  context: CanvasRenderingContext2D,
  name: string,
  middle: number,
  top: number,
  { font, text, page }: Ink,
) {
  context.font = font;
  context.textAlign = 'center';
  context.lineJoin = 'round';
  context.lineWidth = halo;
  context.strokeStyle = page;
  context.fillStyle = text;
  context.strokeText(name, middle, top + baseline);
  context.fillText(name, middle, top + baseline);
}

export function drawSheet(names: string[], widths: number[], ink: Ink, ratio: number): LabelSheet {
  const across = Math.max(1000, ...widths.map((width) => width + 2 * padding + 1));
  let left = 0;
  let top = 0;
  const places = widths.map((labelWidth) => {
    const width = Math.ceil(labelWidth) + 2 * padding;
    if (left + width > across) {
      left = 0;
      top += spriteHeight;
    }
    const place = { left, top, width };
    left += width;
    return place;
  });

  const image = document.createElement('canvas');
  image.width = Math.ceil(across * ratio);
  image.height = Math.ceil((top + spriteHeight) * ratio);
  const context = image.getContext('2d')!;
  context.scale(ratio, ratio);
  places.forEach((place, i) => writeLabel(context, names[i], place.left + place.width / 2, place.top, ink));
  return { image, ratio, places };
}
