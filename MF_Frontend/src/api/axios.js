import axios from 'axios';

export const API_BASE_URL =
  (
    import.meta.env?.VITE_API_BASE_URL ||
    import.meta.env?.VITE_API_URL ||
    'http://127.0.0.1:8000'
  ).trim().replace(/\/+$/, '');

const API = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

API.interceptors.request.use((config) => {
  const token =
    localStorage.getItem('admin_token') || localStorage.getItem('token') || '';
  if (token && !config.headers?.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function extractErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join('; ');
  }
  if (error?.code === 'ERR_NETWORK' || !error?.response) {
    return 'Unable to reach the server. Check your connection and backend status.';
  }
  const status = error.response.status;
  if (status === 401) {
    return 'Session expired or invalid credentials. Please sign in again.';
  }
  if (status === 403) {
    return 'You do not have permission to perform this action.';
  }
  return `Request failed (${status}). Please try again.`;
}

API.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = String(error?.config?.url || '');
    const isAuthRequest = requestUrl.includes('/api/auth/token');

    if (status === 401 && !isAuthRequest) {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('token');
      window.dispatchEvent(new CustomEvent('admin:unauthorized'));
    }

    error.userMessage = extractErrorMessage(error);
    return Promise.reject(error);
  }
);

export default API;
