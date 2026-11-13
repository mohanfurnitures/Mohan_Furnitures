import React, { useState, useRef, useEffect } from 'react';
import './ProductViewer.css';

const STATIC_ORIGIN = 'http://127.0.0.1:8000';
const FALLBACK_IMAGE = `${STATIC_ORIGIN}/static/Sofa1.jpeg`;
const createProductViewState = (product) => ({
  product,
  activeSlide: 0,
  isZoomed: false,
  zoomLevel: 100,
  rotationAngle: 0,
});
const PRODUCT_IMAGE_FIELDS = [
  'view_images',
  'images',
  'image_url',
  'image',
  'imageUrl',
  'photo',
  'thumbnail',
];
const NESTED_IMAGE_FIELDS = [
  'url',
  'src',
  'path',
  'filename',
  'file',
  'image_path',
  'imagePath',
  'image_url',
  'imageUrl',
  'image',
];

const collectImageValues = (value) => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectImageValues);
  if (value && typeof value === 'object') {
    return NESTED_IMAGE_FIELDS.flatMap((field) => collectImageValues(value[field]));
  }
  return [];
};

const resolveImageUrl = (value) => {
  if (typeof value !== 'string') return null;
  const image = value.trim().replace(/\\/g, '/');
  if (!image) return null;

  if (/^(?:https?:\/\/|blob:|data:|\/\/)/i.test(image)) return image;
  if (image.startsWith('/static/')) return `${STATIC_ORIGIN}${image}`;
  if (image.startsWith('/')) return image;

  const path = image.replace(/^\/+/, '');
  if (/^static\//i.test(path)) return `${STATIC_ORIGIN}/${path}`;
  return `${STATIC_ORIGIN}/static/${path}`;
};

const getProductImages = (product) => {
  const images = PRODUCT_IMAGE_FIELDS
    .flatMap((field) => collectImageValues(product?.[field]))
    .map(resolveImageUrl)
    .filter(Boolean);
  const uniqueImages = [...new Set(images)];

  return uniqueImages.length > 0 ? uniqueImages : [FALLBACK_IMAGE];
};

export default function ProductViewer({ product, onClose, onAddToCart }) {
  const galleryImages = getProductImages(product);

  const [productViewState, setProductViewState] = useState(() => createProductViewState(product));
  const viewState =
    productViewState.product === product ? productViewState : createProductViewState(product);
  const activeSlide = viewState.activeSlide;
  const isZoomed = viewState.isZoomed;
  const zoomLevel = viewState.zoomLevel;
  const rotationAngle = viewState.rotationAngle;
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });

  const updateProductView = (update) => {
    setProductViewState((previous) => {
      const current =
        previous.product === product ? previous : createProductViewState(product);
      const changes = typeof update === 'function' ? update(current) : update;
      return { ...current, ...changes, product };
    });
  };
  const setActiveSlide = (value) =>
    updateProductView((current) => ({
      activeSlide:
        typeof value === 'function' ? value(current.activeSlide) : value,
    }));
  const setIsZoomed = (value) => updateProductView({ isZoomed: value });
  const setZoomLevel = (value) =>
    updateProductView((current) => ({
      zoomLevel: typeof value === 'function' ? value(current.zoomLevel) : value,
    }));
  const setRotationAngle = (value) =>
    updateProductView((current) => ({
      rotationAngle:
        typeof value === 'function' ? value(current.rotationAngle) : value,
    }));

  // Swipe / Drag State
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const didSwipeRef = useRef(false);

  // Interactive Feature States
  const [isDoorsOpen, setIsDoorsOpen] = useState(false);
  const [isChairPulledOut, setIsChairPulledOut] = useState(false);
  const [selectedFinish, setSelectedFinish] = useState('Natural');

  // Slide Navigation
  const nextSlide = (e) => {
    e?.stopPropagation();
    setIsZoomed(false);
    setZoomLevel(100);
    setRotationAngle(0);
    setActiveSlide((prev) => (Math.min(prev, galleryImages.length - 1) + 1) % galleryImages.length);
  };

  const prevSlide = (e) => {
    e?.stopPropagation();
    setIsZoomed(false);
    setZoomLevel(100);
    setRotationAngle(0);
    setActiveSlide(
      (prev) => (Math.min(prev, galleryImages.length - 1) - 1 + galleryImages.length) % galleryImages.length,
    );
  };

  const selectSlide = (index) => {
    setActiveSlide(index);
    setIsZoomed(false);
    setZoomLevel(100);
    setRotationAngle(0);
  };

  // Keyboard Arrow Navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        setProductViewState((previous) => {
          const current =
            previous.product === product ? previous : createProductViewState(product);
          const activeIndex = Math.min(current.activeSlide, galleryImages.length - 1);
          const activeSlide =
            e.key === 'ArrowRight'
              ? (activeIndex + 1) % galleryImages.length
              : (activeIndex - 1 + galleryImages.length) % galleryImages.length;
          return {
            ...current,
            activeSlide,
            isZoomed: false,
            zoomLevel: 100,
            rotationAngle: 0,
            product,
          };
        });
      }
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [galleryImages.length, onClose, product]);

  // Pointer Swipe / Drag Handlers
  const handlePointerDown = (e) => {
    if (isZoomed || (e.target instanceof Element && e.target.closest('button'))) return;
    didSwipeRef.current = false;
    setIsDragging(true);
    startXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e) => {
    if (!isDragging || isZoomed) {
      setIsDragging(false);
      return;
    }
    const deltaX = e.clientX - startXRef.current;
    if (deltaX < -40) {
      didSwipeRef.current = true;
      nextSlide();
    }
    if (deltaX > 40) {
      didSwipeRef.current = true;
      prevSlide();
    }
    setIsDragging(false);
  };

  // Hover Zoom Lens
  const handleImageMouseMove = (e) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomPos({ x, y });
  };

  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(prev + 50, 250));
    setIsZoomed(true);
  };

  const handleZoomOut = () => {
    const next = Math.max(zoomLevel - 50, 100);
    setZoomLevel(next);
    if (next === 100) setIsZoomed(false);
  };

  const handleImageError = (e) => {
    const image = e.currentTarget;
    if (image.dataset.fallbackApplied || image.getAttribute('src') === FALLBACK_IMAGE) return;
    image.dataset.fallbackApplied = 'true';
    image.src = FALLBACK_IMAGE;
  };

  const currentSlide = Math.min(activeSlide, galleryImages.length - 1);
  const activeImage = galleryImages[currentSlide];
  const isPoojaMandir = (product?.category || '').toLowerCase().includes('pooja');
  const isChairOrTable =
    (product?.name || '').toLowerCase().includes('chair') ||
    (product?.name || '').toLowerCase().includes('table');

  return (
    <div className="viewer-overlay" onClick={onClose}>
      <div className="viewer-container" onClick={(e) => e.stopPropagation()}>
        <button className="close-btn" onClick={onClose} aria-label="Close modal">
          ✕
        </button>

        <div className="viewer-grid">
          {/* Left Column: Amazon/Myntra Style Slide Gallery */}
          <div className="gallery-column">
            <div
              className={`gallery-main-row ${galleryImages.length <= 1 ? 'single-image' : ''}`}
            >
              {/* Vertical Thumbnail Rail (Desktop) */}
              {galleryImages.length > 1 && (
                <div className="thumbnail-rail">
                  {galleryImages.map((imgSrc, idx) => (
                    <button
                      key={idx}
                      className={`thumb-btn ${currentSlide === idx ? 'active' : ''}`}
                      type="button"
                      aria-label={`Show image ${idx + 1} of ${galleryImages.length}`}
                      aria-current={currentSlide === idx ? 'true' : undefined}
                      onMouseEnter={() => {
                        selectSlide(idx);
                      }}
                      onClick={() => {
                        selectSlide(idx);
                      }}
                    >
                      <img
                        src={imgSrc}
                        alt=""
                        onError={handleImageError}
                        draggable={false}
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Main Slide Stage */}
              <div
                className={`visual-stage ${isZoomed ? 'zoomed' : ''} ${
                  isDragging ? 'is-dragging' : ''
                }`}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => setIsDragging(false)}
              >
                {/* Slide Counter Badge */}
                <div className="slide-counter-badge">
                  {currentSlide + 1} / {galleryImages.length}
                </div>
                <div className="rotation-indicator-badge">
                  Rotation {rotationAngle}°
                </div>

                {/* Left / Right Carousel Arrows */}
                {galleryImages.length > 1 && (
                  <>
                    <button type="button" className="slide-arrow left" onClick={prevSlide} aria-label="Previous image">
                      ‹
                    </button>
                    <button type="button" className="slide-arrow right" onClick={nextSlide} aria-label="Next image">
                      ›
                    </button>
                  </>
                )}

                <div
                  className="turntable-platform"
                  style={{ '--turntable-angle': `${rotationAngle}deg` }}
                  aria-hidden="true"
                />

                <div
                  className="image-wrapper"
                  onMouseMove={handleImageMouseMove}
                  onClick={() => {
                    if (didSwipeRef.current) {
                      didSwipeRef.current = false;
                      return;
                    }
                    const nextZoom = !isZoomed;
                    setIsZoomed(nextZoom);
                    setZoomLevel(nextZoom ? 200 : 100);
                  }}
                >
                  <img
                    key={`${currentSlide}-${activeImage}`}
                    src={activeImage || FALLBACK_IMAGE}
                    alt={product?.name || 'Mohan Furnitures product'}
                    draggable={false}
                    loading="eager"
                    onError={handleImageError}
                    className={`product-interactive-img ${isDoorsOpen ? 'doors-open' : ''} ${
                      isChairPulledOut ? 'chair-pulled' : ''
                    }`}
                    style={{
                      '--zoom-factor': isZoomed ? zoomLevel / 100 : 1,
                      '--product-angle': `${rotationAngle}deg`,
                      transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                    }}
                  />
                </div>

                {/* Pagination Dots (Flipkart/Myntra style) */}
                {galleryImages.length > 1 && (
                  <div className="slide-dots">
                    {galleryImages.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`dot ${currentSlide === idx ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectSlide(idx);
                        }}
                        aria-label={`Go to slide ${idx + 1}`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Inspection & Slide Scrubber Bar */}
            <div className="viewer-toolbar">
              <div className="control-group gallery-navigation">
                <button type="button" className="toolbar-btn" onClick={prevSlide} disabled={galleryImages.length <= 1}>
                  ‹ Prev
                </button>
                <span className="slide-hint">
                  {galleryImages.length > 1
                    ? 'Swipe, click thumbnails, or use arrow keys'
                    : 'Click image to inspect wood grain'}
                </span>
                <button type="button" className="toolbar-btn" onClick={nextSlide} disabled={galleryImages.length <= 1}>
                  Next ›
                </button>
              </div>

              <div className="rotation-controls">
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => setRotationAngle((angle) => (angle - 45 + 360) % 360)}
                  aria-label="Rotate left 45 degrees"
                >
                  −45°
                </button>
                <input
                  type="range"
                  min="0"
                  max="359"
                  value={rotationAngle}
                  onChange={(e) => setRotationAngle(Number(e.target.value))}
                  className="rotation-slider"
                  aria-label="Rotate product 360 degrees"
                />
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => setRotationAngle((angle) => (angle + 45) % 360)}
                  aria-label="Rotate right 45 degrees"
                >
                  +45°
                </button>
              </div>

              <div className="control-group zoom-group">
                <button type="button" className="toolbar-btn" onClick={handleZoomOut}>−</button>
                <span className="zoom-label">{zoomLevel}%</span>
                <button type="button" className="toolbar-btn" onClick={handleZoomIn}>+</button>
              </div>
            </div>
          </div>

          {/* Right Column: Product Details, Finishes & Actions */}
          <div className="viewer-details">
            <span className="sku-badge">{product.sku || 'MF-SKU-001'}</span>
            <h2>{product.name}</h2>
            <p className="price">₹{product.price?.toLocaleString('en-IN')}</p>
            <p className="description">
              {product.description ||
                'High-grade solid wood furniture piece from the Mohan Furnitures showroom collection.'}
            </p>

            {/* Teak Wood Finish Selector */}
            <div className="finish-selector">
              <label>Teak finish</label>
              <div className="finish-pills">
                {['Natural', 'Honey', 'Walnut'].map((finish) => (
                  <button
                    key={finish}
                    className={`finish-pill ${selectedFinish === finish ? 'active' : ''}`}
                    onClick={() => setSelectedFinish(finish)}
                  >
                    {finish}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Showcase Section */}
            {(isPoojaMandir || isChairOrTable) && (
              <div className="interactive-controls">
                <h3>Interactive showcase</h3>
                {isPoojaMandir && (
                  <button
                    className={`action-toggle-btn ${isDoorsOpen ? 'active' : ''}`}
                    onClick={() => setIsDoorsOpen(!isDoorsOpen)}
                  >
                    {isDoorsOpen ? 'Close Pooja Doors' : 'Open Pooja Doors'}
                  </button>
                )}
                {isChairOrTable && (
                  <button
                    className={`action-toggle-btn ${isChairPulledOut ? 'active' : ''}`}
                    onClick={() => setIsChairPulledOut(!isChairPulledOut)}
                  >
                    {isChairPulledOut ? 'Push Chair In' : 'Pull Chair Out'}
                  </button>
                )}
              </div>
            )}

            <button
              className="add-to-cart-btn"
              onClick={() => {
                if (onAddToCart) onAddToCart({ ...product, selectedFinish });
                onClose();
              }}
            >
              Add to Cart
            </button>

            <div className="craft-badge">
              <span>70+ years of teak craftsmanship • Virugambakkam, Chennai</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}