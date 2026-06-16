// settings-api.js — model/test/refresh endpoints
import { readSettings, writeSettings } from "../../lib/store.js";
import { field } from "../actions/utils.js";
import { ApiError } from "../../lib/errors.js";

export default function registerSettingsApi(app, ctx = {}) {

  // Model connection test endpoint used by settings-ui.
  app.post("/api/test-model", async (c) => {
    try {
      const body = await c.req.parseBody();
      const settings = await readSettings(ctx);
      const baseUrl = field(body, "baseUrl") || settings.baseUrl;
      const apiKey = field(body, "apiKey") || settings.apiKey;
      if (!baseUrl) throw new ApiError("请先填写 Base URL 并点击「保存Key」。", 400);
      const testUrl = new URL("models", baseUrl.replace(/\/?$/, "/"));
      const headers = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;
      const res = await fetch(testUrl, { method: "GET", headers });
      if (!res.ok) {
        const detail = await res.text().catch(() => res.statusText);
        throw new ApiError(`连接失败 ${res.status}: ${detail.slice(0, 120)}`, 502);
      }
      return c.json({ ok: true, message: "连接成功。" });
    } catch (error) {
      c.status(error?.status || 500);
      return c.json({ ok: false, error: error?.message || String(error) });
    }
  });

  // Model list refresh endpoint used by settings-ui.
  app.post("/api/refresh-models", async (c) => {
    try {
      const body = await c.req.parseBody();
      const settings = await readSettings(ctx);
      const baseUrl = field(body, "baseUrl") || settings.baseUrl;
      const apiKey = field(body, "apiKey") || settings.apiKey;
      if (!baseUrl) throw new ApiError("请先填写 Base URL 并点击「保存Key」。", 400);
      const listUrl = new URL("models", baseUrl.replace(/\/?$/, "/"));
      const headers = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;
      const res = await fetch(listUrl, { method: "GET", headers });
      if (!res.ok) {
        const detail = await res.text().catch(() => res.statusText);
        throw new ApiError(`获取模型列表失败 ${res.status}: ${detail.slice(0, 120)}`, 502);
      }
      const data = await res.json();
      const models = (data.data || data.models || []).map(m => ({
        id: m.id || m.name || String(m),
        name: m.name || m.id || String(m)
      }));
      await writeSettings({
        ...settings,
        baseUrl,
        apiKey: apiKey || settings.apiKey,
        availableModels: models
      }, ctx);
      return c.json({ ok: true, data: { models, text: `已获取 ${models.length} 个模型。` } });
    } catch (error) {
      c.status(error?.status || 500);
      return c.json({ ok: false, error: error?.message || String(error) });
    }
  });

}
