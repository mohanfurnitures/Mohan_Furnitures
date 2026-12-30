import DeliverySettingsPanel from './DeliverySettingsPanel';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../api/axios';
import './AdminDashboard.css';
import AdminUsers from './AdminUsers';

const API_BASE = API_BASE_URL.replace(/\/+$/, '');
const AUTH_EXPIRED_MESSAGE = 'Session expired. Please sign in again.';

const CATEGORIES = [
  'Pooja Mandir',
  'Sofas',
  'Dining Tables',
  'Wardrobes',
  'Cots & Beds',
  'Dressing Tables',
  'Office Furniture',
  'Conch & Chakra',
  'General',
];

const INITIAL_FORM = {
  title: '',
  product_code: '',
  category: 'Pooja Mandir',
  price: '',
  description: '',
  in_stock: true,
  hidden: false,
};

function extractResetTokenFromHash() {
  const rawHash = window.location.hash || '';
  const queryIndex = rawHash.indexOf('?');
  if (queryIndex === -1) return '';
  const params = new URLSearchParams(rawHash.slice(queryIndex + 1));
  return (params.get('reset_token') || '').trim();
}

function clearResetTokenFromHash() {
  const rawHash = window.location.hash || '';
  const queryIndex = rawHash.indexOf('?');
  if (queryIndex === -1) return;
  const baseHash = rawHash.slice(0, queryIndex) || '#admin';
  const params = new URLSearchParams(rawHash.slice(queryIndex + 1));
  params.delete('reset_token');
  const nextQuery = params.toString();
  const nextHash = nextQuery ? `${baseHash}?${nextQuery}` : baseHash;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
}

