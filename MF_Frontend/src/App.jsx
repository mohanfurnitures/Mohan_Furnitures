import React, { useState, useEffect, useCallback } from 'react';
import Storefront from './components/Storefront';
import AddProductForm from './components/AdminDashboard';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: '32px', fontFamily: 'sans-serif', maxWidth: '720px', margin: '40px auto' }}>
          <h2 style={{ marginTop: 0 }}>Something went wrong rendering this view</h2>
          <pre style={{ background: '#f8f5f0', padding: '14px', borderRadius: '8px', overflowX: 'auto' }}>
            {String(this.state.error?.stack || this.state.error?.message || this.state.error)}
          </pre>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            style={{ padding: '8px 16px', cursor: 'pointer' }}
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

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

  return (
    <ErrorBoundary>
      {currentPage}
    </ErrorBoundary>
  );
}
