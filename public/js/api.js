// Thin fetch wrapper for the JSON API. Throws ApiError with the server's message.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.field = body?.field;
  }
}

async function request(method, url, data) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (data instanceof FormData) opts.body = data;
  else if (data !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(data);
  }
  let res;
  try {
    res = await fetch(`/api${url}`, opts);
  } catch {
    throw new ApiError(0, { error: 'Network error. Check your connection and try again.' });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, data = {}) => request('POST', url, data),
  patch: (url, data = {}) => request('PATCH', url, data),
  del: (url) => request('DELETE', url),
};

export function qs(params) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) s.set(k, v);
  const str = s.toString();
  return str ? `?${str}` : '';
}
