import React, { useEffect, useState } from 'react';
import API, { API_BASE_URL } from '../api/axios';
import logoImg from '../assets/MohanFurnituresLogoV2.png';

export default function AdminDashboard({ onSwitchToStore }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // New Product Form State
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Pooja Mandir');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [inStock, setInStock] = useState(true);

  const categories = [
    'Pooja Mandir',
    'Sofas',
    'Dining Tables',
    'Wardrobes',
    'Cots & Beds',
    'Dressing Tables',
    'Office Furniture'
  ];

  const fetchProducts = () => {
    setLoading(true);
    API.get('/api/products')
      .then((res) => {
        setProducts(res.data || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to fetch admin catalog:', err);
        setError('Could not load products from backend.');
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleDelete = (id, prodTitle) => {
    if (window.confirm(`Are you sure you want to delete "${prodTitle}"?`)) {
      API.delete(`/api/products/${id}`)
        .then(() => fetchProducts())
        .catch((err) => alert('Failed to delete product.'));
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      alert('Please select a product image.');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('category', category);
      formData.append('price', String(Number(price)));
      formData.append('description', description);
      formData.append('in_stock', String(inStock));
      formData.append('images', imageFile);

      await API.post('/api/products', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      alert('Product and image uploaded successfully!');
      setTitle('');
      setPrice('');
      setDescription('');
      setImageFile(null);
      fetchProducts();
    } catch (err) {
      console.error('Creation failed:', err);
      alert('Failed to add product. Check server logs.');
    }
  };

  return (
    <div style={{ width: '100%', minHeight: '100vh', background: '#F7F8F6', color: '#392D23', fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
      
      {/* Admin Top Navigation */}
      <nav style={{ width: '100%', background: '#FFFFFF', borderBottom: '1px solid #E5E2D9', padding: '20px 4%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 4px 20px rgba(57, 45, 35, 0.03)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <img src={logoImg} alt="Mohan Furnitures" style={{ maxHeight: '60px', objectFit: 'contain' }} />
          <div>
            <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: '#392D23', margin: 0 }}>Admin Management Portal</h1>
            <span style={{ fontSize: '0.8rem', color: '#77776F' }}>Virugambakkam Showroom Inventory Control</span>
          </div>
        </div>
        <button 
          onClick={onSwitchToStore}
          style={{ background: '#414B32', color: '#FFFFFF', border: 'none', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.9rem' }}
        >
          ← Back to Storefront
        </button>
      </nav>

      {/* Main Dashboard Grid */}
      <main style={{ maxWidth: '1400px', margin: '40px auto', padding: '0 4%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '30px' }}>
        
        {/* Left Column: Add Product & Upload Form */}
        <div style={{ background: '#FFFFFF', padding: '30px', borderRadius: '12px', border: '1px solid #E5E2D9', boxShadow: '0 8px 24px rgba(57, 45, 35, 0.04)', height: 'fit-content' }}>
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', marginBottom: '20px', color: '#392D23' }}>
            Upload & Add Product
          </h2>
          <form onSubmit={handleCreateProduct} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Product Title</label>
              <input 
                type="text" 
                required
                placeholder="e.g. Teak Wood Wall Mandir"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Category</label>
              <select 
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
              >
                {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Price (₹)</label>
              <input 
                type="number" 
                required
                placeholder="e.g. 24999"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Description</label>
              <textarea 
                rows="3"
                placeholder="Dimensions, finish, wood quality..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.9rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>Product Image File</label>
              <input 
                type="file" 
                accept="image/*"
                onChange={(e) => setImageFile(e.target.files[0])}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', fontSize: '0.85rem' }}
              />
            </div>

            <button 
              type="submit"
              style={{ background: '#414B32', color: '#FFFFFF', border: 'none', padding: '12px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer', marginTop: '10px' }}
            >
              Upload Image & Save Product
            </button>
          </form>
        </div>

        {/* Right Column: Inventory Table */}
        <div style={{ gridColumn: 'span 2', background: '#FFFFFF', padding: '30px', borderRadius: '12px', border: '1px solid #E5E2D9', boxShadow: '0 8px 24px rgba(57, 45, 35, 0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.4rem', color: '#392D23' }}>
              Inventory Management ({products.length} Items)
            </h2>
            <button 
              onClick={fetchProducts}
              style={{ background: '#F0F0E9', border: '1px solid #E5E2D9', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '600' }}
            >
              🔄 Refresh List
            </button>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#77776F' }}>Loading inventory...</div>
          ) : error ? (
            <div style={{ color: '#C0392B', textAlign: 'center', padding: '20px' }}>{error}</div>
          ) : products.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#77776F' }}>No products found in database.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #E5E2D9', color: '#77776F' }}>
                    <th style={{ padding: '12px' }}>Image</th>
                    <th style={{ padding: '12px' }}>Title</th>
                    <th style={{ padding: '12px' }}>Category</th>
                    <th style={{ padding: '12px' }}>Price</th>
                    <th style={{ padding: '12px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} style={{ borderBottom: '1px solid #F0F0E9' }}>
                      <td style={{ padding: '8px' }}>
                        <div style={{ width: '45px', height: '45px', background: '#F7F8F6', borderRadius: '4px', overflow: 'hidden', border: '1px solid #E5E2D9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {p.image_url ? (
                            <img src={`${API_BASE_URL}${p.image_url}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          ) : '-'}
                        </div>
                      </td>
                      <td style={{ padding: '12px', fontWeight: '600' }}>{p.title}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ background: '#F0F0E9', color: '#A77B4D', padding: '3px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: '700' }}>
                          {p.category}
                        </span>
                      </td>
                      <td style={{ padding: '12px', fontWeight: '700' }}>₹{p.price.toLocaleString('en-IN')}</td>
                      <td style={{ padding: '12px' }}>
                        <button 
                          onClick={() => handleDelete(p.id, p.title)}
                          style={{ background: '#FDEDEC', color: '#C0392B', border: '1px solid #F5B7B1', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '0.8rem' }}
                        >
                          Delete 🗑️
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </main>

    </div>
  );
}