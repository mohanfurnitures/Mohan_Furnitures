import React, { useState } from 'react';
import API from '../api/axios';
import logoImg from '../assets/MohanFurnituresLogoV2.png';

export default function AdminLogin({ onLoginSuccess, onSwitchToStore }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setLoginError('');
    setIsSubmitting(true);

    try {
      const formData = new URLSearchParams();
      formData.append('username', username.trim());
      formData.append('password', password);

      const res = await API.post('/api/auth/token', formData, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });

      if (!res?.data?.access_token) {
        setLoginError('Authentication succeeded without an access token.');
        return;
      }

      onLoginSuccess?.(res.data.access_token);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401) {
        setLoginError(err.userMessage || 'Invalid admin username or password.');
      } else if (status === 403) {
        setLoginError(err.userMessage || 'Account is disabled or lacks admin access.');
      } else {
        setLoginError(err?.userMessage || 'Unable to sign in right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ width: '100%', minHeight: '100vh', background: '#F7F8F6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
      <div style={{ background: '#FFFFFF', padding: '40px', borderRadius: '12px', border: '1px solid #E5E2D9', boxShadow: '0 8px 24px rgba(57, 45, 35, 0.08)', width: '100%', maxWidth: '400px' }}>
        <div style={{ textAlign: 'center', marginBottom: '25px' }}>
          <img src={logoImg} alt="Mohan Furnitures" style={{ maxHeight: '55px', marginBottom: '10px' }} />
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.3rem', color: '#392D23', margin: 0 }}>Admin Portal Sign In</h2>
          <p style={{ fontSize: '0.8rem', color: '#77776F', marginTop: '4px' }}>Authorized Staff Only</p>
        </div>

        {loginError && (
          <div role="alert" style={{ background: '#FDEDEC', color: '#C0392B', border: '1px solid #F5B7B1', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '15px', textAlign: 'center' }}>
            {loginError}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Username</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (loginError) setLoginError('');
              }}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (loginError) setLoginError('');
              }}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            style={{ background: isSubmitting ? '#6C7560' : '#414B32', color: '#FFFFFF', border: 'none', padding: '12px', borderRadius: '8px', fontWeight: '600', cursor: isSubmitting ? 'not-allowed' : 'pointer', marginTop: '10px' }}
          >
            {isSubmitting ? 'Signing In...' : 'Sign In Securely'}
          </button>
        </form>

        <button
          type="button"
          onClick={onSwitchToStore}
          style={{ width: '100%', background: 'transparent', border: 'none', color: '#77776F', marginTop: '15px', cursor: 'pointer', fontSize: '0.85rem' }}
        >
          ← Return to Storefront
        </button>
      </div>
    </div>
  );
}
