import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

const ADMIN_ONLY = import.meta.env.VITE_ADMIN_ONLY === 'true';

if (ADMIN_ONLY && !window.location.hash.startsWith('#admin')) {
  window.location.replace('#admin');
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);