import { ensureStore, readState, writeState } from "./lib/store.js";

export let sampleText = null;

export async function onload(ctx = {}) {
  const t0 = performance.now();
  const hasSample = typeof ctx.sampleText === "function";
  ctx.log?.info?.(`[tavern] onload sampleText=${hasSample} keys=${Object.keys(ctx||{}).join(",")}`);
  if (hasSample) {
    sampleText = ctx.sampleText;
  }
  const t1 = performance.now();
  await ensureStore(ctx);
  const t2 = performance.now();
  const state = await readState(ctx);
  const t3 = performance.now();
  await writeState({
    ...state,
    pluginLoadedAt: new Date().toISOString()
  }, ctx);
  const t4 = performance.now();
  ctx.log?.info?.(`[tavern] onload timing: setup=${(t1-t0).toFixed(1)}ms ensureStore=${(t2-t1).toFixed(1)}ms readState=${(t3-t2).toFixed(1)}ms writeState=${(t4-t3).toFixed(1)}ms total=${(t4-t0).toFixed(1)}ms`);
}

export async function onunload(ctx = {}) {
  const state = await readState(ctx);
  await writeState({
    ...state,
    pluginUnloadedAt: new Date().toISOString()
  }, ctx);
}

export class HanaTavernPlugin {
  static async onload(ctx = {}) {
    return onload(ctx);
  }

  static async onunload(ctx = {}) {
    return onunload(ctx);
  }

  async onload() {
    return onload(this.ctx || {});
  }

  async onunload() {
    return onunload(this.ctx || {});
  }
}

export default HanaTavernPlugin;
