import React, { useState, useEffect } from 'react';
import './AdminDashboard.css';

export default function AdminDashboard({ token, onSwitchToStorefront }) {
  const [activeModule, setActiveModule] = useState('overview');
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [visitorStats, setVisitorStats] = useState(null);

  const [formData, setFormData] = useState({
    title: '',
    category: 'Pooja Mandir',
    price: '',
    description: '',
  });

  const [imageItems, setImageItems] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);

  const getAuthToken = () => token || localStorage.getItem('admin_token') || localStorage.getItem('token') || '';

  const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${getAuthToken()}` };
      
      // Fetch Products
      const prodRes = await fetch('http://127.0.0.1:8000/api/products/');
      if (prodRes.ok) setProducts(await prodRes.json());

      // Fetch Inventory
      const invRes = await fetch('http://127.0.0.1:8000/api/inventory/', { headers });
      if (invRes.ok) setInventory(await invRes.json());

      // Fetch Orders
      const ordRes = await fetch('http://127.0.0.1:8000/api/orders/', { headers });
      if (ordRes.ok) setOrders(await ordRes.json());

      // Fetch Customers
      const custRes = await fetch('http://127.0.0.1:8000/api/customers/', { headers });
      if (custRes.ok) setCustomers(await custRes.json());

      // Fetch Analytics & Reports
      const repRes = await fetch('http://127.0.0.1:8000/api/reports/analytics', { headers });
      if (repRes.ok) setAnalytics(await repRes.json());

      // Fetch Visitor Intelligence
      const visRes = await fetch('http://127.0.0.1:8000/api/visitor/analytics', { headers });
      if (visRes.ok) setVisitorStats(await visRes.json());

    } catch (err) {
      console.error('Failed to load ERP data', err);
    }
  };

  useEffect(() => {
    fetchData();
    return () => {
      imageItems.forEach(item => {
        if (item.type === 'new' && item.url) URL.revokeObjectURL(item.url);
      });
    };
  }, []);

  // Image handling helpers for product CRUD
  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    const newItems = files.map((file, idx) => ({
      id: `new-${Date.now()}-${idx}-${Math.random()}`,
      type: 'new',
      url: URL.createObjectURL(file),
      file: file,
    }));
    setImageItems((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  const removeImageItem = (indexToRemove) => {
    setImageItems((prev) => {
      const target = prev[indexToRemove];
      if (target && target.type === 'new' && target.url) URL.revokeObjectURL(target.url);
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  const moveImage = (index, direction) => {
    const newIndex = direction === 'left' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= imageItems.length) return;
    setImageItems((prev) => {
      const updated = [...prev];
      const temp = updated[index];
      updated[index] = updated[newIndex];
      updated[newIndex] = temp;
      return updated;
    });
  };

  const handleEditClick = (p) => {
    setEditingProductId(p.id);
    setFormData({
      title: p.name || p.title || '',
      category: p.category || 'Pooja Mandir',
      price: p.price || '',
      description: p.description || '',
    });
    setActiveModule('products');

    const existingImages = p.view_images && p.view_images.length > 0 ? p.view_images : (p.image_url ? [p.image_url] : []);
    const loadedItems = existingImages.map((imgPath, idx) => ({
      id: `existing-${p.id}-${idx}`,
      type: 'existing',
      url: imgPath.startsWith('http') ? imgPath : `http://127.0.0.1:8000${imgPath}`,
      serverPath: imgPath,
    }));
    setImageItems(loadedItems);
  };

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('sku', `MF-SKU-${Math.floor(100 + Math.random() * 900)}`);
      payload.append('name', formData.title);
      payload.append('category', formData.category);
      payload.append('price', formData.price);
      payload.append('description', formData.description);

      imageItems.forEach((item) => {
        if (item.type === 'new' && item.file) payload.append('images', item.file);
      });

      const url = editingProductId ? `http://127.0.0.1:8000/api/products/${editingProductId}` : 'http://127.0.0.1:8000/api/products/';
      const method = editingProductId ? 'PUT' : 'POST';
      const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${getAuthToken()}` };
      
      // Fetch Products (Public endpoint - no auth required)
      const prodRes = await fetch('http://127.0.0.1:8000/api/products/');
      if (prodRes.ok) {
        const prodData = await prodRes.json();
        setProducts(prodData);
      }

      // Fetch Protected ERP Modules with Auth Header
      const invRes = await fetch('http://127.0.0.1:8000/api/inventory/', { headers });
      if (invRes.ok) setInventory(await invRes.json());

      const ordRes = await fetch('http://127.0.0.1:8000/api/orders/', { headers });
      if (ordRes.ok) setOrders(await ordRes.json());

      const custRes = await fetch('http://127.0.0.1:8000/api/customers/', { headers });
      if (custRes.ok) setCustomers(await custRes.json());

      const repRes = await fetch('http://127.0.0.1:8000/api/reports/analytics', { headers });
      if (repRes.ok) setAnalytics(await repRes.json());

      const visRes = await fetch('http://127.0.0.1:8000/api/visitor/analytics', { headers });
      if (visRes.ok) setVisitorStats(await visRes.json());

    } catch (err) {
      console.error('Failed to load ERP data', err);
    }
  };
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${getAuthToken()}` },
        body: payload,
      });

      if (!res.ok) throw new Error(await res.text());

      setImageItems([]);
      setFormData({ title: '', category: 'Pooja Mandir', price: '', description: '' });
      setEditingProductId(null);
      fetchData();
      alert(editingProductId ? 'Product updated successfully!' : 'Product added successfully!');
    } catch (err) {
      console.error(err);
      alert('Error saving product.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      const res = await fetch(`http://127.0.0.1:8000/api/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      if (res.ok) fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="admin-erp-layout">
      {/* Sidebar Navigation */}
      <aside className="erp-sidebar">
        <div className="erp-brand">
          <div className="brand-logo-badge">MF</div>
          <div>
            <h3>MOHAN FURNITURES</h3>
            <span>Showroom ERP v2.6</span>
          </div>
        </div>

        <nav className="erp-nav-links">
          <button className={activeModule === 'overview' ? 'active' : ''} onClick={() => setActiveModule('overview')}>
             Business Overview
          </button>
          <button className={activeModule === 'products' ? 'active' : ''} onClick={() => setActiveModule('products')}>
             Products & Catalog
          </button>
          <button className={activeModule === 'inventory' ? 'active' : ''} onClick={() => setActiveModule('inventory')}>
             Inventory Stock
          </button>
          <button className={activeModule === 'orders' ? 'active' : ''} onClick={() => setActiveModule('orders')}>
             Orders & Fulfillment
          </button>
          <button className={activeModule === 'customers' ? 'active' : ''} onClick={() => setActiveModule('customers')}>
             Customer Management
          </button>
          <button className={activeModule === 'visitors' ? 'active' : ''} onClick={() => setActiveModule('visitors')}>
             Visitor Intelligence
          </button>
          <button className={activeModule === 'reports' ? 'active' : ''} onClick={() => setActiveModule('reports')}>
             Sales Reports & CSV
          </button>
        </nav>

        <div className="erp-sidebar-footer">
          <button type="button" className="storefront-return-btn" onClick={onSwitchToStorefront}>
            ← Back to Storefront
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="erp-main-content">
        {/* Top Header Bar */}
        <header className="erp-top-header">
          <h2>{activeModule.toUpperCase()} MODULE</h2>
          <button className="refresh-data-btn" onClick={fetchData}>🔄 Refresh Data</button>
        </header>

        <div className="erp-module-body">
          {/* 1. OVERVIEW MODULE */}
          {activeModule === 'overview' && (
            <div className="erp-overview-grid">
              <div className="metric-card">
                <h4>Total Revenue</h4>
                <h2>₹{analytics?.total_revenue?.toLocaleString('en-IN') || 0}</h2>
              </div>
              <div className="metric-card">
                <h4>Total Orders</h4>
                <h2>{analytics?.total_orders || 0}</h2>
              </div>
              <div className="metric-card">
                <h4>Pending Orders</h4>
                <h2>{analytics?.pending_orders || 0}</h2>
              </div>
              <div className="metric-card">
                <h4>Completed Deliveries</h4>
                <h2>{analytics?.completed_orders || 0}</h2>
              </div>
              <div className="metric-card">
                <h4>Total Customers</h4>
                <h2>{customers.length}</h2>
              </div>
              <div className="metric-card">
                <h4>Active Visitors (30m)</h4>
                <h2>{visitorStats?.active_visitors || 0}</h2>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS MODULE */}
          {activeModule === 'products' && (
            <div className="erp-split-view">
              <div className="portal-column upload-section">
                <h3>{editingProductId ? `Edit Product (ID: ${editingProductId})` : 'Add New Showroom Product'}</h3>
                <form onSubmit={handleProductSubmit} className="original-admin-form">
                  <label>Product Title</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    required
                  />
                  <label>Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  >
                    <option value="Pooja Mandir">Pooja Mandir</option>
                    <option value="Sofas">Sofas</option>
                    <option value="Dining Tables">Dining Tables</option>
                    <option value="Wardrobes">Wardrobes</option>
                    <option value="Cots & Beds">Cots & Beds</option>
                    <option value="Office Furniture">Office Furniture</option>
                  </select>
                  <label>Price (₹)</label>
                  <input
                    type="number"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    required
                  />
                  <label>Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  />
                  <label>Product Images</label>
                  <input type="file" accept="image/*" multiple onChange={handleFileChange} />
                  
                  {imageItems.length > 0 && (
                    <div className="admin-previews-grid">
                      {imageItems.map((item, idx) => (
                        <div key={item.id} className="admin-thumb-box">
                          <img src={item.url} alt="" />
                          {idx === 0 && <span className="cover-badge">Cover</span>}
                          <div className="thumb-reorder-controls">
                            <button type="button" disabled={idx === 0} onClick={() => moveImage(idx, 'left')}>◀</button>
                            <button type="button" disabled={idx === imageItems.length - 1} onClick={() => moveImage(idx, 'right')}>▶</button>
                          </div>
                          <button type="button" className="thumb-delete-btn" onClick={() => removeImageItem(idx)}>✕</button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="form-action-buttons">
                    <button type="submit" className="upload-submit-btn" disabled={submitting}>
                      {submitting ? 'Saving...' : editingProductId ? 'Update Product' : 'Save Product'}
                    </button>
                    {editingProductId && (
                      <button type="button" className="cancel-edit-btn" onClick={() => { setEditingProductId(null); setImageItems([]); }}>Cancel</button>
                    )}
                  </div>
                </form>
              </div>

              <div className="portal-column inventory-section">
                <h3>Catalog List ({products.length} Items)</h3>
                <table className="inventory-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>{p.title || p.name}</td>
                        <td>{p.category}</td>
                        <td>₹{Number(p.price).toLocaleString('en-IN')}</td>
                        <td>
                          <button className="edit-item-btn" onClick={() => handleEditClick(p)}>Edit</button>
                          <button className="delete-item-btn" onClick={() => handleDeleteProduct(p.id)}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. INVENTORY MODULE */}
          {activeModule === 'inventory' && (
            <div className="erp-table-container">
              <h3>Showroom Stock & Inventory Valuation</h3>
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th>Product / Variant SKU</th>
                    <th>Wood Type & Finish</th>
                    <th>Location</th>
                    <th>Stock Qty</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((item, idx) => (
                    <tr key={idx}>
                      <td><strong>{item.sku}</strong> ({item.product_title})</td>
                      <td>{item.wood_type || 'Standard'} - {item.wood_finish || 'Natural'}</td>
                      <td>{item.warehouse_location}</td>
                      <td>{item.stock_quantity}</td>
                      <td>
                        <span className={`status-badge ${item.is_out_of_stock ? 'out' : item.is_low_stock ? 'low' : 'ok'}`}>
                          {item.is_out_of_stock ? 'Out of Stock' : item.is_low_stock ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. ORDERS MODULE */}
          {activeModule === 'orders' && (
            <div className="erp-table-container">
              <h3>Showroom Orders & Razorpay Payments</h3>
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th>Order Ref</th>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td><strong>{ord.order_reference}</strong></td>
                      <td>{ord.customer_name} ({ord.customer_phone})</td>
                      <td>₹{ord.total_amount?.toLocaleString('en-IN')}</td>
                      <td><span className={`status-pill ${ord.status.toLowerCase()}`}>{ord.status}</span></td>
                      <td>{new Date(ord.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. CUSTOMERS MODULE */}
          {activeModule === 'customers' && (
            <div className="erp-table-container">
              <h3>Customer Profiles & Purchase History</h3>
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Total Purchases</th>
                    <th>Orders Count</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{c.phone}</td>
                      <td>{c.email || 'N/A'}</td>
                      <td>₹{c.total_purchase_value?.toLocaleString('en-IN')}</td>
                      <td>{c.orders_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. VISITOR INTELLIGENCE MODULE */}
          {activeModule === 'visitors' && visitorStats && (
            <div className="erp-overview-grid">
              <div className="metric-card">
                <h4>Total Sessions</h4>
                <h2>{visitorStats.total_sessions}</h2>
              </div>
              <div className="metric-card">
                <h4>Active Visitors</h4>
                <h2>{visitorStats.active_visitors}</h2>
              </div>
              <div className="metric-card">
                <h4>Abandoned Carts</h4>
                <h2>{visitorStats.abandoned_carts}</h2>
              </div>
            </div>
          )}

          {/* 7. REPORTS MODULE */}
          {activeModule === 'reports' && (
            <div className="reports-section">
              <h3>Sales Reports & Data Export</h3>
              <p>Download complete CSV export of all customer orders and showroom sales records.</p>
              <a href="http://127.0.0.1:8000/api/reports/export/csv" className="export-csv-btn" target="_blank" rel="noreferrer">
                 Download Sales Report (CSV)
              </a>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}