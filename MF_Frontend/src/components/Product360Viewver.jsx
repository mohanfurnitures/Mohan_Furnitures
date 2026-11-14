import React, { useState, useRef } from 'react';
import './Product360Viewer.css';

export default function Product360Viewer({ images = [], productName = 'Product' }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);

  if (!images || images.length === 0) {
    return <div className="viewer-fallback">No 360° views available</div>;
  }

  const handleMouseDown = (e) => {
    setIsDragging(true);
    startXRef.current = e.clientX;
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - startXRef.current;
    
    // Sensitivity threshold to control rotation speed
    if (Math.abs(deltaX) > 25) {
      if (deltaX > 0) {
        // Dragging right -> previous image
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
      } else {
        // Dragging left -> next image
        setCurrentIndex((prev) => (prev + 1) % images.length);
      }
      startXRef.current = e.clientX;
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch support for mobile devices
  const handleTouchStart = (e) => {
    setIsDragging(true);
    startXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e) => {
    if (!isDragging) return;
    const deltaX = e.touches[0].clientX - startXRef.current;
    if (Math.abs(deltaX) > 20) {
      if (deltaX > 0) {
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
      } else {
        setCurrentIndex((prev) => (prev + 1) % images.length);
      }
      startXRef.current = e.touches[0].clientX;
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  const currentImageUrl = images[currentIndex].startsWith('http')
    ? images[currentIndex]
    : `http://127.0.0.1:8000${images[currentIndex]}`;

  return (
    <div className="turntable-container">
      <div 
        className={`turntable-stage ${isDragging ? 'grabbing' : 'grab'}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <img 
          src={currentImageUrl} 
          alt={`${productName} angle ${currentIndex + 1}`} 
          className="turntable-image"
          draggable="false"
        />
        <div className="turntable-badge">
          <span>🔄 Drag to Rotate 360°</span>
        </div>
      </div>

      {/* Thumbnail Scrubber Bar */}
      <div className="turntable-scrubber">
        {images.map((img, idx) => {
          const thumbUrl = img.startsWith('http') ? img : `http://127.0.0.1:8000${img}`;
          return (
            <button
              key={idx}
              type="button"
              className={`scrubber-dot ${idx === currentIndex ? 'active' : ''}`}
              onClick={() => setCurrentIndex(idx)}
            >
              <img src={thumbUrl} alt={`Thumbnail ${idx + 1}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}