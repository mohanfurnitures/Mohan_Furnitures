import React, { useEffect, useRef, useState } from 'react';
import './ProductViewer.css';

const STATIC_ORIGIN = (
  import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');
const WHATSAPP_NUMBER = '919840012345';
const GST_RATE = 18;

const PLACEHOLDER_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='450' viewBox='0 0 600 450'%3E%3Crect width='600' height='450' fill='%23F2F0EB'/%3E%3Ctext x='300' y='225' text-anchor='middle' dominant-baseline='middle' fill='%23918B80' font-family='Arial' font-size='22'%3EImage unavailable%3C/text%3E%3C/svg%3E";

const formatINR = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatWholeINR = (value) =>
  `₹${Math.round(Number(value || 0)).toLocaleString('en-IN')}`;

const roundTo999 = (amount) => {
  const val = Number(amount || 0);
  if (val <= 0) return 0;
  const rounded = Math.round((val + 1) / 1000) * 1000 - 1;
  return Math.max(999, rounded);
};

const resolveMediaUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('/')) return `${STATIC_ORIGIN}${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
};

const createProductViewState = (product) => ({
  product,
  activeSlide: 0,
  mediaTab: 'photos', // 'photos' | 'videos'
  activeVideoIdx: 0,
  isZoomed: false,
  zoomLevel: 100,
  rotationAngle: 0,
  is360Mode: false,
});

const getProductImages = (product) => {
  const candidates = [
    product?.image_url,
    ...(Array.isArray(product?.view_images) ? product.view_images : []),
  ];

  const resolved = candidates
    .map(resolveMediaUrl)
    .filter(Boolean);

  const unique = [...new Set(resolved)];
  return unique.length > 0 ? unique : [PLACEHOLDER_IMAGE];
};

const getProductVideos = (product) => {
  const candidates = [
    product?.video_url,
    ...(Array.isArray(product?.videos) ? product.videos : []),
  ];

  const resolved = candidates
    .map(resolveMediaUrl)
    .filter(Boolean);

  return [...new Set(resolved)];
};

const extractSpecifications = (product) => {
  if (Array.isArray(product?.specifications) && product.specifications.length > 0) {
    return product.specifications
      .map((s) => (typeof s === 'string' ? s : `${s.label || s.key || 'Spec'}: ${s.value}`))
      .filter(Boolean);
  }
  if (typeof product?.specifications === 'string' && product.specifications.trim()) {
    return product.specifications
      .split(/\n|;/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const extractFinishes = (product) => {
  if (Array.isArray(product?.finishes) && product.finishes.length > 0) {
    return product.finishes.filter(Boolean);
  }
  if (typeof product?.finishes === 'string' && product.finishes.trim()) {
    return product.finishes.split(',').map((f) => f.trim()).filter(Boolean);
  }
  if (product?.finish) {
    return [product.finish];
  }
  return ['Natural', 'Honey', 'Walnut'];
};

export default function ProductViewer({
  product,
  onClose,
  onAddToCart,
  onBuyNow,
  isWishlisted = false,
  onToggleWishlist,
}) {
  const galleryImages = getProductImages(product);
  const videos = getProductVideos(product);
  const finishes = extractFinishes(product);
  const specifications = extractSpecifications(product);
  const variants = Array.isArray(product?.variants) ? product.variants : [];

  const [productViewState, setProductViewState] = useState(() => createProductViewState(product));
  const viewState =
    productViewState.product === product ? productViewState : createProductViewState(product);
  const activeSlide = viewState.activeSlide;
  const [linkCopied, setLinkCopied] = useState(false);

  const buildProductShareUrl = () => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('product', String(product?.id ?? ''));
    return url.toString();
  };

  const handleShareProduct = async () => {
    const shareUrl = buildProductShareUrl();
    if (!shareUrl) return;
    const shareTitle = `${product?.name || 'Product'} - Mohan Furnitures`;
    const shareText = `Check out ${product?.name || 'this furniture piece'} at Mohan Furnitures.`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        setLinkCopied(true);
        window.setTimeout(() => setLinkCopied(false), 2500);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      // Clipboard permission denied; leave gracefully.
    }
  };
  const mediaTab = viewState.mediaTab;
  const activeVideoIdx = viewState.activeVideoIdx;
  const isZoomed = viewState.isZoomed;
  const zoomLevel = viewState.zoomLevel;
  const rotationAngle = viewState.rotationAngle;
  const is360Mode = viewState.is360Mode;
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  const resolvedOosMode = product?.outOfStockMode || (typeof window !== 'undefined' && localStorage.getItem('mf_out_of_stock_mode')) || 'hide';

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
  const setMediaTab = (tab) =>
    updateProductView({
      mediaTab: tab,
      isZoomed: false,
      zoomLevel: 100,
      is360Mode: false,
    });
  const setActiveVideoIdx = (idx) =>
    updateProductView({ activeVideoIdx: idx });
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
      mediaTab: 'photos',
      is360Mode: typeof value === 'function' ? value(current.is360Mode) : value,
      isZoomed: value ? false : current.isZoomed,
    }));

  // Swipe / Drag State
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const didSwipeRef = useRef(false);

  // Interactive, Variant & Customisation States
  const [isChairPulledOut, setIsChairPulledOut] = useState(false);
  const [selectedFinish, setSelectedFinish] = useState(finishes[0] || 'Natural');
  const [selectedVariant, setSelectedVariant] = useState(variants[0] || null);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const [customSubmitted, setCustomSubmitted] = useState(false);

  useEffect(() => {
    const nextFinishes = extractFinishes(product);
    setIsChairPulledOut(false);
    setSelectedFinish(nextFinishes[0] || 'Natural');
    setSelectedVariant(
      Array.isArray(product?.variants) && product.variants.length > 0 ? product.variants[0] : null
    );
    setShowCustomModal(false);
    setCustomNote('');
    setCustomSubmitted(false);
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
    updateProductView({
      mediaTab: 'photos',
      activeSlide: index,
      ...(!is360Mode ? { isZoomed: false, zoomLevel: 100, rotationAngle: 0 } : {}),
    });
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
      if (mediaTab === 'photos' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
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
      if (e.key === 'Escape') {
        if (showCustomModal) setShowCustomModal(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [galleryImages.length, onClose, product, is360Mode, mediaTab, showCustomModal]);

  const handlePointerDown = (e) => {
    if (mediaTab !== 'photos' || isZoomed || (e.target instanceof Element && e.target.closest('button'))) return;
    didSwipeRef.current = false;
    setIsDragging(true);
    startXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || isZoomed || mediaTab !== 'photos') return;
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

  const handleImageMouseMove = (e) => {
    if (is360Mode || mediaTab !== 'photos') return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomPos({ x, y });
  };

  const handleZoomIn = () => {
    if (mediaTab !== 'photos') return;
    if (is360Mode) setIs360Mode(false);
    setZoomLevel((prev) => Math.min(prev + 50, 250));
    setIsZoomed(true);
  };

  const handleZoomOut = () => {
    if (mediaTab !== 'photos') return;
    const next = Math.max(zoomLevel - 50, 100);
    setZoomLevel(next);
    if (next === 100) setIsZoomed(false);
  };

  const handleImageError = (e) => {
    const image = e.currentTarget;
    if (image.dataset.fallbackApplied || image.getAttribute('src') === PLACEHOLDER_IMAGE) return;
    image.dataset.fallbackApplied = 'true';
    image.src = PLACEHOLDER_IMAGE;
  };

  if (!product) return null;

  const productTitle = product.title || product.name || 'Mohan Furnitures Item';
  const displaySku =
    selectedVariant?.sku || product.product_code || product.sku || 'MF-SKU-001';

  const variantStock =
    selectedVariant && selectedVariant.stock_quantity !== undefined
      ? Number(selectedVariant.stock_quantity)
      : null;
  const productStock =
    product.stock_quantity !== undefined && product.stock_quantity !== null
      ? Number(product.stock_quantity)
      : null;
  const resolvedStockQty = variantStock !== null ? variantStock : productStock;

  const isOutOfStock =
    product.in_stock === false || (resolvedStockQty !== null && resolvedStockQty <= 0);

  // Pricing: Base Zoho/Catalog price vs. Offer Price, Original MRP, Savings & 18% GST-inclusive figure
  const baseZohoPrice = Number(selectedVariant?.price ?? product.price ?? 0);
  const rawOfferPrice = Number(product.offer_price ?? 0);
  const activeBasePrice = rawOfferPrice > 0 ? rawOfferPrice : baseZohoPrice;

  const rawOriginalPrice = Number(
    product.mrp ?? product.original_price ?? product.compare_at_price ?? 0
  );
  const hasOriginalStrike = rawOriginalPrice > activeBasePrice;
  const savingsAmount = hasOriginalStrike ? Math.max(0, rawOriginalPrice - activeBasePrice) : 0;
  const derivedGstInclusivePrice =
    Math.round((activeBasePrice * (1 + GST_RATE / 100) + Number.EPSILON) * 100) / 100;
  const finalAllInclusivePrice =
    activeBasePrice > 0 ? roundTo999(derivedGstInclusivePrice) : 0;

  const dimensionsText =
    product.dimensions || 'Dimensions available on showroom specification sheet';
  const materialText =
    selectedVariant?.wood_type || product.material || 'Seasoned Solid Wood';
  const deliveryText =
    product.delivery_timeline ||
    (isOutOfStock
      ? 'Standard dispatch: 7–14 business days'
      : 'Ready Stock: 3–5 business days (Chennai)');

  const currentSlide = Math.min(activeSlide, galleryImages.length - 1);
  const baseImage = galleryImages[currentSlide];
  const currentVideoUrl = videos[Math.min(activeVideoIdx, Math.max(0, videos.length - 1))];
  const isChairOrTable =
    productTitle.toLowerCase().includes('chair') ||
    productTitle.toLowerCase().includes('table');

  const buildPayload = () => ({
    ...product,
    title: productTitle,
    name: productTitle,
    price: activeBasePrice,
    gst_inclusive_price: derivedGstInclusivePrice,
    product_code: displaySku,
    selectedVariant,
    selectedFinish,
  });

  const handleConfirmAddToCart = () => {
    if (isOutOfStock) return;
    onAddToCart?.(buildPayload());
    onClose();
  };

  const handleConfirmBuyNow = () => {
    if (isOutOfStock) return;
    const payload = buildPayload();
    if (onBuyNow) {
      onBuyNow(payload);
    } else {
      onAddToCart?.(payload);
    }
    onClose();
  };

  const handleCustomEnquirySubmit = (e) => {
    e.preventDefault();
    const summary = `Hello Mohan Furnitures, I would like a customisation enquiry for "${productTitle}" (SKU: ${displaySku}, Finish: ${selectedFinish}).${
      customNote.trim() ? ` Requirements: ${customNote.trim()}` : ''
    }`;
    setCustomSubmitted(true);
    window.open(
      `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(summary)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="viewer-overlay" onClick={onClose}>
      <div className="viewer-container" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="close-btn" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose?.(); }} aria-label="Close modal">
          ✕
        </button>

        <div className="viewer-grid">
          {/* Left Column: Photo Gallery, MP4 Video & 360 Turntable Stage */}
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
                        const nextZoom = !isZoomed;
                        setIsZoomed(nextZoom);
                        setZoomLevel(nextZoom ? 200 : 100);
                      }}
                    >
                      <img
                        src={baseImage || PLACEHOLDER_IMAGE}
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

          {/* Right Column: Pricing, Stock, Delivery, Specs, Finishes & Actions */}
          <div className="viewer-details">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="sku-badge">{displaySku}</span>
              <span
                style={{
                  padding: '4px 9px',
                  borderRadius: '4px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  background: isOutOfStock ? '#fee2e2' : '#eaf4ec',
                  color: isOutOfStock ? '#b91c1c' : '#246b3b',
                }}
              >
                {isOutOfStock
                  ? 'Out of Stock'
                  : resolvedStockQty !== null
                    ? `In Stock (${resolvedStockQty} units)`
                    : 'In Stock (Ready to Dispatch)'}
              </span>
            </div>

            <h2>{productTitle}</h2>

            {/* Pricing Block: Final All-Inclusive Price, Tagline, Base/MRP & Savings */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                background: '#f5f2ea',
                border: '1px solid #e4ddd0',
                marginBottom: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                <span className="price" style={{ margin: 0 }}>
                  {formatWholeINR(finalAllInclusivePrice)}
                </span>
                {hasOriginalStrike && (
                  <span
                    style={{
                      fontSize: '0.9rem',
                      color: '#8c8479',
                      textDecoration: 'line-through',
                    }}
                  >
                    MRP {formatWholeINR(roundTo999(Math.round((rawOriginalPrice * (1 + GST_RATE / 100) + Number.EPSILON) * 100) / 100))}
                  </span>
                )}
              </div>

              <div
                style={{
                  marginTop: '3px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#2b6e3e',
                }}
              >
                Inclusive of all taxes
              </div>

              <div
                style={{
                  marginTop: '6px',
                  fontSize: '0.78rem',
                  color: '#6b6257',
                }}
              >
                {rawOfferPrice > 0 ? 'Offer base' : 'Base price'}: {formatWholeINR(activeBasePrice)} + {GST_RATE}% GST ({formatINR(derivedGstInclusivePrice)}) rounded to 999
              </div>

              {savingsAmount > 0 && (
                <div style={{ marginTop: '4px', fontSize: '0.8rem', fontWeight: 700, color: '#9b7342' }}>
                  You save {formatWholeINR(savingsAmount)} on base/MRP price
                </div>
              )}
            </div>

            {/* Delivery Timeline */}
            <div
              style={{
                fontSize: '0.84rem',
                color: '#4a4137',
                marginBottom: '12px',
                fontWeight: 600,
              }}
            >
              🚚 Expected Delivery: {deliveryText}
            </div>

            <p className="description">
              {product.description ||
                'High-grade solid wood furniture piece from the Mohan Furnitures showroom collection.'}
            </p>

            {/* Dimensions, Material & Specifications */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                background: '#fdfbf7',
                border: '1px solid #e6dfd5',
                marginBottom: '16px',
                fontSize: '0.84rem',
                color: '#392d23',
              }}
            >
              <div style={{ marginBottom: '6px' }}>
                <strong>Dimensions:</strong> {dimensionsText}
              </div>
              <div style={{ marginBottom: specifications.length > 0 ? '8px' : 0 }}>
                <strong>Material:</strong> {materialText}
              </div>
              {specifications.length > 0 && (
                <div>
                  <strong>Specifications:</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0, color: '#514638' }}>
                    {specifications.map((spec, i) => (
                      <li key={i} style={{ marginBottom: '3px' }}>
                        {spec}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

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
              <label>Finish</label>
              <div className="finish-pills">
                {finishes.map((finish) => (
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

            {isChairOrTable && (
              <div className="interactive-controls">
                <h3>Interactive Showcase</h3>
                <button
                  type="button"
                  className={`action-toggle-btn ${isChairPulledOut ? 'active' : ''}`}
                  onClick={() => setIsChairPulledOut((prev) => !prev)}
                >
                  {isChairPulledOut ? 'Push Chair In' : 'Pull Chair Out'}
                </button>
              </div>
            )}

            {/* Primary Actions: Add to Cart + Buy Now (or Enquire Now / Notify Me when Out of Stock) */}
            {isOutOfStock && resolvedOosMode === 'enquire' ? (
              <button
                type="button"
                className="add-to-cart-btn"
                style={{ marginTop: 0, background: '#9b7342' }}
                onClick={() => {
                  const title = product?.title || product?.name || 'Furniture Collection';
                  const sku = product?.product_code || product?.sku ? ` (SKU: ${product.product_code || product.sku})` : '';
                  const msg = `Hello Mohan Furnitures, I would like to enquire about "${title}"${sku}.`;
                  window.open(`https://wa.me/919840012345?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                }}
              >
                Enquire Now
              </button>
            ) : isOutOfStock && resolvedOosMode === 'notify' ? (
              <button
                type="button"
                className="add-to-cart-btn"
                style={{ marginTop: 0, background: '#241E18' }}
                onClick={() => {
                  const contact = window.prompt('Enter your phone number or email to be notified when restocked:');
                  if (contact && contact.trim()) {
                    try {
                      const existing = JSON.parse(localStorage.getItem('mf_restock_alerts') || '[]');
                      existing.unshift({
                        productId: product?.id,
                        productTitle: product?.title || product?.name || 'Furniture Item',
                        sku: product?.product_code || product?.sku || '',
                        contact: contact.trim(),
                        createdAt: new Date().toISOString(),
                      });
                      localStorage.setItem('mf_restock_alerts', JSON.stringify(existing));
                    } catch {
                      // Ignore storage errors
                    }
                    alert('We have saved your restock notification request.');
                  }
                }}
              >
                Notify Me
              </button>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  disabled={isOutOfStock}
                  className="add-to-cart-btn"
                  style={{ marginTop: 0 }}
                  onClick={handleConfirmAddToCart}
                >
                  {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  disabled={isOutOfStock}
                  className="add-to-cart-btn"
                  style={{ marginTop: 0, background: '#9b7342' }}
                  onClick={handleConfirmBuyNow}
                >
                  {isOutOfStock ? 'Unavailable' : 'Buy Now'}
                </button>
              </div>
            )}

            {/* Secondary Actions: Wishlist + Customisation Enquiry + Share Link */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px', marginTop: '10px' }}>
              <button
                type="button"
                className="finish-pill"
                style={{ width: '100%', fontWeight: 600, whiteSpace: 'nowrap', fontSize: '0.82rem', padding: '9px 10px' }}
                onClick={() => onToggleWishlist?.(product.id)}
              >
                {isWishlisted ? '♥ Saved in Wishlist' : '♡ Add to Wishlist'}
              </button>
              <button
                type="button"
                className="finish-pill"
                style={{ width: '100%', fontWeight: 600, whiteSpace: 'nowrap', fontSize: '0.82rem', padding: '9px 10px' }}
                onClick={() => {
                  setCustomSubmitted(false);
                  setShowCustomModal((prev) => !prev);
                }}
              >
                ✨ Customisation Enquiry
              </button>
              <button
                type="button"
                className="finish-pill"
                style={{
                  width: '100%',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  fontSize: '0.82rem',
                  padding: '9px 10px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.82rem',
                  padding: '9px 10px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.82rem',
                  padding: '9px 10px',
                  borderColor: linkCopied ? '#2b6e3e' : undefined,
                  color: linkCopied ? '#2b6e3e' : undefined,
                }}
                onClick={handleShareProduct}
              >
                {linkCopied ? '✓ Link Copied' : '🔗 Share Link'}
              </button>
            </div>

            {showCustomModal && (
              <form
                onSubmit={handleCustomEnquirySubmit}
                style={{
                  marginTop: '12px',
                  padding: '12px',
                  borderRadius: '8px',
                  background: '#f7f4ec',
                  border: '1px solid #dfd6c3',
                }}
              >
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: '#392d23',
                    marginBottom: '6px',
                  }}
                >
                  Custom Size, Wood Polish or Carving Notes
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Need 42 in width with brass bell fittings..."
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '8px',
                    borderRadius: '6px',
                    border: '1px solid #d5c9b8',
                    fontSize: '0.84rem',
                    marginBottom: '8px',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="finish-pill"
                    onClick={() => setShowCustomModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="add-to-cart-btn"
                    style={{ width: 'auto', minHeight: '34px', padding: '0 14px', marginTop: 0, fontSize: '0.82rem' }}
                  >
                    Send on WhatsApp
                  </button>
                </div>
                {customSubmitted && (
                  <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: '#2b6e3e', fontWeight: 600 }}>
                    Opened WhatsApp enquiry with your customisation notes.
                  </p>
                )}
              </form>
            )}

            <div className="craft-badge">
              <span>70+ years of teak craftsmanship • Virugambakkam, Chennai</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