export default function AdminDashboard({
  token,
  adminOnly = false,
  onLoginSuccess,
  onLogout,
  onSwitchToStorefront,
}) {
  const isAdminOnly = Boolean(adminOnly) || import.meta.env.VITE_ADMIN_ONLY === 'true';

  const [authToken, setAuthToken] = useState(
    () => token || localStorage.getItem('admin_token') || localStorage.getItem('token') || '',
  );
  const authHeaders = useCallback(
    () => (authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    [authToken],
  );
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Recovery flow state: 'login' | 'forgot-username' | 'forgot-password' | 'reset-password'
  const [authView, setAuthView] = useState(() =>
    extractResetTokenFromHash() ? 'reset-password' : 'login',
  );
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [resetToken, setResetToken] = useState(() => extractResetTokenFromHash());
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);

  const [products, setProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [imageItems, setImageItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [togglingHiddenId, setTogglingHiddenId] = useState(null);
  const [updatingCategoryId, setUpdatingCategoryId] = useState(null);
  const [outOfStockMode, setOutOfStockMode] = useState(() => {
    try {
      const saved = localStorage.getItem('mf_out_of_stock_mode');
      return ['hide', 'enquire', 'notify'].includes(saved) ? saved : 'hide';
    } catch {
      return 'hide';
    }
  });
  const [restockAlerts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mf_restock_alerts') || '[]');
    } catch {
      return [];
    }
  });

  const handleOutOfStockModeChange = (nextMode) => {
    setOutOfStockMode(nextMode);
    try {
      localStorage.setItem('mf_out_of_stock_mode', nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleQuickCategoryChange = async (product, nextCategory) => {
    if (!product?.id || !nextCategory || nextCategory === product.category) return;
    setUpdatingCategoryId(product.id);
    try {
      const res = await fetch(`${API_BASE}/api/admin/products/${product.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          title: product.title || product.name || '',
          product_code: product.product_code || null,
          category: nextCategory,
          price: Number(product.price || 0),
          description: product.description || '',
          in_stock: product.in_stock !== false,
          hidden: Boolean(product.hidden),
          image_url: product.image_url || null,
          view_images: Array.isArray(product.view_images) ? product.view_images : undefined,
        }),
      });
      if (await handleAuthResponse(res)) return;
      if (!res.ok) throw new Error(await res.text());
      await fetchProducts();
    } catch (err) {
      console.error('Failed to update category:', err);
      alert(`Could not update category: ${err.message || 'Please try again.'}`);
    } finally {
      setUpdatingCategoryId(null);
    }
  };

  const previewUrls = useRef(new Set());

  useEffect(() => {
    const syncResetToken = () => {
      const tokenFromHash = extractResetTokenFromHash();
      if (tokenFromHash) {
        setResetToken(tokenFromHash);
        setAuthView('reset-password');
        setRecoveryError('');
        setRecoveryStatus('');
      }
    };
    window.addEventListener('hashchange', syncResetToken);
    return () => window.removeEventListener('hashchange', syncResetToken);
  }, []);

  const switchAuthView = (nextView) => {
    setAuthView(nextView);
    setShowPassword(false);
    setLoginError('');
    setRecoveryError('');
    setRecoveryStatus('');
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('token');
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
    setAuthToken('');
    setProducts([]);
    setImageItems([]);
    setFormData(INITIAL_FORM);
    setEditingProductId(null);
    setCatalogError('');
    onLogout?.();
  }, [onLogout]);

  useEffect(() => {
    setAuthToken(token || localStorage.getItem('admin_token') || localStorage.getItem('token') || '');
  }, [token]);

  const handleAuthResponse = useCallback(async (res) => {
    if (res.status === 401) {
      handleLogout();
      setLoginError(AUTH_EXPIRED_MESSAGE);
      return true;
    }
    if (res.status === 403) {
      const errData = await res.clone().json().catch(() => ({}));
      const msg = typeof errData?.detail === 'string' && errData.detail.trim()
        ? errData.detail.trim()
        : 'You do not have permission to perform this action.';
      setLoginError(msg);
      return true;
    }
    return false;
  }, [handleLogout]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const body = new URLSearchParams();
      body.append('username', loginUsername.trim());
      body.append('password', loginPassword);
      const res = await fetch(`${API_BASE}/api/auth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Incorrect admin username or password');
      }

      const data = await res.json();
      localStorage.setItem('admin_token', data.access_token);
      setAuthToken(data.access_token);
      setLoginPassword('');
      onLoginSuccess?.(data.access_token);
    } catch (err) {
      setLoginError(err.message || 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleForgotUsername = async (e) => {
    e.preventDefault();
    setRecoverySubmitting(true);
    setRecoveryError('');
    setRecoveryStatus('');
    try {
      const res = await fetch(`${API_BASE}/api/auth/forgot-username`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoveryEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || 'Unable to process username reminder.');
      }
      setRecoveryStatus(
        data.message || 'If an account matches that email, a username reminder has been sent.',
      );
    } catch (err) {
      setRecoveryError(err.message || 'Unable to process username reminder.');
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setRecoverySubmitting(true);
    setRecoveryError('');
    setRecoveryStatus('');
    try {
      const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: recoveryIdentifier.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || 'Unable to send password reset link.');
      }
      setRecoveryStatus(
        data.message || 'If an account matches, a password reset link has been sent.',
      );
    } catch (err) {
      setRecoveryError(err.message || 'Unable to send password reset link.');
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setRecoveryError('');
    setRecoveryStatus('');

    if (newPassword.length < 10) {
      setRecoveryError('New password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setRecoveryError('Passwords do not match.');
      return;
    }

    setRecoverySubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: resetToken.trim(),
          new_password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || 'Invalid or expired reset token.');
      }

      clearResetTokenFromHash();
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setLoginPassword('');
      setAuthView('login');
      setRecoveryStatus(data.message || 'Password updated. You can now sign in.');
    } catch (err) {
      setRecoveryError(err.message || 'Failed to reset password.');
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const fetchProducts = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setCatalogError('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/products?include_hidden=true`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (await handleAuthResponse(res)) return;
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load catalog products', err);
      const msg = err?.userMessage || err?.message || 'Unable to load catalog products.';
      setCatalogError(msg);
      if (!products.length) {
        handleLogout();
        setLoginError(`Could not verify session or load catalog (${msg}). Please sign in.`);
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, handleAuthResponse, handleLogout, products.length]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  useEffect(() => () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
  }, []);

  const revokePreview = (item) => {
    if (item?.type === 'new' && item.url && previewUrls.current.delete(item.url)) {
      URL.revokeObjectURL(item.url);
    }
  };

  const clearImageItems = () => {
    imageItems.forEach(revokePreview);
    setImageItems([]);
  };

  const resetForm = () => {
    clearImageItems();
    setFormData(INITIAL_FORM);
    setEditingProductId(null);
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const newItems = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      previewUrls.current.add(url);
      return {
        id: `new-${Date.now()}-${idx}-${Math.random()}`,
        type: 'new',
        url,
        file,
      };
    });
    setImageItems((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  const removeImageItem = (indexToRemove) => {
    revokePreview(imageItems[indexToRemove]);
    setImageItems((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const moveImage = (index, direction) => {
    const newIndex = direction === 'left' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= imageItems.length) return;
    setImageItems((prev) => {
      const updated = [...prev];
      [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
      return updated;
    });
  };

  const handleEditClick = (product) => {
    clearImageItems();
    setEditingProductId(product.id);
    setFormData({
      title: product.title || product.name || '',
      product_code: product.product_code || '',
      category: product.category || 'General',
      price: product.price ?? '',
      description: product.description || '',
      in_stock: product.in_stock !== false,
      hidden: Boolean(product.hidden),
    });

    const rawAngles =
      Array.isArray(product.view_images) && product.view_images.length > 0
        ? product.view_images
        : product.image_url
          ? [product.image_url]
          : [];

    const deduped = Array.from(new Set(rawAngles.filter(Boolean)));
    setImageItems(
      deduped.map((imgPath, idx) => ({
        id: `existing-${product.id}-${idx}`,
        type: 'existing',
        url: imgPath.startsWith('http') ? imgPath : `${API_BASE}/${imgPath.replace(/^\/+/, '')}`,
        serverPath: imgPath,
      })),
    );
  };

  const uploadSingleFile = async (file, reqHeaders) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_BASE}/api/upload`, {
      method: 'POST',
      headers: reqHeaders,
      body: fd,
    });
    if (await handleAuthResponse(res)) {
      const errData = await res.clone().json().catch(() => ({}));
      throw new Error(
        typeof errData?.detail === 'string' && errData.detail.trim()
          ? errData.detail.trim()
          : AUTH_EXPIRED_MESSAGE
      );
    }
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    return data.image_url;
  };

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const headers = { Authorization: `Bearer ${authToken}` };

    try {
      if (editingProductId) {
        const finalAngles = [];
        for (const item of imageItems) {
          if (item.type === 'existing' && item.serverPath) {
            finalAngles.push(item.serverPath);
          } else if (item.type === 'new' && item.file) {
            const uploadedUrl = await uploadSingleFile(item.file, headers);
            if (uploadedUrl) finalAngles.push(uploadedUrl);
          }
        }

        const res = await fetch(`${API_BASE}/api/admin/products/${editingProductId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            title: formData.title,
            product_code: formData.product_code.trim() || null,
            category: formData.category,
            price: Number(formData.price),
            description: formData.description,
            in_stock: Boolean(formData.in_stock),
            hidden: Boolean(formData.hidden),
            image_url: finalAngles[0] || null,
            view_images: finalAngles,
          }),
        });
        if (await handleAuthResponse(res)) {
          const errData = await res.clone().json().catch(() => ({}));
          throw new Error(
            typeof errData?.detail === 'string' && errData.detail.trim()
              ? errData.detail.trim()
              : AUTH_EXPIRED_MESSAGE
          );
        }
        if (!res.ok) throw new Error(await res.text());
      } else {
        const payload = new FormData();
        if (formData.product_code.trim()) {
          payload.append('sku', formData.product_code.trim());
        }
        payload.append('name', formData.title);
        payload.append('category', formData.category);
        payload.append('price', formData.price);
        payload.append('description', formData.description);
        payload.append('in_stock', String(Boolean(formData.in_stock)));

        imageItems.forEach((item) => {
          if (item.type === 'new' && item.file) payload.append('images', item.file);
        });

        const res = await fetch(`${API_BASE}/api/products`, {
          method: 'POST',
          headers,
          body: payload,
        });
        if (await handleAuthResponse(res)) {
          const errData = await res.clone().json().catch(() => ({}));
          throw new Error(
            typeof errData?.detail === 'string' && errData.detail.trim()
              ? errData.detail.trim()
              : AUTH_EXPIRED_MESSAGE
          );
        }
        if (!res.ok) throw new Error(await res.text());
      }

      resetForm();
      await fetchProducts();
      alert('Saved successfully!');
    } catch (err) {
      if (err.message !== AUTH_EXPIRED_MESSAGE) {
        console.error(err);
        alert(`Error saving product: ${err.message || 'Please try again.'}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (await handleAuthResponse(res)) {
        const errData = await res.clone().json().catch(() => ({}));
        throw new Error(
          typeof errData?.detail === 'string' && errData.detail.trim()
            ? errData.detail.trim()
            : AUTH_EXPIRED_MESSAGE
        );
      }
      if (!res.ok) throw new Error(await res.text());
      if (editingProductId === id) resetForm();
      await fetchProducts();
    } catch (err) {
      if (err.message !== AUTH_EXPIRED_MESSAGE) {
        console.error(err);
        alert(`Error deleting product: ${err.message || 'Please try again.'}`);
      }
    }
  };

  const toggleHidden = async (product) => {
    const hidden = !product.hidden;
    setTogglingHiddenId(product.id);
    try {
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      };
      const res = await fetch(`${API_BASE}/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ hidden }),
      });
      if (await handleAuthResponse(res)) {
        const errData = await res.clone().json().catch(() => ({}));
        throw new Error(
          typeof errData?.detail === 'string' && errData.detail.trim()
            ? errData.detail.trim()
            : AUTH_EXPIRED_MESSAGE
        );
      }
      if (!res.ok) throw new Error(await res.text());
      if (editingProductId === product.id) {
        setFormData((current) => ({ ...current, hidden }));
      }
      await fetchProducts();
    } catch (err) {
      if (err.message !== AUTH_EXPIRED_MESSAGE) {
        console.error(err);
        alert(`Error updating visibility: ${err.message || 'Please try again.'}`);
      }
    } finally {
      setTogglingHiddenId(null);
    }
  };

  const filteredProducts = products.filter((product) => {
    const search = searchQuery.trim().toLowerCase();
    if (!search) return true;
    return [product.title, product.name, product.product_code, product.category]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(search));
  });

  if (!authToken) {
    const titles = {
      login: 'Admin Sign In',
      'forgot-password': 'Reset Password',
      'forgot-username': 'Recover Username',
      'reset-password': 'Choose a New Password',
    };
    const submit = {
      login: handleAdminLogin,
      'forgot-password': handleForgotPassword,
      'forgot-username': handleForgotUsername,
      'reset-password': handleResetPassword,
    }[authView];
    const busy = loggingIn || recoverySubmitting;
    const passwordField = (id, label, value, onChange, autoComplete) => (
      <>
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type={showPassword ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
        />
      </>
    );
    const textField = (id, label, type, value, onChange, autoComplete) => (
      <>
        <label htmlFor={id}>{label}</label>
        <input id={id} type={type} value={value} autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)} required />
      </>
    );
    const link = (view, text) => (
      <button type="button" className="admin-link-btn" onClick={() => switchAuthView(view)}>{text}</button>
    );
    return (
      <div className="admin-login-shell">
        <div className="admin-login-card">
          <div className="admin-login-header">
            <span className="admin-login-kicker">MOHAN FURNITURES</span>
            <h2>{titles[authView]}</h2>
          </div>

          <form onSubmit={submit} className="original-admin-form">
            {authView === 'login' && (
              <>
                {textField('mf-user', 'Username or email', 'text', loginUsername, setLoginUsername, 'username')}
                {passwordField('mf-pass', 'Password', loginPassword, setLoginPassword, 'current-password')}
              </>
            )}
            {authView === 'forgot-password' &&
              textField('mf-id', 'Username or email', 'text', recoveryIdentifier, setRecoveryIdentifier, 'username')}
            {authView === 'forgot-username' &&
              textField('mf-email', 'Recovery email', 'email', recoveryEmail, setRecoveryEmail, 'email')}
            {authView === 'reset-password' && (
              <>
                {passwordField('mf-new', 'New password (10+ characters)', newPassword, setNewPassword, 'new-password')}
                {passwordField('mf-confirm', 'Confirm password', confirmPassword, setConfirmPassword, 'new-password')}
              </>
            )}
            {(authView === 'login' || authView === 'reset-password') && (
              <label className="admin-show-password">
                <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
                Show password
              </label>
            )}

            {authView === 'login' && loginError && <p className="admin-login-error" role="alert">{loginError}</p>}
            {recoveryError && <p className="admin-login-error" role="alert">{recoveryError}</p>}
            {recoveryStatus && <p role="status">{recoveryStatus}</p>}

            <button type="submit" className="upload-submit-btn" disabled={busy}>
              {busy ? 'Please wait...' : authView === 'login' ? 'Sign In' : authView === 'reset-password' ? 'Update Password' : 'Send Email'}
            </button>

            {authView === 'login' ? (
              <>
                {link('forgot-password', 'Forgot password?')}
                {link('forgot-username', 'Forgot username?')}
              </>
            ) : link('login', 'Back to sign in')}

            {!isAdminOnly && (
              <button type="button" className="cancel-edit-btn" onClick={onSwitchToStorefront}>
                ← Back to Storefront
              </button>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-catalog-shell">
      <header className="admin-catalog-header">
        <div>
          <h2>Catalog & Product Media</h2>
          <span>Mohan Furnitures</span>
        </div>
        <div className="admin-header-actions">
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.84rem',
              fontWeight: '600',
              background: '#FAF6EE',
              color: '#241E18',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #D8CEBA',
            }}
          >
            <span>Out-of-Stock Display:</span>
            <select
              value={outOfStockMode}
              onChange={(e) => handleOutOfStockModeChange(e.target.value)}
              style={{
                padding: '4px 8px',
                borderRadius: '6px',
                border: '1px solid #C8BC9F',
                background: '#FFFFFF',
                color: '#241E18',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <option value="hide">Hide on Storefront</option>
              <option value="enquire">Show — Enquire Now</option>
              <option value="notify">Show — Notify Me</option>
            </select>
          </label>
          <button type="button" className="refresh-data-btn" onClick={fetchProducts}>
            Refresh
          </button>
          <button type="button" className="refresh-data-btn" onClick={handleLogout}>
            Sign Out
          </button>
          {!isAdminOnly && (
            <button type="button" className="storefront-return-btn" onClick={onSwitchToStorefront}>
              ← Back to Storefront
            </button>
          )}
        </div>
      </header>

      <AdminUsers token={authToken} apiBase={API_BASE} />

      {catalogError && (
        <div className="admin-login-error" role="alert" style={{ margin: '12px 24px 0' }}>
          {catalogError}
        </div>
      )}

      {outOfStockMode === 'notify' && restockAlerts.length > 0 && (
        <div
          style={{
            margin: '12px 24px 0',
            padding: '12px 16px',
            borderRadius: '10px',
            background: '#FFFDF7',
            border: '1px solid #E2D8C3',
            fontSize: '0.86rem',
          }}
        >
          <strong>Restock "Notify Me" Requests ({restockAlerts.length}):</strong>{' '}
          {restockAlerts.slice(0, 6).map((item, idx) => (
            <span key={`${item.productId || idx}-${item.contact || idx}`}>
              {idx > 0 ? ' | ' : ''}
              {item.productTitle || 'Product'} ({item.contact || 'Customer'})
            </span>
          ))}
        </div>
      )}

      <div className="erp-split-view">
        {/* Left: Product Form + Multi-Angle Image Manager */}
        <section className="portal-column upload-section">
          <h3>{editingProductId ? `Edit Product #${editingProductId}` : 'Add Product'}</h3>
          <form onSubmit={handleProductSubmit} className="original-admin-form">
            <label>Title</label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
            />

            <label>SKU / Product Code</label>
            <input
              type="text"
              value={formData.product_code}
              onChange={(e) => setFormData({ ...formData, product_code: e.target.value })}
            />

            <label>Category</label>
            <input
              type="text"
              list="catalog-categories"
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
            />
            <datalist id="catalog-categories">
              <option value="Pooja Mandir" />
              <option value="Sofas" />
              <option value="Dining Tables" />
              <option value="Wardrobes" />
              <option value="Cots & Beds" />
              <option value="Dressing Tables" />
              <option value="Office Furniture" />
              <option value="General" />
            </datalist>

            <label>Price (₹)</label>
            <input
              type="number"
              step="any"
              value={formData.price}
              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
              required
            />

            <label>Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />

            <label className="admin-product-checkbox">
              <input
                type="checkbox"
                checked={formData.in_stock}
                onChange={(e) => setFormData({ ...formData, in_stock: e.target.checked })}
              />
              In stock
            </label>

            {editingProductId && (
              <label className="admin-product-checkbox">
                <input
                  type="checkbox"
                  checked={formData.hidden}
                  onChange={(e) => setFormData({ ...formData, hidden: e.target.checked })}
                />
                Hide from storefront
              </label>
            )}

            <label>Product Angles & Images</label>
            <input type="file" accept="image/*" multiple onChange={handleFileChange} />

            {imageItems.length > 0 && (
              <div className="admin-previews-grid">
                {imageItems.map((item, idx) => (
                  <div key={item.id} className="admin-thumb-box">
                    <img
                      src={item.url}
                      alt={`Angle ${idx + 1}`}
                      title={item.serverPath || ''}
                      onError={(e) => { e.currentTarget.alt = 'File missing on server: delete and re-upload'; }}
                    />
                    {idx === 0 && <span className="cover-badge">Cover</span>}
                    <div className="thumb-reorder-controls">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveImage(idx, 'left')}
                        aria-label="Move image left"
                      >
                        ◀
                      </button>
                      <button
                        type="button"
                        disabled={idx === imageItems.length - 1}
                        onClick={() => moveImage(idx, 'right')}
                        aria-label="Move image right"
                      >
                        ▶
                      </button>
                    </div>
                    <button
                      type="button"
                      className="thumb-delete-btn"
                      onClick={() => removeImageItem(idx)}
                      aria-label="Remove image"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="form-action-buttons">
              <button type="submit" className="upload-submit-btn" disabled={submitting}>
                {submitting ? 'Saving...' : editingProductId ? 'Update Product' : 'Save Product'}
              </button>
              {editingProductId && (
                <button type="button" className="cancel-edit-btn" onClick={resetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Right: Catalog List */}
        <section className="portal-column inventory-section">
          <h3>Catalog ({filteredProducts.length})</h3>
          <input
            type="search"
            className="catalog-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, SKU, or category"
            aria-label="Search catalog"
          />

          {loading ? (
            <p>Loading products...</p>
          ) : (
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const angleCount =
                    Array.isArray(product.view_images) && product.view_images.length > 0
                      ? product.view_images.length
                      : product.image_url
                        ? 1
                        : 0;
                  return (
                    <tr key={product.id}>
                      <td>
                        <div>
                          <strong>{product.title || product.name}</strong>
                          {product.product_code ? ` · ${product.product_code}` : ''}
                          {angleCount > 0 ? ` (${angleCount} img)` : ''}
                        </div>
                        {product.hidden && <span className="product-hidden-badge">Hidden</span>}
                      </td>
                      <td>
                        <select
                          aria-label={`Category for ${product.title || product.name}`}
                          value={product.category || 'General'}
                          disabled={updatingCategoryId === product.id}
                          onChange={(e) => handleQuickCategoryChange(product, e.target.value)}
                          style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #d4c8b8', background: '#fff' }}
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                          {product.category && !CATEGORIES.includes(product.category) && (
                            <option value={product.category}>{product.category}</option>
                          )}
                        </select>
                      </td>
                      <td>₹{Number(product.price || 0).toLocaleString('en-IN')}</td>
                      <td>
                        <div className="catalog-action-buttons">
                          <button
                            type="button"
                            className="edit-item-btn"
                            onClick={() => handleEditClick(product)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`toggle-hidden-btn ${product.hidden ? 'is-hidden' : ''}`}
                            onClick={() => toggleHidden(product)}
                            disabled={togglingHiddenId === product.id}
                          >
                            {togglingHiddenId === product.id
                              ? 'Saving...'
                              : product.hidden
                                ? 'Unhide'
                                : 'Hide'}
                          </button>
                          <button
                            type="button"
                            className="delete-item-btn"
                            onClick={() => handleDeleteProduct(product.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan="4">No products found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </section>
        <DeliverySettingsPanel products={products} />
      </div>
      <div className="catalog-search-row">
            <input
              type="search"
              className="catalog-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, SKU, or category"
              aria-label="Search catalog"
            />
            <span className="mobile-edit-catalog-hint">Edit catalog</span>
          </div>
    </div>
  );
}
