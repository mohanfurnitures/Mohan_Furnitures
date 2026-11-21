import React, { useEffect, useRef, useState } from 'react';
import './ProductViewer.css';

const STATIC_ORIGIN = (
  import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');
const FALLBACK_IMAGE = `${STATIC_ORIGIN}/static/Sofa1.jpeg`;

const createProductViewState = (product) => ({
  product,
  activeSlide: 0,
  isZoomed: false,
  zoomLevel: 100,
  rotationAngle: 0,
  is360Mode: false,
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

const toCssImageUrl = (url) => `url(${JSON.stringify(url)})`;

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
  const variants = Array.isArray(product?.variants) ? product.variants : [];

  const [productViewState, setProductViewState] = useState(() => createProductViewState(product));
  const viewState =
    productViewState.product === product ? productViewState : createProductViewState(product);
  const activeSlide = viewState.activeSlide;
  const isZoomed = viewState.isZoomed;
  const zoomLevel = viewState.zoomLevel;
  const rotationAngle = viewState.rotationAngle;
  const is360Mode = viewState.is360Mode;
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
  const setIs360Mode = (value) =>
    updateProductView((current) => ({
      is360Mode: typeof value === 'function' ? value(current.is360Mode) : value,
      isZoomed: value ? false : current.isZoomed,
    }));

  // Swipe / Drag State
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const didSwipeRef = useRef(false);

  // Interactive & Variant States
  const [isDoorsOpen, setIsDoorsOpen] = useState(false);
  const [isChairPulledOut, setIsChairPulledOut] = useState(false);
  const [selectedFinish, setSelectedFinish] = useState('Natural');
  const [selectedVariant, setSelectedVariant] = useState(variants[0] || null);

  useEffect(() => {
    setIsDoorsOpen(false);
    setIsChairPulledOut(false);
    setSelectedFinish('Natural');
    setSelectedVariant(Array.isArray(product?.variants) && product.variants.length > 0 ? product.variants[0] : null);
  }, [product]);

  // Slide Navigation
  const nextSlide = (e) => {
    e?.stopPropagation();
    if (is360Mode) {
      setActiveSlide((prev) => (prev + 1) % galleryImages.length);
      return;
    }
    setIsZoomed(false);
    setZoomLevel(100);
    setRotationAngle(0);
    setActiveSlide((prev) => (Math.min(prev, galleryImages.length - 1) + 1) % galleryImages.length);
  };

  const prevSlide = (e) => {
    e?.stopPropagation();
    if (is360Mode) {
      setActiveSlide((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
      return;
    }
    setIsZoomed(false);
    setZoomLevel(100);
    setRotationAngle(0);
    setActiveSlide(
      (prev) => (Math.min(prev, galleryImages.length - 1) - 1 + galleryImages.length) % galleryImages.length,
    );
  };

  const selectSlide = (index) => {
    setActiveSlide(index);
    if (!is360Mode) {
      setIsZoomed(false);
      setZoomLevel(100);
      setRotationAngle(0);
    }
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
        if (is360Mode) {
          setActiveSlide((prev) =>
            e.key === 'ArrowRight'
              ? (prev + 1) % galleryImages.length
              : (prev - 1 + galleryImages.length) % galleryImages.length
          );
          return;
        }
        setProductViewState((previous) => {
          const current =
            previous.product === product ? previous : createProductViewState(product);
          const activeIndex = Math.min(current.activeSlide, galleryImages.length - 1);
          const nextIdx =
            e.key === 'ArrowRight'
              ? (activeIndex + 1) % galleryImages.length
              : (activeIndex - 1 + galleryImages.length) % galleryImages.length;
          return {
            ...current,
            activeSlide: nextIdx,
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
  }, [galleryImages.length, onClose, product, is360Mode]);

  // Pointer Swipe / 360 Turntable Drag Handlers
  const handlePointerDown = (e) => {
    if (isZoomed || (e.target instanceof Element && e.target.closest('button'))) return;
    didSwipeRef.current = false;
    setIsDragging(true);
    startXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || isZoomed) return;
    const deltaX = e.clientX - startXRef.current;

    if (is360Mode) {
      if (Math.abs(deltaX) > 12) {
        if (deltaX > 0) {
          setActiveSlide((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
        } else {
          setActiveSlide((prev) => (prev + 1) % galleryImages.length);
        }
        startXRef.current = e.clientX;
      }
      return;
    }

    if (deltaX < -40) {
      didSwipeRef.current = true;
      nextSlide();
    }
    if (deltaX > 40) {
      didSwipeRef.current = true;
      prevSlide();
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  // Hover Zoom Lens
  const handleImageMouseMove = (e) => {
    if (is360Mode) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomPos({ x, y });
  };

  const handleZoomIn = () => {
    if (is360Mode) setIs360Mode(false);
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

  if (!product) return null;

  const productTitle = product.title || product.name || 'Mohan Furnitures Item';
  const displaySku =
    selectedVariant?.sku || product.product_code || product.sku || 'MF-SKU-001';
  const displayPrice = Number(selectedVariant?.price ?? product.price ?? 0);

  const isOutOfStock =
    product.in_stock === false ||
    (selectedVariant &&
      selectedVariant.stock_quantity !== undefined &&
      Number(selectedVariant.stock_quantity) <= 0);

  const currentSlide = Math.min(activeSlide, galleryImages.length - 1);
  const baseImage = galleryImages[currentSlide];
  const resolvedOpenDoorImage =
    resolveImageUrl(product?.open_door_image) ||
    (galleryImages.length > 1 ? galleryImages[1] : baseImage);
  const hasSeparateOpenDoorImage = resolvedOpenDoorImage !== baseImage;

  const isPoojaMandir =
    (product?.category || '').toLowerCase().includes('pooja') ||
    productTitle.toLowerCase().includes('pooja');
  const isChairOrTable =
    productTitle.toLowerCase().includes('chair') ||
    productTitle.toLowerCase().includes('table');

  const handleConfirmAddToCart = () => {
    if (isOutOfStock) return;
    if (onAddToCart) {
      onAddToCart({
        ...product,
        title: productTitle,
        name: productTitle,
        price: displayPrice,
        product_code: displaySku,
        selectedVariant,
        selectedFinish,
      });
    }
    onClose();
  };

  return (
    <div className="viewer-overlay" onClick={onClose}>
      <div className="viewer-container" onClick={(e) => e.stopPropagation()}>
        <button className="close-btn" onClick={onClose} aria-label="Close modal">
          ✕
        </button>

        <div className="viewer-grid">
          {/* Left Column: Gallery & 360 Turntable Stage */}
          <div className="gallery-column">
            <div
              className={`gallery-main-row ${galleryImages.length <= 1 ? 'single-image' : ''}`}
            >
              {galleryImages.length > 1 && (
                <div className="thumbnail-rail">
                  {galleryImages.map((imgSrc, idx) => (
                    <button
                      key={idx}
                      className={`thumb-btn ${currentSlide === idx && !is360Mode ? 'active' : ''}`}
                      type="button"
                      aria-label={`Show image ${idx + 1} of ${galleryImages.length}`}
                      onClick={() => selectSlide(idx)}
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

              <div
                className={`visual-stage ${isZoomed ? 'zoomed' : ''} ${
                  isDragging ? 'is-dragging' : ''
                } ${is360Mode ? 'turntable-active-stage' : ''} ${
                  isChairPulledOut ? 'chair-pulled-out' : ''
                }`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => setIsDragging(false)}
              >
                <div className="slide-counter-badge">
                  {is360Mode
                    ? `360° Angle ${currentSlide + 1} / ${galleryImages.length}`
                    : `${currentSlide + 1} / ${galleryImages.length}`}
                </div>

                {is360Mode && (
                  <div className="turntable-mode-badge">
                    <span>🔄 Drag to Rotate 360°</span>
                  </div>
                )}

                {isOutOfStock && (
                  <div className="out-of-stock-badge">Out of Stock</div>
                )}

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
                  className="image-wrapper"
                  onMouseMove={handleImageMouseMove}
                  onClick={() => {
                    if (didSwipeRef.current || is360Mode) {
                      didSwipeRef.current = false;
                      return;
                    }
                    if (isPoojaMandir && hasSeparateOpenDoorImage) {
                      setIsDoorsOpen((prev) => !prev);
                      return;
                    }
                    const nextZoom = !isZoomed;
                    setIsZoomed(nextZoom);
                    setZoomLevel(nextZoom ? 200 : 100);
                  }}
                >
                  {isPoojaMandir && hasSeparateOpenDoorImage ? (
                    <div
                      className={`temple-door-container ${isDoorsOpen ? 'doors-open' : ''}`}
                      role="img"
                      aria-label={productTitle}
                      style={{
                        '--zoom-factor': isZoomed ? zoomLevel / 100 : 1,
                      }}
                    >
                      <img
                        src={baseImage || FALLBACK_IMAGE}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        className="product-interactive-img"
                        style={{
                          '--zoom-factor': 1,
                          transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                        }}
                      />
                      <div
                        className="inner-sanctum-bg"
                        aria-hidden="true"
                        style={{
                          backgroundImage: toCssImageUrl(resolvedOpenDoorImage),
                        }}
                      />
                      <div
                        className="temple-door-panel temple-door-left"
                        aria-hidden="true"
                        style={{
                          backgroundImage: toCssImageUrl(baseImage || FALLBACK_IMAGE),
                        }}
                      />
                      <div
                        className="temple-door-panel temple-door-right"
                        aria-hidden="true"
                        style={{
                          backgroundImage: toCssImageUrl(baseImage || FALLBACK_IMAGE),
                        }}
                      />
                    </div>
                  ) : (
                    <img
                      src={
                        isPoojaMandir && isDoorsOpen
                          ? resolvedOpenDoorImage || FALLBACK_IMAGE
                          : baseImage || FALLBACK_IMAGE
                      }
                      alt={productTitle}
                      draggable={false}
                      loading="eager"
                      onError={handleImageError}
                      className="product-interactive-img"
                      style={{
                        '--zoom-factor': isZoomed ? zoomLevel / 100 : 1,
                        '--rotation-angle': `${rotationAngle}deg`,
                        transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                      }}
                    />
                  )}
                </div>

                {galleryImages.length > 1 && !is360Mode && (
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

            {/* Bottom Inspection & 360 Mode Toolbar */}
            <div className="viewer-toolbar">
              <div className="control-group gallery-navigation">
                <button
                  type="button"
                  className={`toolbar-btn mode-toggle-btn ${is360Mode ? 'active-360' : ''}`}
                  onClick={() => setIs360Mode(!is360Mode)}
                  title="Toggle 360 Degree Turntable View"
                >
                  {is360Mode ? '🖼️ Standard View' : '🔄 360° Turntable'}
                </button>
              </div>

              <div className="control-group gallery-navigation">
                <button type="button" className="toolbar-btn" onClick={prevSlide} disabled={galleryImages.length <= 1}>
                  ‹ Prev
                </button>
                <span className="slide-hint">
                  {is360Mode ? 'Drag image horizontally to rotate' : 'Click image to zoom grain'}
                </span>
                <button type="button" className="toolbar-btn" onClick={nextSlide} disabled={galleryImages.length <= 1}>
                  Next ›
                </button>
              </div>

              <div className="control-group zoom-group">
                <button type="button" className="toolbar-btn" onClick={handleZoomOut} disabled={is360Mode}>−</button>
                <span className="zoom-label">{is360Mode ? '360°' : `${zoomLevel}%`}</span>
                <button type="button" className="toolbar-btn" onClick={handleZoomIn} disabled={is360Mode}>+</button>
              </div>
            </div>
          </div>

          {/* Right Column: Product Details, Variants, Finishes & Actions */}
          <div className="viewer-details">
            <span className="sku-badge">{displaySku}</span>
            <h2>{productTitle}</h2>
            <p className="price">₹{displayPrice.toLocaleString('en-IN')}</p>
            <p className="description">
              {product.description ||
                'High-grade solid wood furniture piece from the Mohan Furnitures showroom collection.'}
            </p>

            {variants.length > 0 && (
              <div className="finish-selector">
                <label>Select Finish & Wood Configuration</label>
                <div className="finish-pills">
                  {variants.map((v) => {
                    const variantOOS =
                      v.stock_quantity !== undefined && Number(v.stock_quantity) <= 0;
                    const variantLabel = `${v.wood_type ? `${v.wood_type} - ` : ''}${
                      v.wood_finish || v.colour || `SKU: ${v.sku}`
                    }`;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={variantOOS}
                        className={`finish-pill ${selectedVariant?.id === v.id ? 'active' : ''}`}
                        onClick={() => setSelectedVariant(v)}
                      >
                        {variantLabel}
                        {v.price != null ? ` (₹${Number(v.price).toLocaleString('en-IN')})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="finish-selector">
              <label>Teak finish</label>
              <div className="finish-pills">
                {['Natural', 'Honey', 'Walnut'].map((finish) => (
                  <button
                    key={finish}
                    type="button"
                    className={`finish-pill ${selectedFinish === finish ? 'active' : ''}`}
                    onClick={() => setSelectedFinish(finish)}
                  >
                    {finish}
                  </button>
                ))}
              </div>
            </div>

            {(isPoojaMandir || isChairOrTable) && (
              <div className="interactive-controls">
                <h3>Interactive Showcase</h3>
                {isPoojaMandir && (
                  <button
                    type="button"
                    className={`action-toggle-btn ${isDoorsOpen ? 'active' : ''}`}
                    onClick={() => setIsDoorsOpen((prev) => !prev)}
                  >
                    {isDoorsOpen ? '🚪 Close Pooja Doors' : '🚪 Open Pooja Doors'}
                  </button>
                )}
                {isChairOrTable && (
                  <button
                    type="button"
                    className={`action-toggle-btn ${isChairPulledOut ? 'active' : ''}`}
                    onClick={() => setIsChairPulledOut((prev) => !prev)}
                  >
                    {isChairPulledOut ? 'Push Chair In' : 'Pull Chair Out'}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={isOutOfStock}
              className="add-to-cart-btn"
              onClick={handleConfirmAddToCart}
            >
              {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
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