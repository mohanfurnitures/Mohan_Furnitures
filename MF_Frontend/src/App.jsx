import React, { useState, useEffect, useCallback } from 'react';
import Storefront from './components/Storefront';
import AddProductForm from './components/AdminDashboard';

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(window.location.hash === '#admin');
  const [token, setToken] = useState(
    localStorage.getItem('admin_token') || localStorage.getItem('token') || '',
  );

  useEffect(() => {
    const handleHashChange = () => {
      const nextIsAdminRoute = window.location.hash === '#admin';
      if (nextIsAdminRoute !== isAdminRoute) {
        setIsAdminRoute(nextIsAdminRoute);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isAdminRoute]);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('token');
    setToken('');
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      handleLogout();
    };
    window.addEventListener('admin:unauthorized', onUnauthorized);
    return () => window.removeEventListener('admin:unauthorized', onUnauthorized);
  }, [handleLogout]);

  const handleLoginSuccess = useCallback((newToken) => {
    localStorage.setItem('admin_token', newToken);
    setToken(newToken);
  }, []);

  const handleSwitchToStore = useCallback(() => {
    setIsAdminRoute(false);
    if (window.location.hash) window.location.hash = '';
  }, []);

  const currentPage = isAdminRoute
    ? (
      <AddProductForm
        token={token}
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
        onSwitchToStorefront={handleSwitchToStore}
      />
    )
    : <Storefront />;
  const currentRoute = isAdminRoute ? 'admin' : 'store';
  const isAdminLoggedIn = Boolean(token);
  const transitionTriggerKey = currentRoute + (isAdminLoggedIn ? '-admin' : '-store');

  return (
    <>
      {currentPage}

    </>
  );
}
