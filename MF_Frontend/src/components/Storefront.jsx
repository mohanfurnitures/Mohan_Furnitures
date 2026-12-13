import React, { useEffect, useState, useCallback } from 'react';
import API from '../api/axios';
import logoImg from '../assets/MohanFurnituresLogoV2.png';
import ProductViewer from './ProductViewer';
import '../styles/storefront/design-tokens.css';
import './Storefront.css';

const rawApiEnv = String(import.meta.env?.VITE_API_URL || '').trim();
const extractedUrl =
  rawApiEnv.match(/https?:\/\/[^\s\])]+/i)?.[0] || 'http://127.0.0.1:8000';
const API_ORIGIN = extractedUrl.replace(/\/+$/, '');

const GST_RATE = 18;
const formatINR = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
const roundTo999 = (amount) => {
  const val = Number(amount || 0);
  if (val <= 0) return 0;
  const rounded = Math.round((val + 1) / 1000) * 1000 - 1;
  return Math.max(999, rounded);
};
const PLACEHOLDER_IMG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='450' viewBox='0 0 600 450'%3E%3Crect width='600' height='450' fill='%23F2F0EB'/%3E%3Ctext x='300' y='225' text-anchor='middle' dominant-baseline='middle' fill='%23918B80' font-family='Arial' font-size='22'%3EImage unavailable%3C/text%3E%3C/svg%3E";

const HERO_SLIDES = [
  {
    url: 'https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=1600&q=80',
    alt: 'Handcrafted solid wood living room sofa and teak accent table',
  },
  {
    url: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=1600&q=80',
    alt: 'Warm solid teak wood dining table set in an ivory room',
  },
  {
    url: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1600&q=80',
    alt: 'Classic solid wood bedroom cot and handcrafted wardrobe',
  },
];

const COUNTRY_CODES = [
  { code: '+91', label: '🇮🇳 India (+91)', minDigits: 10, maxDigits: 10 },
  { code: '+1', label: '🇺🇸 US / Canada (+1)', minDigits: 10, maxDigits: 10 },
  { code: '+44', label: '🇬🇧 UK (+44)', minDigits: 7, maxDigits: 11 },
  { code: '+971', label: '🇦🇪 UAE (+971)', minDigits: 7, maxDigits: 9 },
  { code: '+966', label: '🇸🇦 Saudi Arabia (+966)', minDigits: 8, maxDigits: 9 },
  { code: '+974', label: '🇶🇦 Qatar (+974)', minDigits: 8, maxDigits: 8 },
  { code: '+965', label: '🇰🇼 Kuwait (+965)', minDigits: 8, maxDigits: 8 },
  { code: '+968', label: '🇴🇲 Oman (+968)', minDigits: 8, maxDigits: 8 },
  { code: '+65', label: '🇸🇬 Singapore (+65)', minDigits: 8, maxDigits: 8 },
  { code: '+60', label: '🇲🇾 Malaysia (+60)', minDigits: 8, maxDigits: 10 },
  { code: '+61', label: '🇦🇺 Australia (+61)', minDigits: 6, maxDigits: 9 },
  { code: '+64', label: '🇳🇿 New Zealand (+64)', minDigits: 8, maxDigits: 10 },
  { code: '+49', label: '🇩🇪 Germany (+49)', minDigits: 6, maxDigits: 13 },
  { code: '+33', label: '🇫🇷 France (+33)', minDigits: 8, maxDigits: 9 },
  { code: '+81', label: '🇯🇵 Japan (+81)', minDigits: 9, maxDigits: 10 },
];

const resolveStoreImage = (imageUrl) => {
  if (typeof imageUrl !== 'string') return PLACEHOLDER_IMG;

  const image = imageUrl.trim();
  if (!image) return PLACEHOLDER_IMG;

  if (/^\/static\/zoho_items\/[^/]+$/i.test(image)) {
    return `${API_ORIGIN}${image}`;
  }

  try {
    const parsed = new URL(image);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall through to placeholder for non-URL strings.
  }

  return PLACEHOLDER_IMG;
};

const normalizeSearchText = (value) =>
  String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const normalizeSearchToken = (token) =>
  token.length > 3 && token.endsWith('s') && !/(ss|us|is)$/.test(token)
    ? token.slice(0, -1)
    : token;

const getSearchTokens = (value) =>
  normalizeSearchText(value)
    .match(/[a-z0-9]+/g)
    ?.map(normalizeSearchToken) || [];

const getCartItemKey = (item) =>
  `${item.id}-${item.selectedVariant?.id ?? 'base'}-${item.selectedFinish ?? ''}`;

