export type Place = { page: number; ord: number };

export type Concept = {
  name: string;
  explanation: string;
  places: Place[];
  related: { name: string; how: string }[];
};

export type MapFile = {
  id: string;
  title: string;
  mime: string;
  ready: boolean;
  current: boolean;
  linked: boolean;
  cut: boolean;
  concepts: Concept[] | null;
};

export type ConceptRef = { id: string; name: string };

export type CourseMap = {
  course: string;
  files: MapFile[];
  same: ConceptRef[][];
  links: { from: ConceptRef; to: ConceptRef; how: string }[];
};

export type GraphConcept = {
  id: string;
  name: string;
  parts: { file: MapFile; explanation: string; places: Place[] }[];
};

export type GraphLink = { from: GraphConcept; to: GraphConcept; how: string };

export type ConceptGraph = { concepts: GraphConcept[]; links: GraphLink[] };

export function buildGraph({ files, same, links }: CourseMap): ConceptGraph {
  const found = new Map<string, GraphConcept>();
  for (const file of files) {
    for (const { name, explanation, places } of file.concepts ?? []) {
      const id = refKey({ id: file.id, name });
      found.set(id, { id, name, parts: [{ file, explanation, places }] });
    }
  }

  for (const group of same) {
    const [first, ...others] = new Set(group.flatMap((ref) => found.get(refKey(ref)) ?? []));
    for (const other of others) {
      first.parts.push(...other.parts);
      found.set(other.id, first);
    }
  }

  const joined = new Map<string, GraphLink>();
  const join = (from: ConceptRef, to: ConceptRef, how: string) => {
    const [a, b] = [found.get(refKey(from)), found.get(refKey(to))];
    if (!a || !b || a === b) return;
    const pair = JSON.stringify([a.id, b.id].sort());
    if (!joined.has(pair)) joined.set(pair, { from: a, to: b, how });
  };
  for (const { id, concepts } of files) {
    for (const { name, related } of concepts ?? []) {
      for (const other of related) join({ id, name }, { id, name: other.name }, other.how);
    }
  }
  for (const { from, to, how } of links) join(from, to, how);

  return { concepts: [...new Set(found.values())], links: [...joined.values()] };
}

export function connections({ links }: ConceptGraph, concept: GraphConcept) {
  return links.filter(({ from, to }) => from === concept || to === concept);
}

export function filesToRead({ files }: CourseMap) {
  return files.filter(({ ready, current }) => ready && !current);
}

export function needsLinks({ files }: CourseMap) {
  const mapped = files.filter(({ concepts }) => concepts?.length);
  return mapped.length > 1 && mapped.some(({ linked }) => !linked);
}

function refKey({ id, name }: ConceptRef) {
  return `${id}/${name}`;
}
