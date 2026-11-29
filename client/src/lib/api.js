let csrfToken;
export async function api(path, { method = 'GET', body, key, signal } = {}) {
  if (method !== 'GET' && !csrfToken) {
    const response = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('Oturum doğrulanamadı. Tekrar deneyin.');
    csrfToken = (await response.json()).token;
  }
  const response = await fetch(`/api${path}`, {
    method, signal, credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'x-csrf-token': csrfToken } : {}),
      ...(key ? { 'idempotency-key': key } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 204) { csrfToken = undefined; return null; }
  const data = await response.json();
  if (!response.ok) {
    if (data.error?.code === 'CSRF_INVALID') csrfToken = undefined;
    const error = new Error(data.error?.message ?? 'İşlem tamamlanamadı.');
    Object.assign(error, data.error, { status: response.status });
    if (response.status === 401) {
      csrfToken = undefined;
      window.dispatchEvent(new Event('auth:expired'));
    }
    throw error;
  }
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}
export const refreshNotifications = () => window.dispatchEvent(new Event('notifications:refresh'));