const inferCategory = (product) => {
  const rawCat = (product.category || '').trim();
  if (rawCat && rawCat.toLowerCase() !== 'general') {
    return rawCat;
  }

  const text = `${product.title || ''} ${product.product_code || ''} ${product.description || ''}`.toLowerCase();

  if (/\bmandir\b|\bpooja\b|\bpadi\b|\bgolu\b/.test(text)) return 'Pooja Mandir';
  if (/\bsofa\b|\bsettee\b|\blounger\b|\brecliner\b|\bwsof\b/.test(text)) return 'Sofas';
  if (/\bdining\b|\btable\b/.test(text)) return 'Dining Tables';
  if (/\bwardrobe\b|\balmirah\b|\bcupboard\b|\b2dw\b|\b3dw\b/.test(text)) return 'Wardrobes';
  if (/\bcot\b|\bbed\b|\bking\b|\bqueen\b/.test(text)) return 'Cots & Beds';
  if (/\bdressing\b|\bmirror\b/.test(text)) return 'Dressing Tables';
  if (/\boffice\b|\bdesk\b|\bchair\b|\bworkstation\b/.test(text)) return 'Office Furniture';

  return 'General';
};

const buildE164Phone = (dialCode, rawPhone) => {
  const codeDigits = String(dialCode || '').replace(/\D/g, '');
  let localDigits = String(rawPhone || '').trim().replace(/\D/g, '');

  if (
    codeDigits &&
    localDigits.startsWith(codeDigits) &&
    localDigits.length > codeDigits.length + 5
  ) {
    localDigits = localDigits.slice(codeDigits.length);
  }

  return {
    codeDigits,
    localDigits,
    e164: codeDigits && localDigits ? `+${codeDigits}${localDigits}` : '',
  };
};

const validatePhoneWithCountry = (dialCode, rawPhone) => {
  const { codeDigits, localDigits } = buildE164Phone(dialCode, rawPhone);

  if (!/^[1-9]\d{0,3}$/.test(codeDigits)) {
    return 'Please select a valid country code.';
  }
  if (!localDigits) {
    return 'Phone number is required.';
  }

  const matchedCountry = COUNTRY_CODES.find((c) => c.code === `+${codeDigits}`);
  const minLocal = matchedCountry ? matchedCountry.minDigits : 5;
  const maxLocal = matchedCountry ? matchedCountry.maxDigits : 13;

  if (localDigits.length < minLocal || localDigits.length > maxLocal) {
    return matchedCountry
      ? `Enter a valid ${matchedCountry.label} number (${minLocal}${minLocal === maxLocal ? '' : `–${maxLocal}`} digits).`
      : 'Enter a valid subscriber number.';
  }

  if (!/^[1-9]\d*$/.test(localDigits)) {
    return 'Phone number cannot start with 0.';
  }

  if (/^(\d)\1+$/.test(localDigits) || localDigits === '1234567890') {
    return 'Please enter a genuine contact number.';
  }

  return '';
};

const validateAddress = (rawAddress) => {
  const cleaned = String(rawAddress || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return 'Delivery address is required.';
  }
  if (cleaned.length < 15) {
    return 'Please enter a complete address (door/house no., street, area, city, and postal code).';
  }
  if (cleaned.length > 500) {
    return 'Delivery address must be 500 characters or fewer.';
  }

  const lower = cleaned.toLowerCase();
  const placeholderPhrases = [
    'no, street, area, landmark, city',
    'door no, street name',
    'street, area, city',
    'test address',
    'asdf',
    'qwerty',
    'na',
    'n/a',
    'none',
    'nil',
  ];
  if (placeholderPhrases.some((phrase) => lower === phrase || lower.startsWith('no, street'))) {
    return 'Please enter your actual delivery address instead of sample text.';
  }

  const words = cleaned.split(/[\s,.-]+/).filter(Boolean);
  if (words.length < 3) {
    return 'Include street, locality/area, and city or postal code.';
  }
  if (!/[a-zA-Z]{2,}/.test(cleaned) || !/\d/.test(cleaned)) {
    return 'Include a house/flat/plot number or postal/PIN code along with street and city.';
  }
  if (/^(.)\1{5,}$/.test(cleaned.replace(/\s/g, ''))) {
    return 'Please enter a genuine delivery address.';
  }

  return '';
};

const validateCheckoutForm = (info, dialCode) => {
  const errors = {};

  if (!info.name || !info.name.trim()) {
    errors.name = 'Full name is required.';
  } else if (info.name.trim().length < 2) {
    errors.name = 'Please enter at least 2 characters for your name.';
  } else if (!/[a-zA-Z]{2,}/.test(info.name.trim())) {
    errors.name = 'Please enter a valid customer name.';
  }

  const phoneError = validatePhoneWithCountry(dialCode, info.phone);
  if (phoneError) {
    errors.phone = phoneError;
  }

  const addressError = validateAddress(info.address);
  if (addressError) {
    errors.address = addressError;
  }

  return errors;
};

