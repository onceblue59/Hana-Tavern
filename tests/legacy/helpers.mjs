// Legacy test helpers — wraps /api/* routes for V1 api tests.

import { Hono } from "hono";
import registerApiRoutes from "../../routes/legacy-api/index.js";
import { ensureStore, resetPaths } from "../../lib/store.js";

// Re-export common helpers from root so legacy tests import from one place.
export {
  createTestCtx,
  withMockFetch,
  setupCharacterAndChat,
  withTempSettings,
  readJson
} from "../helpers.mjs";

// Legacy-only: create a Hono app that registers /api/* routes.
export async function createTestApp() {
  resetPaths();
  const { createTestCtx } = await import("../helpers.mjs");
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const app = new Hono();
  registerApiRoutes(app, ctx);
  return { app, ctx };
}
