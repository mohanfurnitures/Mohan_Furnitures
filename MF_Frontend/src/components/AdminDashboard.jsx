import React, { useState, useEffect } from 'react';
import './AdminDashboard.css';

export default function AdminDashboard({ token, onSwitchToStorefront }) {
  const [products, setProducts] = useState([]);
  const [formData, setFormData] = useState({
    title: '',
    category: 'Pooja Mandir',
    price: '',
    description: '',
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);

  // Helper to get active token from props or localStorage
  const getAuthToken = () => token || localStorage.getItem('token') || localStorage.getItem('access_token') || '';

  const fetchProducts = async () => {
    try {
      const res = await fetch('http://127.0.0.1:8000/api/products/');
      if (res.ok) {
        const data = await res.json();
        setProducts(data);
      }
    } catch (err) {
      console.error('Failed to fetch products', err);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    setSelectedFiles((prev) => [...prev, ...files]);
    const newPreviews = files.map((file) => URL.createObjectURL(file));
    setPreviews((prev) => [...prev, ...newPreviews]);
  };

  const removeImage = (indexToRemove) => {
    URL.revokeObjectURL(previews[indexToRemove]);
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setPreviews((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleEditClick = (p) => {
    setEditingProductId(p.id);
    setFormData({
      title: p.name || '',
      category: p.category || 'Pooja Mandir',
      price: p.price || '',
      description: p.description || '',
    });
    setSelectedFiles([]);
    setPreviews([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingProductId(null);
    setFormData({ title: '', category: 'Pooja Mandir', price: '', description: '' });
    setSelectedFiles([]);
    setPreviews([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('sku', `MF-SKU-${Math.floor(100 + Math.random() * 900)}`);
      payload.append('name', formData.title);
      payload.append('category', formData.category);
      payload.append('price', formData.price);
      payload.append('description', formData.description);

      selectedFiles.forEach((file) => {
        payload.append('images', file);
      });

      const url = editingProductId
        ? `http://127.0.0.1:8000/api/products/${editingProductId}`
        : 'http://127.0.0.1:8000/api/products/';
      
      const method = editingProductId ? 'PUT' : 'POST';
      const authToken = getAuthToken();

      const res = await fetch(url, {
        method,
        headers: {
          Authorization: authToken ? `Bearer ${authToken}` : '',
        },
        body: payload,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Failed to save product: ${errorText}`);
      }

      previews.forEach((url) => URL.revokeObjectURL(url));
      setSelectedFiles([]);
      setPreviews([]);
      setFormData({ title: '', category: 'Pooja Mandir', price: '', description: '' });
      setEditingProductId(null);
      fetchProducts();
      alert(editingProductId ? 'Product updated successfully!' : 'Product uploaded and saved successfully!');
    } catch (err) {
      console.error(err);
      alert('Error saving product. Check console for details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      const authToken = getAuthToken();
      const res = await fetch(`http://127.0.0.1:8000/api/products/${id}`, {
        method: 'DELETE',
        headers: { 
          Authorization: authToken ? `Bearer ${authToken}` : '' 
        },
      });
      if (res.ok) {
        fetchProducts();
      } else {
        alert('Failed to delete product.');
      }
    } catch (err) {
      console.error('Failed to delete product', err);
    }
  };

  return (
    <div className="admin-portal-fullscreen">
      {/* Official Mohan Furnitures Header */}
      <div className="portal-header">
        <div className="brand-header-info">
          <div className="official-logo-mark">MF</div>
          <div>
            <h2>MOHAN FURNITURES</h2>
            <p>Admin Management Portal — Virugambakkam Showroom Inventory Control</p>
          </div>
        </div>
        <button type="button" className="storefront-back-btn" onClick={onSwitchToStorefront}>
          Back to Storefront
        </button>
      </div>

      {/* Dual-Column Fullscreen Body */}
      <div className="portal-grid">
        {/* Left Column: Upload / Edit Form */}
        <div className="portal-column upload-section">
          <h3>{editingProductId ? `Edit Product (ID: ${editingProductId})` : 'Upload & Add Product'}</h3>
          <form onSubmit={handleSubmit} className="original-admin-form">
            <label>Product Title</label>
            <input
              type="text"
              placeholder="e.g. Teak Wood Wall Mandir"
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
              <option value="Dressing Tables">Dressing Tables</option>
              <option value="Office Furniture">Office Furniture</option>
            </select>

            <label>Price (₹)</label>
            <input
              type="number"
              placeholder="e.g. 24999"
              value={formData.price}
              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
              required
            />

            <label>Description</label>
            <textarea
              placeholder="Dimensions, finish, wood quality..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />

            {/* Multi-Image Picker & Live Previews */}
            <label>{editingProductId ? 'Add/Replace Product View Images' : 'Product Image Files (Multiple)'}</label>
            <div className="multi-upload-container">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
              />
              {previews.length > 0 && (
                <div className="admin-previews-grid">
                  {previews.map((src, idx) => (
                    <div key={idx} className="admin-thumb-box">
                      <img src={src} alt={`Preview ${idx + 1}`} />
                      {idx === 0 && <span className="cover-badge">Cover</span>}
                      <button type="button" onClick={() => removeImage(idx)}>✕</button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="form-action-buttons">
              <button type="submit" className="upload-submit-btn" disabled={submitting}>
                {submitting ? 'Saving...' : editingProductId ? 'Update Product' : 'Upload Image & Save Product'}
              </button>
              {editingProductId && (
                <button type="button" className="cancel-edit-btn" onClick={cancelEdit}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Right Column: Inventory Management Table */}
        <div className="portal-column inventory-section">
          <div className="inventory-header-row">
            <h3>Inventory Management ({products.length} Items)</h3>
            <button type="button" className="refresh-btn" onClick={fetchProducts}>
              Refresh List
            </button>
          </div>

          <div className="inventory-table-wrapper">
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Images</th>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {products.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-inventory">No products uploaded yet.</td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const allImages = p.view_images && p.view_images.length > 0 ? p.view_images : [p.image_url];
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="table-thumbnails-cluster">
                            {allImages.map((imgSrc, imgIdx) => (
                              <img
                                key={imgIdx}
                                src={imgSrc ? `http://127.0.0.1:8000${imgSrc}` : 'https://via.placeholder.com/40'}
                                alt={`${p.name} view ${imgIdx + 1}`}
                                className="table-thumb"
                                title={`View ${imgIdx + 1}`}
                              />
                            ))}
                          </div>
                        </td>
                        <td>{p.name}</td>
                        <td>{p.category}</td>
                        <td>₹{p.price ? Number(p.price).toLocaleString('en-IN') : 0}</td>
                        <td>
                          <div className="action-buttons-group">
                            <button
                              type="button"
                              className="edit-item-btn"
                              onClick={() => handleEditClick(p)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="delete-item-btn"
                              onClick={() => handleDelete(p.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}