export async function call(path, { method = "GET", body, query } = {}) {
  // API 前缀：面板以同源 iframe 挂在宿主 <routePrefix>/ 下，
  // 相对前缀让请求落到 <routePrefix>/api/...，不写死端口与绝对路径。
  const API_BASE = globalThis.__M10_CRM_API_BASE__ ?? "api";
  let url = API_BASE + path;
  if (query) {
    const qs = Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    if (qs) url += "?" + qs;
  }
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    throw new Error(`HTTP ${res.status} 非 JSON 响应`);
  }
  if (!res.ok || (payload && payload.code !== 0)) {
    const err = new Error((payload && payload.msg) || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = payload && payload.code;
    throw err;
  }
  return payload.data;
}

export const api = {
  get: (p, q) => call(p, { query: q }),
  post: (p, b) => call(p, { method: "POST", body: b ?? {} }),
  patch: (p, b) => call(p, { method: "PATCH", body: b ?? {} }),
  put: (p, b) => call(p, { method: "PUT", body: b ?? {} }),
  del: (p) => call(p, { method: "DELETE" }),
};

export function fmtFen(fen, digits = 1) {
  if (fen === null || fen === undefined) return "—";
  const en = localStorage.getItem("m10_crm_lang") === "en";
  return en
    ? (fen / 1e8).toFixed(digits) + "M"
    : (fen / 100 / 10000).toFixed(digits) + " 万";
}
