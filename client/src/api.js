const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export async function api(path, token, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers
    },
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

export const money = (value, currency = 'GHS') => new Intl.NumberFormat('en-GH', {
  style: 'currency', currency, maximumFractionDigits: 2
}).format(Number(value || 0));
