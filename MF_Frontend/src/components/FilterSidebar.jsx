import React from 'react';

export default function FilterSidebar({ 
  categories, 
  selectedCategory, 
  setSelectedCategory,
  priceRange,
  setPriceRange,
  selectedFinish,
  setSelectedFinish,
  inStockOnly,
  setInStockOnly,
  sortBy,
  setSortBy
}) {
  return (
    <aside style={{ width: '100%', background: '#FFFFFF', padding: '24px', borderRadius: '12px', border: '1px solid #E5E2D9', display: 'flex', flexDirection: 'column', gap: '25px' }}>
      
      {/* Category Selection */}
      <div>
        <h4 style={{ color: '#392D23', fontFamily: "'Playfair Display', serif", fontSize: '1.1rem', marginBottom: '14px', borderBottom: '2px solid #F0F0E9', paddingBottom: '6px' }}>
          Categories
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              style={{
                textAlign: 'left',
                padding: '8px 12px',
                borderRadius: '6px',
                border: 'none',
                background: selectedCategory === cat ? '#414B32' : 'transparent',
                color: selectedCategory === cat ? '#FFFFFF' : '#392D23',
                cursor: 'pointer',
                fontWeight: selectedCategory === cat ? '600' : '400',
                fontSize: '0.9rem',
                transition: 'all 0.15s ease'
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Price Range Slider */}
      <div>
        <h4 style={{ color: '#392D23', fontFamily: "'Playfair Display', serif", fontSize: '1.1rem', marginBottom: '14px', borderBottom: '2px solid #F0F0E9', paddingBottom: '6px' }}>
          Max Price: ₹{priceRange.toLocaleString('en-IN')}
        </h4>
        <input 
          type="range" 
          min="15000" 
          max="150000" 
          step="5000"
          value={priceRange} 
          onChange={(e) => setPriceRange(Number(e.target.value))}
          style={{ width: '100%', accentColor: '#414B32', cursor: 'pointer' }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#77776F', fontSize: '0.8rem', marginTop: '6px' }}>
          <span>₹15,000</span>
          <span>₹1,50,000</span>
        </div>
      </div>

      {/* Finish Filter */}
      <div>
        <h4 style={{ color: '#392D23', fontFamily: "'Playfair Display', serif", fontSize: '1.1rem', marginBottom: '14px', borderBottom: '2px solid #F0F0E9', paddingBottom: '6px' }}>
          Wood Finish
        </h4>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {['All', 'Teak', 'Walnut', 'Rosewood', 'Dual-Tone'].map((finish) => (
            <button
              key={finish}
              onClick={() => setSelectedFinish(finish)}
              style={{
                padding: '6px 14px',
                borderRadius: '16px',
                border: selectedFinish === finish ? '1px solid #414B32' : '1px solid #E5E2D9',
                background: selectedFinish === finish ? '#F0F0E9' : '#FFFFFF',
                color: selectedFinish === finish ? '#414B32' : '#77776F',
                fontSize: '0.82rem',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              {finish}
            </button>
          ))}
        </div>
      </div>

      {/* Sort Options */}
      <div>
        <h4 style={{ color: '#392D23', fontFamily: "'Playfair Display', serif", fontSize: '1.1rem', marginBottom: '10px' }}>
          Sort By
        </h4>
        <select 
          value={sortBy} 
          onChange={(e) => setSortBy(e.target.value)}
          style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #E5E2D9', background: '#F7F8F6', color: '#392D23', fontSize: '0.88rem' }}
        >
          <option value="featured">Featured Collection</option>
          <option value="price-low">Price: Low to High</option>
          <option value="price-high">Price: High to Low</option>
        </select>
      </div>

      {/* In-Stock Toggle */}
      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', color: '#392D23', fontSize: '0.9rem', fontWeight: '500' }}>
        <input 
          type="checkbox" 
          checked={inStockOnly} 
          onChange={(e) => setInStockOnly(e.target.checked)}
          style={{ accentColor: '#414B32', width: '16px', height: '16px', cursor: 'pointer' }}
        />
        Show In-Stock Only
      </label>

    </aside>
  );
}