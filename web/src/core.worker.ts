import init, * as core from './wasm/notebook_wasm';

const ready = init();

self.onmessage = async ({ data: { id, name, input } }) => {
  try {
    await ready;
    const read = core[name as keyof typeof core] as (input: unknown) => unknown;
    self.postMessage({ id, result: read(input) });
  } catch (e) {
    if (!(e instanceof Error) || e.constructor !== Error) return reportError(e);
    self.postMessage({ id, error: e.message });
  }
};
