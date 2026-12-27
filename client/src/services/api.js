import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'queuepilot_token';
export const DESK_DEVICE_STORAGE_KEY = 'queuepilot_desk_device_token';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach JWT Bearer token and optional Front Desk device token automatically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const deskToken = localStorage.getItem(DESK_DEVICE_STORAGE_KEY);
  if (deskToken) {
    config.headers['X-Desk-Device-Token'] = deskToken;
  }
  return config;
});

// Notify app if token becomes invalid/expired on protected calls
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      window.dispatchEvent(new CustomEvent('queuepilot:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export const getApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  if (data?.details?.length) {
    return data.details.map((d) => d.message).join(' • ');
  }
  return data?.message || error?.message || fallback;
};

export default api;
