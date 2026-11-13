import React from 'react';
import logoImg from '../assets/MohanFurnituresLogoV2.png';

export default function Navbar({ searchQuery, setSearchQuery, cartCount = 0 }) {
  return (
    <nav style={{ width: '100%', background: '#FFFFFF', borderBottom: '1px solid #E5E2D9', position: 'sticky', top: 0, zIndex: 100 }}>
      {/* Top Bar */}
      <div style={{ background: '#414B32', color: '#FFFFFF', textAlign: 'center', padding: '8px 16px', fontSize: '0.82rem', letterSpacing: '0.5px' }}>
        🌿 Serving Generations with Trust & Quality in Virugambakkam, Chennai • Over 70 Years
      </div>

      {/* Main Nav Container */}
      <div style={{ padding: '15px 4%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '15px' }}>
        <img src={logoImg} alt="Mohan Furnitures" style={{ maxHeight: '55px', objectFit: 'contain' }} />

        {/* Search Bar */}
        <div style={{ flex: '1 1 300px', maxWidth: '450px', position: 'relative' }}>
          <input
            type="text"
            placeholder="Search Pooja Mandirs, Cots, Dining Tables..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 16px 10px 38px',
              borderRadius: '20px',
              border: '1px solid #E5E2D9',
              background: '#F7F8F6',
              color: '#392D23',
              fontSize: '0.9rem',
              outline: 'none'
            }}
          />
          <span style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#77776F', fontSize: '0.9rem' }}>🔍</span>
        </div>

        {/* Action Icons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '22px', color: '#392D23', fontWeight: '500', fontSize: '0.95rem' }}>
          <span style={{ cursor: 'pointer' }}>About Us</span>
          <span style={{ cursor: 'pointer' }}>Contact</span>
          <div style={{ position: 'relative', cursor: 'pointer', fontSize: '1.2rem' }}>
            🛍️
            {cartCount > 0 && (
              <span style={{ position: 'absolute', top: '-6px', right: '-10px', background: '#414B32', color: '#FFFFFF', borderRadius: '50%', padding: '2px 6px', fontSize: '0.7rem', fontWeight: '700' }}>
                {cartCount}
              </span>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}