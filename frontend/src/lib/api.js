const DEFAULT_TIMEOUT_MS = 15000;

async function request(path, options = {}) {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const isFormData = options.body instanceof FormData;
  const headers = {
    Accept: "application/json",
    ...(!isFormData && options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  try {
    const res = await fetch(path, {
      method: options.method || "GET",
      headers,
      body: isFormData
        ? options.body
        : options.body
          ? JSON.stringify(options.body)
          : undefined,
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `http_${res.status}`;
      try {
        const payload = await res.json();
        if (payload && payload.detail) {
          detail =
            typeof payload.detail === "string"
              ? payload.detail
              : JSON.stringify(payload.detail);
        }
      } catch {
        // ignore JSON parse failure
      }
      const err = new Error(detail);
      err.status = res.status;
      throw err;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return await res.json();
    }
    return await res.text();
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("timeout: local FastAPI endpoint unreachable");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request("/health", { timeoutMs: 5000 }),
  predict: (text, saveHistory = true, options = {}) =>
    request("/predict", {
      method: "POST",
      body: {
        text,
        save_history: saveHistory,
        explain: Boolean(options.explain),
        source: options.source === "ocr" ? "ocr" : "text",
      },
    }),
  extractImageText: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("/predict/image/extract", {
      method: "POST",
      body: fd,
      timeoutMs: 30000,
    });
  },
  predictImage: (file, { saveHistory = true, explain = false } = {}) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("save_history", String(Boolean(saveHistory)));
    fd.append("explain", String(Boolean(explain)));
    return request("/predict/image", {
      method: "POST",
      body: fd,
      timeoutMs: 30000,
    });
  },
  predictBatch: (messages, saveHistory = true) =>
    request("/predict/batch", {
      method: "POST",
      body: { messages, save_history: saveHistory },
      timeoutMs: 30000,
    }),
  explainRecord: (id) => request(`/explain/${encodeURIComponent(id)}`),
  shareExplainText: (id) =>
    request(`/explain/${encodeURIComponent(id)}/share-text`, {
      headers: { Accept: "text/plain" },
    }),
  listHistory: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.verdict && params.verdict !== "all") qs.set("verdict", params.verdict);
    if (params.source && params.source !== "all") qs.set("source", params.source);
    if (params.date_from) qs.set("date_from", params.date_from);
    if (params.date_to) qs.set("date_to", params.date_to);
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.offset) qs.set("offset", String(params.offset));
    const qStr = qs.toString();
    return request(`/history${qStr ? `?${qStr}` : ""}`);
  },
  getHistoryRecord: (id) => request(`/history/${encodeURIComponent(id)}`),
  deleteHistoryRecord: (id) =>
    request(`/history/${encodeURIComponent(id)}`, { method: "DELETE" }),
  bulkDeleteHistory: (ids) =>
    request("/history/bulk-delete", { method: "POST", body: { ids } }),
  clearHistory: () => request("/history", { method: "DELETE" }),
  historyExportUrl: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.verdict && params.verdict !== "all") qs.set("verdict", params.verdict);
    if (params.source && params.source !== "all") qs.set("source", params.source);
    if (params.date_from) qs.set("date_from", params.date_from);
    if (params.date_to) qs.set("date_to", params.date_to);
    const qStr = qs.toString();
    return `/history/export${qStr ? `?${qStr}` : ""}`;
  },
  analyticsSummary: () => request("/analytics/summary"),
  modelInfo: () => request("/model/info"),
  datasetsInfo: () => request("/datasets/info"),
  inspectLink: (url) => request("/links/inspect", { method: "POST", body: { url } }),
};
