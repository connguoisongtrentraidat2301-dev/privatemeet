import { io } from 'socket.io-client';

const API_BASE = (import.meta.env.VITE_SERVER_URL || '').replace(/\/$/, '');

export async function apiFetch(path, options = {}) {
  const token = localStorage.getItem('minicord_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Có lỗi xảy ra');
  }
  return data;
}

export function createSocket(token) {
  return io(API_BASE || '/', {
    auth: { token },
    transports: ['websocket', 'polling']
  });
}
