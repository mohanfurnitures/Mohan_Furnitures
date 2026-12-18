import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../api/axios';
import './AdminDashboard.css';

const API_BASE = API_BASE_URL.replace(/\/+$/, '');
const AUTH_EXPIRED_MESSAGE = 'Session expired. Please sign in again.';
const isAdminOnly =
  String(import.meta.env.VITE_ADMIN_ONLY || '').toLowerCase() === 'true';

const INITIAL_FORM = {
  title: '',
  product_code: '',
  category: 'Pooja Mandir',
  price: '',
  mrp: '',
  offer_price: '',
  dimensions: '',
  material: 'Seasoned Teak Wood',
  finishes: 'Natural, Honey, Walnut',
  specifications: '',
  delivery_timeline: '3–5 business days (Chennai)',
  stock_quantity: '',
  description: '',
  in_stock: true,
  hidden: false,
};

const parseFinishList = (raw) =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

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
  onLoginSuccess,
  onLogout,
  onSwitchToStorefront,
}) {
  const [authToken, setAuthToken] = useState(
    () => token || localStorage.getItem('admin_token') || localStorage.getItem('token') || '',
  );
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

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
  const [videoItems, setVideoItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [togglingHiddenId, setTogglingHiddenId] = useState(null);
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
    setVideoItems([]);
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

  const clearMediaItems = () => {
    imageItems.forEach(revokePreview);
    videoItems.forEach(revokePreview);
    setImageItems([]);
    setVideoItems([]);
  };

  const resetForm = () => {
    clearMediaItems();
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
        id: `new-img-${Date.now()}-${idx}-${Math.random()}`,
        type: 'new',
        url,
        file,
      };
    });
    setImageItems((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  const handleVideoFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const newVideos = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      previewUrls.current.add(url);
      return {
        id: `new-vid-${Date.now()}-${idx}-${Math.random()}`,
        type: 'new',
        url,
        file,
        name: file.name,
      };
    });
    setVideoItems((prev) => [...prev, ...newVideos]);
    e.target.value = '';
  };

  const removeImageItem = (indexToRemove) => {
    revokePreview(imageItems[indexToRemove]);
    setImageItems((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const removeVideoItem = (indexToRemove) => {
    revokePreview(videoItems[indexToRemove]);
    setVideoItems((prev) => prev.filter((_, idx) => idx !== indexToRemove));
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
    clearMediaItems();
    setEditingProductId(product.id);

    const finishText = Array.isArray(product.finishes)
      ? product.finishes.join(', ')
      : product.finish || 'Natural, Honey, Walnut';

    const specsText = Array.isArray(product.specifications)
      ? product.specifications
          .map((s) => (typeof s === 'string' ? s : `${s.label || s.key}: ${s.value}`))
          .join('\n')
      : typeof product.specifications === 'string'
        ? product.specifications
        : '';

    setFormData({
      title: product.title || product.name || '',
      product_code: product.product_code || '',
      category: product.category || 'General',
      price: product.price ?? '',
      mrp: product.mrp ?? product.original_price ?? product.compare_at_price ?? '',
      offer_price: product.offer_price ?? '',
      dimensions: product.dimensions || '',
      material: product.material || 'Seasoned Teak Wood',
      finishes: finishText,
      specifications: specsText,
      delivery_timeline: product.delivery_timeline || '3–5 business days (Chennai)',
      stock_quantity: product.stock_quantity ?? '',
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
        id: `existing-img-${product.id}-${idx}`,
        type: 'existing',
        url: imgPath.startsWith('http') ? imgPath : `${API_BASE}${imgPath}`,
        serverPath: imgPath,
      })),
    );

    const rawVideos =
      Array.isArray(product.videos) && product.videos.length > 0
        ? product.videos
        : product.video_url
          ? [product.video_url]
          : [];

    setVideoItems(
      Array.from(new Set(rawVideos.filter(Boolean))).map((vidPath, idx) => ({
        id: `existing-vid-${product.id}-${idx}`,
        type: 'existing',
        url: vidPath.startsWith('http') ? vidPath : `${API_BASE}${vidPath}`,
        serverPath: vidPath,
        name: vidPath.split('/').pop() || `Video ${idx + 1}`,
      })),
    );
  };

  const uploadSingleFile = async (file, authHeaders) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_BASE}/api/upload`, {
      method: 'POST',
      headers: authHeaders,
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
    return data.image_url || data.video_url || data.url;
  };

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const headers = { Authorization: `Bearer ${authToken}` };

    const finishesArray = parseFinishList(formData.finishes);
    const specsArray = formData.specifications
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    try {
      const finalAngles = [];
      for (const item of imageItems) {
        if (item.type === 'existing' && item.serverPath) {
          finalAngles.push(item.serverPath);
        } else if (item.type === 'new' && item.file) {
          const uploadedUrl = await uploadSingleFile(item.file, headers);
          if (uploadedUrl) finalAngles.push(uploadedUrl);
        }
      }

      const finalVideos = [];
      for (const vid of videoItems) {
        if (vid.type === 'existing' && vid.serverPath) {
          finalVideos.push(vid.serverPath);
        } else if (vid.type === 'new' && vid.file) {
          const uploadedVidUrl = await uploadSingleFile(vid.file, headers);
          if (uploadedVidUrl) finalVideos.push(uploadedVidUrl);
        }
      }

      if (editingProductId) {
        const res = await fetch(`${API_BASE}/api/admin/products/${editingProductId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            title: formData.title,
            product_code: formData.product_code.trim() || null,
            category: formData.category,
            price: Number(formData.price),
            mrp: formData.mrp !== '' ? Number(formData.mrp) : null,
            offer_price: formData.offer_price !== '' ? Number(formData.offer_price) : null,
            dimensions: formData.dimensions.trim() || null,
            material: formData.material.trim() || null,
            finishes: finishesArray,
            finish: finishesArray[0] || null,
            specifications: specsArray,
            delivery_timeline: formData.delivery_timeline.trim() || null,
            stock_quantity: formData.stock_quantity !== '' ? Number(formData.stock_quantity) : null,
            description: formData.description,
            in_stock: Boolean(formData.in_stock),
            hidden: Boolean(formData.hidden),
            image_url: finalAngles[0] || null,
            view_images: finalAngles,
            video_url: finalVideos[0] || null,
            videos: finalVideos,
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
        if (formData.mrp !== '') payload.append('mrp', String(Number(formData.mrp)));
        if (formData.offer_price !== '') payload.append('offer_price', String(Number(formData.offer_price)));
        if (formData.dimensions.trim()) payload.append('dimensions', formData.dimensions.trim());
        if (formData.material.trim()) payload.append('material', formData.material.trim());
        if (finishesArray.length) payload.append('finishes', JSON.stringify(finishesArray));
        if (specsArray.length) payload.append('specifications', JSON.stringify(specsArray));
        if (formData.delivery_timeline.trim()) {
          payload.append('delivery_timeline', formData.delivery_timeline.trim());
        }
        if (formData.stock_quantity !== '') {
          payload.append('stock_quantity', String(Number(formData.stock_quantity)));
        }
        payload.append('description', formData.description);
        payload.append('in_stock', String(Boolean(formData.in_stock)));

        imageItems.forEach((item) => {
          if (item.type === 'new' && item.file) payload.append('images', item.file);
        });

        const uploadedNewVideos = [];
        for (const vid of videoItems) {
          if (vid.type === 'new' && vid.file) {
            const url = await uploadSingleFile(vid.file, headers);
            if (url) uploadedNewVideos.push(url);
          }
        }
        if (uploadedNewVideos.length > 0) {
          payload.append('videos', JSON.stringify(uploadedNewVideos));
          payload.append('video_url', uploadedNewVideos[0]);
        }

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
    return [product.title, product.name, product.product_code, product.category, product.material]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(search));
  });

  if (!authToken) {
    return (
      <div className="admin-login-shell">
        <div className="admin-login-card">
          <div className="admin-login-header">
            <span className="admin-login-kicker">MOHAN FURNITURES</span>
            {authView === 'login' && (
              <>
                <h2>Admin Sign In</h2>
                <p>Sign in to manage catalog products, visibility, and photos.</p>
              </>
            )}
            {authView === 'forgot-password' && (
              <>
                <h2>Forgot Password</h2>
                <p>Enter your admin username or email to receive a reset link.</p>
              </>
            )}
            {authView === 'forgot-username' && (
              <>
                <h2>Forgot Username</h2>
                <p>Enter your registered admin email to receive your username.</p>
              </>
            )}
            {authView === 'reset-password' && (
              <>
                <h2>Reset Password</h2>
                <p>Set a new password for your admin account.</p>
              </>
            )}
          </div>

          {authView === 'login' && (
            <form onSubmit={handleAdminLogin} className="original-admin-form">
              <label>Admin Username</label>
              <input
                type="text"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                autoComplete="username"
                required
              />

              <label>Password</label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                autoComplete="current-password"
                required
              />

              <div className="admin-auth-links" style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                <button
                  type="button"
                  className="admin-link-btn"
                  onClick={() => switchAuthView('forgot-username')}
                >
                  Forgot username?
                </button>
                <button
                  type="button"
                  className="admin-link-btn"
                  onClick={() => switchAuthView('forgot-password')}
                >
                  Forgot password?
                </button>
              </div>

              {recoveryStatus && <p className="admin-login-status">{recoveryStatus}</p>}
              {loginError && <p className="admin-login-error">{loginError}</p>}

              <button type="submit" className="upload-submit-btn" disabled={loggingIn}>
                {loggingIn ? 'Signing in...' : 'Sign In'}
              </button>

              {!isAdminOnly && (
                <button
                  type="button"
                  className="cancel-edit-btn"
                  onClick={onSwitchToStorefront}
                >
                  ← Back to Storefront
                </button>
              )}
            </form>
          )}

          {authView === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="original-admin-form">
              <label>Username or Email</label>
              <input
                type="text"
                value={recoveryIdentifier}
                onChange={(e) => setRecoveryIdentifier(e.target.value)}
                placeholder="admin or admin@mohanfurnitures.com"
                required
              />

              {recoveryStatus && <p className="admin-login-status">{recoveryStatus}</p>}
              {recoveryError && <p className="admin-login-error">{recoveryError}</p>}

              <button type="submit" className="upload-submit-btn" disabled={recoverySubmitting}>
                {recoverySubmitting ? 'Sending...' : 'Send Reset Link'}
              </button>

              <button
                type="button"
                className="cancel-edit-btn"
                onClick={() => switchAuthView('login')}
              >
                ← Back to Sign In
              </button>
            </form>
          )}

          {authView === 'forgot-username' && (
            <form onSubmit={handleForgotUsername} className="original-admin-form">
              <label>Registered Email</label>
              <input
                type="email"
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                placeholder="admin@mohanfurnitures.com"
                required
              />

              {recoveryStatus && <p className="admin-login-status">{recoveryStatus}</p>}
              {recoveryError && <p className="admin-login-error">{recoveryError}</p>}

              <button type="submit" className="upload-submit-btn" disabled={recoverySubmitting}>
                {recoverySubmitting ? 'Sending...' : 'Send Username Reminder'}
              </button>

              <button
                type="button"
                className="cancel-edit-btn"
                onClick={() => switchAuthView('login')}
              >
                ← Back to Sign In
              </button>
            </form>
          )}

          {authView === 'reset-password' && (
            <form onSubmit={handleResetPassword} className="original-admin-form">
              <label>Reset Token</label>
              <input
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
              />

              <label>New Password (min 10 characters)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />

              <label>Confirm New Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />

              {recoveryError && <p className="admin-login-error">{recoveryError}</p>}

              <button type="submit" className="upload-submit-btn" disabled={recoverySubmitting}>
                {recoverySubmitting ? 'Updating...' : 'Update Password'}
              </button>

              <button
                type="button"
                className="cancel-edit-btn"
                onClick={() => switchAuthView('login')}
              >
                ← Back to Sign In
              </button>
            </form>
          )}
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

      {catalogError && (
        <div className="admin-login-error" role="alert" style={{ margin: '12px 24px 0' }}>
          {catalogError}
        </div>
      )}

      <div className="erp-split-view">
        {/* Left: Product Form + Multi-Angle Image & MP4 Manager */}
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

            <label>Base Selling Price (₹, excl. 18% GST)</label>
            <input
              type="number"
              step="any"
              value={formData.price}
              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
              required
            />

            <label>Original / MRP Price (₹, optional)</label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 48000"
              value={formData.mrp}
              onChange={(e) => setFormData({ ...formData, mrp: e.target.value })}
            />

            <label>Special Offer Price (₹, optional)</label>
            <input
              type="number"
              step="any"
              placeholder="Overrides base selling price when set"
              value={formData.offer_price}
              onChange={(e) => setFormData({ ...formData, offer_price: e.target.value })}
            />

            <label>Dimensions</label>
            <input
              type="text"
              placeholder='e.g. 36" W × 60" H × 14" D'
              value={formData.dimensions}
              onChange={(e) => setFormData({ ...formData, dimensions: e.target.value })}
            />

            <label>Primary Material</label>
            <input
              type="text"
              placeholder="e.g. Seasoned Burma Teak Wood"
              value={formData.material}
              onChange={(e) => setFormData({ ...formData, material: e.target.value })}
            />

            <label>Available Finishes (comma-separated)</label>
            <input
              type="text"
              placeholder="Natural, Honey, Walnut, Antique Brass"
              value={formData.finishes}
              onChange={(e) => setFormData({ ...formData, finishes: e.target.value })}
            />

            <label>Specifications (one per line)</label>
            <textarea
              placeholder={'Mortise & tenon joinery\nHand-rubbed polish\nSoft-close brass hinges'}
              value={formData.specifications}
              onChange={(e) => setFormData({ ...formData, specifications: e.target.value })}
            />

            <label>Expected Delivery Timeline</label>
            <input
              type="text"
              placeholder="e.g. 2–4 days (Ready Stock) / 14–21 days (Custom)"
              value={formData.delivery_timeline}
              onChange={(e) => setFormData({ ...formData, delivery_timeline: e.target.value })}
            />

            <label>Stock Quantity (optional)</label>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="e.g. 5"
              value={formData.stock_quantity}
              onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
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
                    <img src={item.url} alt={`Angle ${idx + 1}`} />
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

            <label>Product Videos (MP4)</label>
            <input
              type="file"
              accept="video/mp4,.mp4"
              multiple
              onChange={handleVideoFileChange}
            />

            {videoItems.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                {videoItems.map((vid, idx) => (
                  <div
                    key={vid.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: '1px solid #dfd6c9',
                      background: '#faf7f2',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      🎬 {vid.name || `MP4 Video ${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      className="delete-item-btn"
                      onClick={() => removeVideoItem(idx)}
                    >
                      Remove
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
            placeholder="Search by title, SKU, material, or category"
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
                  <th>Base Price</th>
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
                  const vidCount =
                    Array.isArray(product.videos) && product.videos.length > 0
                      ? product.videos.length
                      : product.video_url
                        ? 1
                        : 0;
                  return (
                    <tr key={product.id}>
                      <td>
                        <div>
                          <strong>{product.title || product.name}</strong>
                          {product.product_code ? ` · ${product.product_code}` : ''}
                          {angleCount > 0 ? ` (${angleCount} img)` : ''}
                          {vidCount > 0 ? ` (${vidCount} mp4)` : ''}
                        </div>
                        {product.hidden && <span className="product-hidden-badge">Hidden</span>}
                      </td>
                      <td>{product.category || 'General'}</td>
                      <td>₹{Number(product.price || 0).toLocaleString('en-IN')}</td>
                      <td>
                        <div className="table-action-buttons">
                          <button
                            type="button"
                            className="edit-item-btn"
                            onClick={() => handleEditClick(product)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="refresh-data-btn"
                            disabled={togglingHiddenId === product.id}
                            onClick={() => toggleHidden(product)}
                          >
                            {product.hidden ? 'Unhide' : 'Hide'}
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
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}