export default function Storefront() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);

  // Cart & Drawer State
  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Product Details Modal State
  const [selectedProduct, setSelectedProduct] = useState(null);

  // Checkout Flow State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(1); // 1: Form, 2: Success
  const [orderRef, setOrderRef] = useState('');
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [countryCode, setCountryCode] = useState('+91');
  const [customerInfo, setCustomerInfo] = useState({ name: '', phone: '', address: '' });
  const [checkoutErrors, setCheckoutErrors] = useState({});

  const categories = [
    'All',
    'Pooja Mandir',
    'Sofas',
    'Dining Tables',
    'Wardrobes',
    'Cots & Beds',
    'Dressing Tables',
    'Office Furniture',
    'General',
  ];

  // Auto-rotate hero furniture photographs
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const fetchProducts = useCallback(() => {
    setLoading(true);
    setCatalogError('');
    API.get('/api/products')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
        setProducts(list);
      })
      .catch((err) => {
        console.error('Failed to load store catalog:', err);
        setProducts([]);
        setCatalogError(
          err?.userMessage ||
            err?.response?.data?.detail ||
            'Unable to load active products from Zoho Books right now. Please try again.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Filter products based on category and search query
  const searchTokens = getSearchTokens(searchQuery);
  const filteredProducts = products.filter((p) => {
    const matchesCat =
      selectedCategory === 'All' ||
      inferCategory(p).toLowerCase() === selectedCategory.toLowerCase();
    const searchableTokens = new Set([
      ...getSearchTokens(p.title),
      ...getSearchTokens(p.name),
      ...getSearchTokens(p.product_code),
      ...getSearchTokens(p.sku),
      ...getSearchTokens(p.description),
    ]);
    const matchesSearch = searchTokens.every((token) => searchableTokens.has(token));
    return matchesCat && matchesSearch;
  });

  const addToCart = (productOrItem, e) => {
    if (e) e.stopPropagation();
    if (!productOrItem || productOrItem.in_stock === false) return;

    const unitPrice = Number(
      productOrItem.selectedVariant?.price ?? productOrItem.price ?? 0
    );
    const skuCode =
      productOrItem.selectedVariant?.sku ||
      productOrItem.product_code ||
      productOrItem.sku ||
      null;
    const resolvedTitle = productOrItem.title || productOrItem.name || 'Furniture Item';

    const normalizedItem = {
      ...productOrItem,
      title: resolvedTitle,
      price: unitPrice,
      product_code: skuCode,
      quantity: 1,
    };

    setCart((prevCart) => {
      const targetKey = getCartItemKey(normalizedItem);
      const existing = prevCart.find((item) => getCartItemKey(item) === targetKey);
      if (existing) {
        return prevCart.map((item) =>
          getCartItemKey(item) === targetKey
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prevCart, normalizedItem];
    });
    setIsCartOpen(true);
  };

  const updateQuantity = (itemKey, delta) => {
    setCart((prevCart) =>
      prevCart
        .map((item) => {
          if (getCartItemKey(item) === itemKey) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const handleImageFallback = (e) => {
    const img = e.currentTarget;
    if (img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = 'true';
    img.src = PLACEHOLDER_IMG;
  };

  // Frontend totals are estimates for display only.
  // The backend recalculates subtotal, GST, round-off, and final payable amount.
  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
    0
  );
  const cartGst = Math.round(((cartTotal * GST_RATE) / 100 + Number.EPSILON) * 100) / 100;
  const rawGrandTotal = Math.round((cartTotal + cartGst + Number.EPSILON) * 100) / 100;
  const cartGrandTotal = roundTo999(rawGrandTotal);
  const cartRoundOff =
    cartGrandTotal > 0
      ? Math.round((cartGrandTotal - rawGrandTotal + Number.EPSILON) * 100) / 100
      : 0;
  const cartCount = cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);

  const handleBackToCart = () => {
    setCheckoutErrors({});
    setIsCheckoutOpen(false);
    setCheckoutStep(1);
    setIsCartOpen(true);
  };

  const handleCheckoutSubmit = (e) => {
    e.preventDefault();
    if (!cart.length) return;

    const errors = validateCheckoutForm(customerInfo, countryCode);
    setCheckoutErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const { e164 } = buildE164Phone(countryCode, customerInfo.phone);
    handleRazorpayPayment({
      ...customerInfo,
      name: customerInfo.name.trim(),
      phone: e164,
      address: customerInfo.address.trim().replace(/\s+/g, ' '),
    });
  };

  const handleRazorpayPayment = async (info) => {
    if (!window.Razorpay) {
      alert('Razorpay checkout script is still loading. Please try again in a moment.');
      return;
    }

    try {
      setSubmittingCheckout(true);
      const orderRes = await API.post('/api/orders/checkout/initiate', {
        customer_name: info.name.trim(),
        customer_phone: info.phone.trim(),
        shipping_address: info.address.trim(),
        items: cart.map((item) => ({
          product_id: item.id,
          variant_id: item.selectedVariant?.id || null,
          quantity: item.quantity,
          unit_price: Number(item.price || 0),
        })),
      });

      const { order_reference, razorpay_order_id, amount, currency, key_id } = orderRes.data;
      setOrderRef(order_reference || '');

      const options = {
        key: key_id,
        amount,
        currency,
        name: 'Mohan Furnitures',
        description: 'Virugambakkam Showroom Furniture Purchase',
        image: logoImg,
        order_id: razorpay_order_id,
        handler: async (response) => {
          try {
            const verifyRes = await API.post('/api/orders/checkout/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.data?.status === 'success') {
              if (verifyRes.data.order_reference) {
                setOrderRef(verifyRes.data.order_reference);
              }
              setCheckoutStep(2);
              setCart([]);
            }
          } catch (err) {
            console.error('Payment verification error:', err);
            alert(
              err?.userMessage ||
                err?.response?.data?.detail ||
                'Payment verification failed. Please contact support.'
            );
          }
        },
        prefill: {
          name: info.name,
          contact: info.phone,
        },
        theme: {
          color: '#414B32',
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        console.error('Razorpay payment failed:', resp.error);
        alert(resp.error?.description || 'Payment failed or was cancelled.');
      });
      rzp.open();
    } catch (err) {
      console.error('Payment Error:', err);
      const detail = err?.response?.data?.detail;
      const readableError = Array.isArray(detail)
        ? detail.map((d) => d.msg).join('\n')
        : err?.userMessage || detail || 'Could not initialize gateway. Check backend connection.';
      alert(readableError);
    } finally {
      setSubmittingCheckout(false);
    }
  };

  return (
    <div
      className="mf-storefront"
      style={{
        width: '100%',
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        minHeight: '100vh',
        background: '#F7F8F6',
        color: '#392D23',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      {/* Top Header / Navbar (40% reduced height, Cart pinned top-right) */}
      <header
        className="storefront-header"
        style={{
          background: '#FFFFFF',
          borderBottom: '1px solid #E5E2D9',
          padding: '9px 5%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          boxShadow: '0 2px 12px rgba(57, 45, 35, 0.04)',
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        {/* Brand Identity */}
        <div
          className="storefront-brand"
          style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flexShrink: 0 }}
        >
          <img src={logoImg} alt="Mohan Furnitures" className="storefront-brand-logo" />
          <div className="storefront-brand-details" style={{ lineHeight: 1.15 }}>
            <span
              style={{
                display: 'block',
                fontSize: '0.65rem',
                letterSpacing: '1.2px',
                textTransform: 'uppercase',
                color: '#A77B4D',
                fontWeight: '700',
              }}
            >
              Established 70+ Years
            </span>
            <div
              style={{
                fontFamily: "'Playfair Display', serif",
                fontSize: '0.9rem',
                color: '#392D23',
                fontWeight: '600',
              }}
            >
              Virugambakkam, Chennai
            </div>
          </div>
        </div>

        {/* Live Search Bar */}
        <div
          className="storefront-search"
          style={{ flex: '1 1 260px', maxWidth: '440px', minWidth: 0 }}
        >
          <input
            type="text"
            placeholder="Search teak mandirs, sofa sets, SKUs..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '7px 14px',
              borderRadius: '20px',
              border: '1px solid #E5E2D9',
              background: '#F7F8F6',
              color: '#000000',
              WebkitTextFillColor: '#000000',
              fontSize: '0.85rem',
              outline: 'none',
            }}
          />
        </div>

        {/* Top-Right Cart Trigger Button */}
        <button
          type="button"
          className="storefront-cart-button"
          onClick={() => setIsCartOpen(true)}
          style={{
            marginLeft: 'auto',
            background: '#414B32',
            color: '#FFFFFF',
            border: 'none',
            padding: '7px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: '600',
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
            fontSize: '0.85rem',
            boxShadow: '0 3px 10px rgba(65, 75, 50, 0.2)',
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <span>🛒 Cart</span>
          {cartCount > 0 && (
            <span
              style={{
                background: '#A77B4D',
                color: '#FFFFFF',
                padding: '1px 7px',
                borderRadius: '10px',
                fontSize: '0.72rem',
                fontWeight: '700',
              }}
            >
              {cartCount}
            </span>
          )}
        </button>
      </header>

      {/* Soft Ivory & Gold Photographic Hero Banner */}
      <section className="store-hero" aria-label="Featured Furniture Showcase">
        {HERO_SLIDES.map((slide, index) => (
          <img
            key={slide.url}
            src={slide.url}
            alt={slide.alt}
            className="hero-slide-bg"
            style={{
              opacity: activeSlide === index ? 1 : 0,
              transform: activeSlide === index ? 'scale(1.02)' : 'scale(1)',
            }}
          />
        ))}
        <div className="hero-overlay" />

        <div className="hero-content">
          <span
            style={{
              display: 'inline-block',
              fontSize: '0.68rem',
              letterSpacing: '1.8px',
              textTransform: 'uppercase',
              color: '#8C6233',
              background: 'rgba(255, 253, 248, 0.88)',
              border: '1px solid #C8B08A',
              padding: '4px 14px',
              borderRadius: '999px',
              marginBottom: '10px',
              fontWeight: '700',
            }}
          >
            Handcrafted Teak & Rosewood Heritage
          </span>
          <h1
            style={{
              fontFamily: "'Playfair Display', serif",
              fontSize: 'clamp(1.7rem, 3.2vw, 2.4rem)',
              margin: '0 0 6px 0',
              fontWeight: '600',
              color: '#2C2217',
              lineHeight: 1.15,
            }}
          >
            Beautiful Furniture. Timeless Trust.
          </h1>
          <p
            style={{
              fontSize: '0.92rem',
              color: '#4A3F32',
              margin: '0 auto',
              maxWidth: '580px',
              fontWeight: '500',
            }}
          >
            Curated solid wood living, dining & pooja collections crafted in Chennai.
          </p>
        </div>

        <div className="hero-dots" role="tablist" aria-label="Hero slides">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.alt}
              type="button"
              aria-label={`View furniture slide ${idx + 1}`}
              aria-selected={activeSlide === idx}
              className={`hero-dot ${activeSlide === idx ? 'active' : ''}`}
              onClick={() => setActiveSlide(idx)}
            />
          ))}
        </div>
      </section>

      {/* Compact Category Filter Bar */}
      <div
        style={{
          background: '#FFFFFF',
          borderBottom: '1px solid #E5E2D9',
          padding: '10px 5%',
          display: 'flex',
          gap: '10px',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
        }}
      >
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            style={{
              background: selectedCategory === cat ? '#414B32' : '#F7F8F6',
              color: selectedCategory === cat ? '#FFFFFF' : '#392D23',
              border: selectedCategory === cat ? '1px solid #414B32' : '1px solid #E5E2D9',
              padding: '6px 15px',
              borderRadius: '18px',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '0.82rem',
              transition: 'all 0.2s ease',
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Product Catalog Grid (Visible immediately above the fold) */}
      <main style={{ maxWidth: '1400px', margin: '22px auto 48px', padding: '0 5%' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#77776F', fontSize: '1.05rem' }}>
            Loading exquisite showroom collection...
          </div>
        ) : catalogError ? (
          <div
            style={{
              textAlign: 'center',
              padding: '48px',
              color: '#991B1B',
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '12px',
              maxWidth: '640px',
              margin: '0 auto',
            }}
          >
            <div style={{ fontSize: '1.05rem', fontWeight: '600', marginBottom: '12px' }}>
              {catalogError}
            </div>
            <button
              type="button"
              onClick={fetchProducts}
              style={{
                background: '#414B32',
                color: '#FFFFFF',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              Retry
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#77776F', fontSize: '1.05rem' }}>
            {products.length === 0
              ? 'No active furniture products are currently available in the Zoho Books catalogue.'
              : 'No furniture pieces match your search or filter.'}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))',
              gap: '24px',
            }}
          >
            {filteredProducts.map((p) => {
              const isOutOfStock = p.in_stock === false;
              const productTitle = p.title || p.name || 'Furniture Piece';
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedProduct(p)}
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '12px',
                    border: '1px solid #E5E2D9',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                    boxShadow: '0 4px 16px rgba(57, 45, 35, 0.04)',
                    opacity: isOutOfStock ? 0.88 : 1,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-4px)';
                    e.currentTarget.style.boxShadow = '0 12px 24px rgba(57, 45, 35, 0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = '0 4px 16px rgba(57, 45, 35, 0.04)';
                  }}
                >
                  {/* Image Container with Consistent Ratio */}
                  <div
                    style={{
                      width: '100%',
                      height: '220px',
                      background: '#F7F8F6',
                      borderBottom: '1px solid #E5E2D9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '12px',
                      position: 'relative',
                    }}
                  >
                    {p.product_code && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '10px',
                          left: '10px',
                          background: '#392D23',
                          color: '#FFFFFF',
                          fontSize: '0.68rem',
                          fontWeight: '700',
                          padding: '3px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        {p.product_code}
                      </span>
                    )}
                    {isOutOfStock && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '10px',
                          right: '10px',
                          background: '#B91C1C',
                          color: '#FFFFFF',
                          fontSize: '0.68rem',
                          fontWeight: '700',
                          padding: '3px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        Out of Stock
                      </span>
                    )}
                    <img
                      src={resolveStoreImage(p.image_url)}
                      alt={productTitle}
                      onError={handleImageFallback}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  </div>

                  {/* Product Info */}
                  <div
                    style={{
                      padding: '16px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      flex: 1,
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          color: '#A77B4D',
                          fontWeight: '700',
                          textTransform: 'uppercase',
                          letterSpacing: '0.5px',
                        }}
                      >
                        {inferCategory(p)}
                      </span>
                      <h3
                        style={{
                          fontFamily: "'Playfair Display', serif",
                          fontSize: '1.08rem',
                          color: '#392D23',
                          margin: '6px 0 8px 0',
                          lineHeight: '1.35',
                        }}
                      >
                        {productTitle}
                      </h3>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: '12px',
                      }}
                    >
                      <div>
                        <span style={{ fontSize: '1.15rem', fontWeight: '700', color: '#392D23' }}>
                          {formatINR(p.price)}
                        </span>
                        <div style={{ fontSize: '0.68rem', color: '#77776F', marginTop: '2px' }}>
                          Price excludes GST
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isOutOfStock}
                        onClick={(e) => addToCart(p, e)}
                        style={{
                          background: isOutOfStock ? '#9CA3AF' : '#414B32',
                          color: '#FFFFFF',
                          border: 'none',
                          padding: '8px 14px',
                          borderRadius: '6px',
                          cursor: isOutOfStock ? 'not-allowed' : 'pointer',
                          fontWeight: '600',
                          fontSize: '0.82rem',
                        }}
                      >
                        {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {selectedProduct && (
        <ProductViewer
          key={selectedProduct.id}
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={(customizedItem) => {
            addToCart(customizedItem || selectedProduct);
            setSelectedProduct(null);
          }}
        />
      )}

      {/* Slide-out Cart Drawer */}
      {isCartOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(0,0,0,0.5)',
            zIndex: 3000,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#FFFFFF',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '-5px 0 30px rgba(0,0,0,0.1)',
            }}
          >
            {/* Drawer Header */}
            <div
              style={{
                padding: '20px 25px',
                borderBottom: '1px solid #E5E2D9',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2
                style={{
                  fontFamily: "'Playfair Display', serif",
                  fontSize: '1.3rem',
                  margin: 0,
                  color: '#392D23',
                }}
              >
                Your Shopping Cart
              </h2>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '1.2rem',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            {/* Cart Items List */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 25px' }}>
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: '#77776F' }}>
                  <p style={{ fontSize: '1.1rem', marginBottom: '10px' }}>Your cart is empty.</p>
                  <span style={{ fontSize: '0.85rem' }}>
                    Explore our teak collection and add your favorite items.
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {cart.map((item) => {
                    const itemKey = getCartItemKey(item);
                    return (
                      <div
                        key={itemKey}
                        style={{
                          display: 'flex',
                          gap: '15px',
                          alignItems: 'center',
                          borderBottom: '1px solid #F0F0E9',
                          paddingBottom: '15px',
                        }}
                      >
                        <div
                          style={{
                            width: '65px',
                            height: '65px',
                            background: '#F7F8F6',
                            borderRadius: '8px',
                            border: '1px solid #E5E2D9',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '5px',
                          }}
                        >
                          <img
                            src={resolveStoreImage(item.image_url)}
                            alt={item.title}
                            onError={handleImageFallback}
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                        </div>
                        <div style={{ flex: 1 }}>
                          <h4
                            style={{
                              fontSize: '0.95rem',
                              fontWeight: '600',
                              margin: '0 0 4px 0',
                              color: '#392D23',
                            }}
                          >
                            {item.title}
                          </h4>
                          {(item.product_code || item.selectedFinish) && (
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: '#77776F',
                                marginBottom: '2px',
                              }}
                            >
                              {[
                                item.product_code,
                                item.selectedFinish ? `${item.selectedFinish} Finish` : null,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          )}
                          <div
                            style={{
                              fontSize: '0.85rem',
                              color: '#A77B4D',
                              fontWeight: '700',
                            }}
                          >
                            ₹{Number(item.price || 0).toLocaleString('en-IN')}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              marginTop: '8px',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, -1)}
                              style={{
                                width: '24px',
                                height: '24px',
                                background: '#F0F0E9',
                                border: '1px solid #E5E2D9',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                              }}
                            >
                              -
                            </button>
                            <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, 1)}
                              style={{
                                width: '24px',
                                height: '24px',
                                background: '#F0F0E9',
                                border: '1px solid #E5E2D9',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cart Footer */}
            {cart.length > 0 && (
              <div
                style={{
                  padding: '20px 25px',
                  borderTop: '1px solid #E5E2D9',
                  background: '#F7F8F6',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                    fontSize: '0.9rem',
                    color: '#392D23',
                  }}
                >
                  <span>Subtotal (excluding GST):</span>
                  <span>{formatINR(cartTotal)}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                    fontSize: '0.9rem',
                    color: '#392D23',
                  }}
                >
                  <span>GST ({GST_RATE}%):</span>
                  <span>{formatINR(cartGst)}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '12px',
                    fontSize: '0.85rem',
                    color: '#77776F',
                  }}
                >
                  <span>Round Off:</span>
                  <span>
                    {cartRoundOff >= 0 ? '+' : '-'}
                    {formatINR(Math.abs(cartRoundOff))}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                    paddingTop: '12px',
                    borderTop: '1px solid #E5E2D9',
                    fontSize: '1.05rem',
                    fontWeight: '700',
                    color: '#392D23',
                  }}
                >
                  <span>Total payable:</span>
                  <span>{formatINR(cartGrandTotal)}</span>
                </div>
                <p
                  style={{
                    fontSize: '0.75rem',
                    color: '#77776F',
                    margin: '0 0 15px',
                    lineHeight: 1.4,
                  }}
                >
                  Product prices exclude GST. 18% GST is added and rounded to 999 at checkout.
                  Final amount is calculated by the server.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setIsCheckoutOpen(true);
                    setCheckoutStep(1);
                  }}
                  style={{
                    width: '100%',
                    background: '#414B32',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '14px',
                    borderRadius: '8px',
                    fontWeight: '600',
                    fontSize: '1rem',
                    cursor: 'pointer',
                  }}
                >
                  Proceed to Checkout →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {isCheckoutOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            zIndex: 4000,
            padding: '20px',
            overflowY: 'auto',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              maxWidth: '500px',
              width: '100%',
              maxHeight: 'calc(100vh - 40px)',
              overflowY: 'auto',
              padding: '30px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              position: 'relative',
              margin: 'auto',
              boxSizing: 'border-box',
            }}
          >
            <button
              type="button"
              onClick={() => setIsCheckoutOpen(false)}
              style={{
                position: 'absolute',
                top: '15px',
                right: '15px',
                background: 'transparent',
                border: 'none',
                fontSize: '1.2rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>

            {checkoutStep === 1 ? (
              <form onSubmit={handleCheckoutSubmit} noValidate>
                <button
                  type="button"
                  onClick={handleBackToCart}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#414B32',
                    fontWeight: '600',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    padding: 0,
                    marginBottom: '10px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  ← Back to Cart
                </button>
                <h2
                  style={{
                    fontFamily: "'Playfair Display', serif",
                    fontSize: '1.4rem',
                    color: '#392D23',
                    marginBottom: '5px',
                  }}
                >
                  Delivery & Order Details
                </h2>
                <p style={{ fontSize: '0.85rem', color: '#77776F', marginBottom: '20px' }}>
                  Mohan Furnitures Showroom Pickup & Delivery
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        marginBottom: '6px',
                      }}
                    >
                      Full Name <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rajesh Kumar"
                      value={customerInfo.name}
                      onChange={(e) => {
                        setCustomerInfo({ ...customerInfo, name: e.target.value });
                        if (checkoutErrors.name)
                          setCheckoutErrors((prev) => ({ ...prev, name: '' }));
                      }}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '10px',
                        borderRadius: '6px',
                        border: `1px solid ${checkoutErrors.name ? '#B91C1C' : '#E5E2D9'}`,
                        backgroundColor: '#ffffff',
                        color: '#000000',
                        WebkitTextFillColor: '#000000',
                      }}
                    />
                    {checkoutErrors.name && (
                      <span
                        style={{
                          color: '#B91C1C',
                          fontSize: '0.78rem',
                          marginTop: '4px',
                          display: 'block',
                        }}
                      >
                        {checkoutErrors.name}
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        marginBottom: '6px',
                      }}
                    >
                      Phone Number <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <select
                        aria-label="Country Code"
                        value={countryCode}
                        onChange={(e) => {
                          setCountryCode(e.target.value);
                          if (checkoutErrors.phone)
                            setCheckoutErrors((prev) => ({ ...prev, phone: '' }));
                        }}
                        style={{
                          padding: '10px 8px',
                          borderRadius: '6px',
                          border: `1px solid ${checkoutErrors.phone ? '#B91C1C' : '#E5E2D9'}`,
                          backgroundColor: '#ffffff',
                          color: '#000000',
                          fontWeight: '600',
                          flexShrink: 0,
                          maxWidth: '175px',
                        }}
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        required
                        maxLength={16}
                        placeholder="e.g. 98400 12345"
                        value={customerInfo.phone}
                        onChange={(e) => {
                          setCustomerInfo({ ...customerInfo, phone: e.target.value });
                          if (checkoutErrors.phone)
                            setCheckoutErrors((prev) => ({ ...prev, phone: '' }));
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          boxSizing: 'border-box',
                          padding: '10px',
                          borderRadius: '6px',
                          border: `1px solid ${checkoutErrors.phone ? '#B91C1C' : '#E5E2D9'}`,
                          backgroundColor: '#ffffff',
                          color: '#000000',
                          WebkitTextFillColor: '#000000',
                        }}
                      />
                    </div>
                    {checkoutErrors.phone && (
                      <span
                        style={{
                          color: '#B91C1C',
                          fontSize: '0.78rem',
                          marginTop: '4px',
                          display: 'block',
                        }}
                      >
                        {checkoutErrors.phone}
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        marginBottom: '6px',
                      }}
                    >
                      Delivery Address <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <textarea
                      rows="3"
                      required
                      placeholder="e.g. No. 12, Arcot Road, Virugambakkam, Chennai 600092"
                      value={customerInfo.address}
                      onChange={(e) => {
                        setCustomerInfo({ ...customerInfo, address: e.target.value });
                        if (checkoutErrors.address)
                          setCheckoutErrors((prev) => ({ ...prev, address: '' }));
                      }}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '10px',
                        borderRadius: '6px',
                        border: `1px solid ${checkoutErrors.address ? '#B91C1C' : '#E5E2D9'}`,
                        backgroundColor: '#ffffff',
                        color: '#000000',
                        WebkitTextFillColor: '#000000',
                      }}
                    />
                    {checkoutErrors.address && (
                      <span
                        style={{
                          color: '#B91C1C',
                          fontSize: '0.78rem',
                          marginTop: '4px',
                          display: 'block',
                        }}
                      >
                        {checkoutErrors.address}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      background: '#F0F0E9',
                      padding: '15px',
                      borderRadius: '8px',
                      margin: '10px 0',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '8px',
                        fontSize: '0.9rem',
                      }}
                    >
                      <span>Subtotal (excluding GST):</span>
                      <span>{formatINR(cartTotal)}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '8px',
                        fontSize: '0.9rem',
                      }}
                    >
                      <span>GST ({GST_RATE}%):</span>
                      <span>{formatINR(cartGst)}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '10px',
                        fontSize: '0.85rem',
                        color: '#77776F',
                      }}
                    >
                      <span>Round Off:</span>
                      <span>
                        {cartRoundOff >= 0 ? '+' : '-'}
                        {formatINR(Math.abs(cartRoundOff))}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        borderTop: '1px solid #D8D8CE',
                        paddingTop: '10px',
                        fontWeight: '700',
                      }}
                    >
                      <span>Total payable:</span>
                      <span>{formatINR(cartGrandTotal)}</span>
                    </div>
                    <p
                      style={{
                        fontSize: '0.75rem',
                        color: '#77776F',
                        margin: '8px 0 0',
                        lineHeight: 1.4,
                      }}
                    >
                      Final amount is calculated by the server. 18% GST and round-off to 999 are
                      applied at checkout.
                    </p>
                  </div>

                  <p
                    style={{
                      fontSize: '0.8rem',
                      color: '#5A4D41',
                      margin: '4px 0 2px',
                      lineHeight: 1.4,
                    }}
                  >
                    Policy: All orders are final. Cancellations, returns, and refunds are not
                    permitted once placed.
                  </p>
                  <p
                    style={{
                      fontSize: '0.75rem',
                      color: '#77776F',
                      margin: '0 0 10px',
                      textAlign: 'center',
                      lineHeight: 1.4,
                    }}
                  >
                    You will be redirected to Razorpay to complete your payment securely.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingCheckout || cart.length === 0}
                    style={{
                      width: '100%',
                      background: submittingCheckout ? '#77776F' : '#414B32',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '15px 18px',
                      borderRadius: '8px',
                      fontFamily: 'inherit',
                      fontWeight: '700',
                      fontSize: '1rem',
                      letterSpacing: '0.2px',
                      cursor: submittingCheckout ? 'not-allowed' : 'pointer',
                      boxShadow: '0 4px 12px rgba(65, 75, 50, 0.18)',
                    }}
                  >
                    {submittingCheckout
                      ? 'Opening secure payment...'
                      : `Proceed to Pay ${formatINR(cartGrandTotal)}`}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: '15px' }}>🎉</div>
                <h2
                  style={{
                    fontFamily: "'Playfair Display', serif",
                    fontSize: '1.5rem',
                    color: '#392D23',
                    marginBottom: '10px',
                  }}
                >
                  Order Placed Successfully!
                </h2>
                {orderRef && (
                  <p
                    style={{
                      fontSize: '0.85rem',
                      fontWeight: '700',
                      color: '#414B32',
                      marginBottom: '10px',
                    }}
                  >
                    Order Reference: {orderRef}
                  </p>
                )}
                <p
                  style={{
                    fontSize: '0.95rem',
                    color: '#55554F',
                    lineHeight: '1.6',
                    marginBottom: '25px',
                  }}
                >
                  Thank you, <b>{customerInfo.name}</b>. Our showroom team at Virugambakkam,
                  Chennai will call you shortly on <b>{customerInfo.phone}</b> to coordinate
                  delivery and white-glove setup.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setOrderRef('');
                    setIsCheckoutOpen(false);
                  }}
                  style={{
                    background: '#414B32',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '12px 25px',
                    borderRadius: '8px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Return to Storefront
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}