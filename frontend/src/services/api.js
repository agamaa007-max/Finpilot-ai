const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export function getStoredToken() {
  return localStorage.getItem('finpilot_token');
}

export function getStoredBusinessId() {
  return localStorage.getItem('finpilot_business_id');
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const businessId = getStoredBusinessId();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(businessId && !options.skipBusinessHeader ? { 'X-Business-Id': businessId } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (options.rawResponse) {
    if (!response.ok) {
      let msg = 'Request failed';
      try {
        const err = await response.json();
        msg = err.detail || msg;
      } catch {}
      throw new ApiError(msg, response.status);
    }
    return response;
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      (typeof data === 'string' ? data : `Request failed (${response.status})`);
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const api = {
  get: (path, opts) => apiRequest(path, { method: 'GET', ...opts }),
  post: (path, body, opts) =>
    apiRequest(path, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
      ...opts,
    }),
  patch: (path, body, opts) =>
    apiRequest(path, {
      method: 'PATCH',
      body: JSON.stringify(body),
      ...opts,
    }),
  delete: (path, opts) => apiRequest(path, { method: 'DELETE', ...opts }),
  download: async (path, filename) => {
    const resp = await apiRequest(path, { method: 'GET', rawResponse: true });
    const blob = await resp.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
