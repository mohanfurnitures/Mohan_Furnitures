import React, { useState, useEffect } from 'react';
import Storefront from './components/Storefront';
import AddProductForm from './components/AdminDashboard';
import AdminLogin from './components/AdminLogin';
import TempleDoorTransition from './components/TempleDoorTransition';

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(window.location.hash === '#admin');
  const [token, setToken] = useState(localStorage.getItem('admin_token') || '');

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

  const handleLoginSuccess = (newToken) => {
    localStorage.setItem('admin_token', newToken);
    setToken(newToken);
  };

  const handleSwitchToStore = () => {
    setIsAdminRoute(false);
    if (window.location.hash) window.location.hash = '';
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_token');
    setToken('');
    handleSwitchToStore();
  };

  const currentPage = isAdminRoute
    ? token
      ? (
        <AddProductForm
          token={token}
          onSwitchToStore={handleSwitchToStore}
          onLogout={handleLogout}
        />
      )
      : <AdminLogin onLoginSuccess={handleLoginSuccess} onSwitchToStore={handleSwitchToStore} />
    : <Storefront />;
  const currentRoute = isAdminRoute ? 'admin' : 'store';
  const isAdminLoggedIn = Boolean(token);
  const transitionTriggerKey = currentRoute + (isAdminLoggedIn ? '-admin' : '-store');

  return (
    <>
      {currentPage}
      {!isAdminRoute && (
        <TempleDoorTransition key={transitionTriggerKey} triggerKey={transitionTriggerKey} />
      )}
    </>
  );
}