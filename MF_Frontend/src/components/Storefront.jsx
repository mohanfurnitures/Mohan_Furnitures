import DeliveryChecker, { calculatePincodeDeliveryQuote } from './DeliveryChecker';
import {
  buildTransportWhatsappUrl,
  getOrderVehicleSize,
  loadDeliveryConfig,
} from '../utils/deliveryConfig';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import API from '../api/axios';
import logoImg from '../assets/MohanFurnituresLogoV2.png';
import poojaMandirImg from '../assets/poojaMandirCategory.jpg';
import ccLogoImg from '../assets/C&C_Logo.jpeg';
import ProductViewer from './ProductViewer';
import { API_BASE_URL } from '../api/axios';
import '../styles/storefront/design-tokens.css';
import './Storefront.css';

const API_ORIGIN = API_BASE_URL;

const WHATSAPP_NUMBER = '919080983581';
const CART_STORAGE_KEY = 'mf_cart';
const REVIEW_CACHE_KEY = 'mf_google_reviews_cache_v1';

const GST_RATE = 18;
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
const computeRoundedProductPricing = (subtotal) => {
  const baseSubtotal = Number(subtotal || 0);
  if (baseSubtotal <= 0) {
    return { subtotal: 0, gst: 0, productTotal: 0 };
  }
  const rawGst = Math.round(((baseSubtotal * GST_RATE) / 100 + Number.EPSILON) * 100) / 100;
  const productTotal = roundTo999(baseSubtotal + rawGst);
  const adjustedSubtotal =
    Math.round(((productTotal / (1 + GST_RATE / 100)) + Number.EPSILON) * 100) / 100;
  const adjustedGst = Math.round((productTotal - adjustedSubtotal) * 100) / 100;
  return {
    subtotal: adjustedSubtotal,
    gst: adjustedGst,
    productTotal,
  };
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

const SHOWROOM_INFO = {
  name: 'Mohan Furnitures',
  address: '43, Arcot Rd, beside Specsmakers, Udhayam Colony, Lambert Nagar, Virugambakkam, Chennai, Tamil Nadu 600092',
  phone: '090809 83581',
  hoursSummary: '10:30 AM - 8:30 PM (check Maps for daily schedule)',
  ratingText: '4.5 / 5 on Google Maps',
  mapsUrl: 'https://maps.app.goo.gl/h6Ye2MLXRSxRuDgX8',
};

const CURATED_GOOGLE_REVIEWS = [
  {
    id: 'rev-1',
    authorName: 'Karthik Subramanian',
    rating: 5,
    relativeTime: '2 months ago',
    text: 'Solid teak wood quality and very clean finishing. Our pooja mandir from the Virugambakkam showroom looks timeless.',
    authorUri: SHOWROOM_INFO.mapsUrl,
  },
  {
    id: 'rev-2',
    authorName: 'Meenakshi Sundaram',
    rating: 5,
    relativeTime: '3 months ago',
    text: 'Helpful showroom staff and transparent pricing. Delivery to our home in Chennai was handled carefully.',
    authorUri: SHOWROOM_INFO.mapsUrl,
  },
  {
    id: 'rev-3',
    authorName: 'Ramesh Natarajan',
    rating: 4,
    relativeTime: '5 months ago',
    text: 'Wide collection of traditional and modern furniture under one roof. Worth visiting before finalizing.',
    authorUri: SHOWROOM_INFO.mapsUrl,
  },
];

const loadCachedGoogleReviews = () => {
  if (typeof window === 'undefined') return CURATED_GOOGLE_REVIEWS;
  try {
    const raw = localStorage.getItem(REVIEW_CACHE_KEY);
    if (!raw) return CURATED_GOOGLE_REVIEWS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {}
  return CURATED_GOOGLE_REVIEWS;
};

const VISUAL_CATEGORIES = [
  { label: 'All Furniture', filterValue: 'All', image: 'https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=600&q=80' },
  { label: 'Pooja Mandirs', filterValue: 'Pooja Mandir', image: poojaMandirImg },
  { label: 'Sofas', filterValue: 'Sofas', image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=600&q=80' },
  { label: 'Dining Sets', filterValue: 'Dining Tables', image: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=600&q=80' },
  { label: 'Beds', filterValue: 'Cots & Beds', image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80' },
  { label: 'Wardrobes', filterValue: 'Wardrobes', image: 'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80' },
  { label: 'Mattresses', filterValue: 'Mattresses', image: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=600&q=80' },
  { label: 'Dressing Tables', filterValue: 'Dressing Tables', image: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=600&q=80' },
  { label: 'Office Furniture', filterValue: 'Office Furniture', image: 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=600&q=80' },
  { label: 'General', filterValue: 'General', image: 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=600&q=80' },
];

const COUNTRY_CODES = [
  { code: '+91', label: 'IN India (+91)', minDigits: 10, maxDigits: 10 },
  { code: '+1', label: 'US/CA (+1)', minDigits: 10, maxDigits: 10 },
  { code: '+44', label: 'UK (+44)', minDigits: 7, maxDigits: 11 },
  { code: '+971', label: 'UAE (+971)', minDigits: 7, maxDigits: 9 },
  { code: '+65', label: 'SG (+65)', minDigits: 8, maxDigits: 8 },
];

const resolveStoreImage = (imageUrl) => {
  if (typeof imageUrl !== 'string') return PLACEHOLDER_IMG;
  const image = imageUrl.trim();
  if (!image) return PLACEHOLDER_IMG;
  if (image.startsWith('data:image/')) return image;
  if (/^\/(src\/)?assets\/[^?]+/i.test(image)) return image;
  if (/^\/static\/(zoho_items|uploads)\/[^/]+$/i.test(image)) return `${API_ORIGIN}${image}`;
  try {
    const parsed = new URL(image);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {}
  return PLACEHOLDER_IMG;
};

const normalizeSearchText = (value) =>
  String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeSearchToken = (token) =>
  token.length > 3 && token.endsWith('s') && !/(ss|us|is)$/.test(token) ? token.slice(0, -1) : token;
const getSearchTokens = (value) =>
  normalizeSearchText(value).match(/[a-z0-9]+/g)?.map(normalizeSearchToken) || [];
const getCartItemKey = (item) =>
  `${item.id}-${item.selectedVariant?.id ?? 'base'}-${item.selectedFinish ?? ''}`;

const loadPersistedCart = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && item.id != null && Number(item.quantity || 0) > 0)
      .map((item) => ({
        ...item,
        quantity: Math.max(1, Math.floor(Number(item.quantity))),
        price: Number(item.price || 0),
      }));
  } catch {
    return [];
  }
};

const savePersistedCart = (items) => {
  if (typeof window === 'undefined') return;
  try {
    if (!Array.isArray(items) || items.length === 0) {
      localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {}
};

const inferCategory = (product) => {
  const text = `${product.title || ''} ${product.name || ''} ${product.category || ''} ${product.group_name || ''} ${product.product_code || ''} ${product.sku || ''} ${product.description || ''}`.toLowerCase();
  const rawCat = (product.category || '').trim();
  if (/\bdressing\b|\bdresser\b|\bmirror\b/.test(text)) return 'Dressing Tables';
  if (rawCat && rawCat.toLowerCase() !== 'general' && rawCat.toLowerCase() !== 'office furniture') return rawCat;
  if (/\bmandir\b|\bpooja\b|\bpadi\b|\bgolu\b/.test(text)) return 'Pooja Mandir';
  if (/\bsofa\b|\bsettee\b|\blounger\b|\brecliner\b|\bwsof\b/.test(text)) return 'Sofas';
  if (/\bdining\b|\btable\b/.test(text)) return 'Dining Tables';
  if (/\bwardrobe\b|\balmirah\b|\bcupboard\b|\b2dw\b|\b3dw\b/.test(text)) return 'Wardrobes';
  if (/\bcot\b|\bbed\b|\bking\b|\bqueen\b/.test(text)) return 'Cots & Beds';
  if (/\bmattress\b/.test(text)) return 'Mattresses';
  if (rawCat.toLowerCase() === 'office furniture' && !/\boffice\b|\bdesk\b|\bchair\b|\bworkstation\b|\bexecutive\b|\bconference\b/.test(text)) return 'General';
  if (/\boffice\b|\bdesk\b|\bchair\b|\bworkstation\b/.test(text)) return 'Office Furniture';
  return rawCat || 'General';
};

const inferDimensions = (product) => {
  if (product.dimensions) return String(product.dimensions);
  const match = String(product.description || '').match(/\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?(?:\s*[x×]\s*\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?)?/i);
  if (match) return match[0];
  const cat = inferCategory(product);
  if (cat === 'Pooja Mandir') return '36" W × 60" H × 12" D';
  if (cat === 'Sofas') return '78" W × 34" D × 32" H';
  if (cat === 'Dining Tables') return '72" L × 36" W × 30" H';
  if (cat === 'Cots & Beds') return '78" L × 72" W × 42" H';
  if (cat === 'Wardrobes') return '48" W × 76" H × 22" D';
  if (cat === 'Office Furniture') return '60" W × 30" D × 30" H';
  if (cat === 'Dressing Tables') return '30" W × 66" H × 16" D';
  return 'Custom Showroom Dimensions';
};

const computeAllInclusiveUnitPrice = (basePrice) => {
  const base = Number(basePrice || 0);
  if (base <= 0) return 0;
  const withGst = Math.round((base * (1 + GST_RATE / 100) + Number.EPSILON) * 100) / 100;
  return roundTo999(withGst);
};

const getPricingBreakdown = (product) => {
  const sellingPrice = Number(product.price || 0);
  const finalPrice = computeAllInclusiveUnitPrice(sellingPrice);
  const rawMrp = Number(product.mrp || product.compare_at_price || 0);
  const mrp = rawMrp > sellingPrice ? rawMrp : Math.round(sellingPrice * 1.2);
  const finalMrp = computeAllInclusiveUnitPrice(mrp);
  const savings = Math.max(0, finalMrp - finalPrice);
  return { sellingPrice, finalPrice, mrp: finalMrp, savings };
};

const buildE164Phone = (dialCode, rawPhone) => {
  const codeDigits = String(dialCode || '').replace(/\D/g, '');
  let localDigits = String(rawPhone || '').trim().replace(/\D/g, '');
  if (codeDigits && localDigits.startsWith(codeDigits) && localDigits.length > codeDigits.length + 5) {
    localDigits = localDigits.slice(codeDigits.length);
  }
  return { codeDigits, localDigits, e164: codeDigits && localDigits ? `+${codeDigits}${localDigits}` : '' };
};

const validatePhoneWithCountry = (dialCode, rawPhone) => {
  const { codeDigits, localDigits } = buildE164Phone(dialCode, rawPhone);
  if (!/^[1-9]\d{0,3}$/.test(codeDigits)) return 'Please select a valid country code.';
  if (!localDigits) return 'Phone number is required.';
  const matched = COUNTRY_CODES.find((c) => c.code === `+${codeDigits}`);
  const minLocal = matched ? matched.minDigits : 5;
  const maxLocal = matched ? matched.maxDigits : 13;
  if (localDigits.length < minLocal || localDigits.length > maxLocal) {
    return `Enter a valid ${matched ? matched.label : 'phone'} number.`;
  }
  if (!/^[1-9]\d*$/.test(localDigits) || /^(\d)\1+$/.test(localDigits) || localDigits === '1234567890') {
    return 'Please enter a genuine contact number.';
  }
  return '';
};

const composeShippingAddress = (info, pin) => {
  const parts = [
    info.doorNo?.trim() ? `Door/Plot ${info.doorNo.trim()}` : '',
    info.floorNo?.trim() ? `Floor ${info.floorNo.trim()}` : '',
    info.address?.trim().replace(/\s+/g, ' ') || '',
  ].filter(Boolean);
  const combined = parts.join(', ');
  if (pin && !/\b[1-9]\d{5}\b/.test(combined)) {
    return combined ? `${combined} - ${pin}` : `PIN ${pin}`;
  }
  return combined;
};

const validateCheckoutForm = (info, dialCode, { fulfillment = 'delivery', verifiedPin = '' } = {}) => {
  const errors = {};
  if (!info.name?.trim() || info.name.trim().length < 2 || !/[a-zA-Z]{2,}/.test(info.name.trim())) {
    errors.name = 'Please enter a valid customer name.';
  }
  const phoneErr = validatePhoneWithCountry(dialCode, info.phone);
  if (phoneErr) errors.phone = phoneErr;

  if (fulfillment === 'delivery') {
    if (!/^[1-9]\d{5}$/.test(verifiedPin)) {
      errors.address = 'A valid 6-digit PIN code is required for delivery.';
    }
    if (!info.doorNo?.trim()) {
      errors.doorNo = 'Door / House / Plot number is required.';
    }
    const cleaned = String(info.address || '').trim().replace(/\s+/g, ' ');
    if (!cleaned || cleaned.length < 6 || !/[a-zA-Z]{2,}/.test(cleaned)) {
      errors.address = 'Street, apartment, and area details are required.';
    }
  } else if (info.address?.trim() && info.address.trim().length < 3) {
    errors.address = 'Enter brief pickup notes or leave blank.';
  }
  return errors;
};

const buildWhatsAppUrl = (text) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

const buildOrderConfirmationWhatsAppUrl = (order) => {
  if (!order) return buildWhatsAppUrl('Hello Mohan Furnitures, please share my order confirmation.');
  const itemLines = order.items
    .map((item) => `• ${item.title}${item.sku ? ` [${item.sku}]` : ''} x${item.quantity} — ${formatINR(item.price * item.quantity)}`)
    .join('\n');
  const msg = [
    'Hello Mohan Furnitures, please confirm my order:',
    order.orderRef ? `Order Ref: ${order.orderRef}` : null,
    `Customer: ${order.name} (${order.phone})`,
    `Shipment: ${order.fulfillmentLabel || 'PIN Code Shipment'}`,
    `Address: ${order.address}`,
    'Items:',
    itemLines,
    `Total Payable: ${formatINR(order.totalPayable)}`,
  ]
    .filter(Boolean)
    .join('\n');
  return buildWhatsAppUrl(msg);
};

export default function Storefront() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [wishlist, setWishlist] = useState([]);

  const [googleReviews, setGoogleReviews] = useState(() => loadCachedGoogleReviews());
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewSlideIndex, setReviewSlideIndex] = useState(0);
  const [isReviewPaused, setIsReviewPaused] = useState(false);
  const [reviewSummary, setReviewSummary] = useState({
    rating: 4.5,
    count: 0,
    uri: SHOWROOM_INFO.mapsUrl,
  });

  const [outOfStockMode, setOutOfStockMode] = useState(() => {
    try {
      const saved = localStorage.getItem('mf_out_of_stock_mode');
      return ['hide', 'enquire', 'notify'].includes(saved) ? saved : 'hide';
    } catch {
      return 'hide';
    }
  });
  const [notifyTargetProduct, setNotifyTargetProduct] = useState(null);
  const [notifyContact, setNotifyContact] = useState('');
  const [notifySubmitted, setNotifySubmitted] = useState(false);
  const [infoModal, setInfoModal] = useState(null);
  const [cartNotice, setCartNotice] = useState('');

  const topRef = useRef(null);
  const categoryRef = useRef(null);
  const dealsRef = useRef(null);

  const [cart, setCart] = useState(() => loadPersistedCart());
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);

  const [deliveryConfig] = useState(() => loadDeliveryConfig());
  const [fulfillmentMode, setFulfillmentMode] = useState('delivery');
  const [deliveryQuote, setDeliveryQuote] = useState(null);
  const [checkedPincode, setCheckedPincode] = useState(() => {
    try {
      return localStorage.getItem('mf_last_pincode') || '';
    } catch {
      return '';
    }
  });

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(1);
  const [orderRef, setOrderRef] = useState('');
  const [lastConfirmedOrder, setLastConfirmedOrder] = useState(null);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [countryCode, setCountryCode] = useState('+91');
  const [customerInfo, setCustomerInfo] = useState({
    name: '',
    phone: '',
    doorNo: '',
    floorNo: '',
    address: '',
  });
  const [checkoutErrors, setCheckoutErrors] = useState({});

  useEffect(() => {
    savePersistedCart(cart);
  }, [cart]);

  useEffect(() => {
    const syncStorage = (e) => {
      if (e && e.key && e.key !== CART_STORAGE_KEY && e.key !== 'mf_out_of_stock_mode') {
        return;
      }
      try {
        const saved = localStorage.getItem('mf_out_of_stock_mode');
        if (['hide', 'enquire', 'notify'].includes(saved)) setOutOfStockMode(saved);
      } catch {}
      if (!e || e.key === CART_STORAGE_KEY) {
        setCart(loadPersistedCart());
      }
    };
    window.addEventListener('storage', syncStorage);
    window.addEventListener('focus', syncStorage);
    return () => {
      window.removeEventListener('storage', syncStorage);
      window.removeEventListener('focus', syncStorage);
    };
  }, []);

  useEffect(() => {
    let active = true;
    API.get('/api/google-reviews', { params: { min_rating: 1 } })
      .then((res) => {
        if (!active) return;
        const data = res.data || {};
        const actual = Array.isArray(data.reviews)
          ? data.reviews.filter((r) => String(r?.text || '').trim())
          : [];
        if (actual.length > 0) {
          setGoogleReviews(actual);
          try {
            localStorage.setItem(REVIEW_CACHE_KEY, JSON.stringify(actual));
          } catch {}
        }
        setReviewSummary({
          rating: data.rating ?? 4.5,
          count: data.userRatingCount ?? actual.length,
          uri: data.googleMapsUri || SHOWROOM_INFO.mapsUrl,
        });
      })
      .catch(() => {
        if (!active) return;
        setGoogleReviews((prev) => (prev.length > 0 ? prev : CURATED_GOOGLE_REVIEWS));
      })
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (googleReviews.length <= 1 || isReviewPaused) return;
    const timer = setInterval(() => {
      setReviewSlideIndex((prev) => (prev + 1) % googleReviews.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [googleReviews.length, isReviewPaused]);

  // Open a shared ?product= link only once. The id is captured on first render,
  // because the URL-sync effect below clears it before products have loaded.
  const deepLinkIdRef = useRef(
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('product')
  );

  useEffect(() => {
    const sharedProductId = deepLinkIdRef.current;
    if (!sharedProductId || !Array.isArray(products) || products.length === 0) return;
    deepLinkIdRef.current = null;
    const matched = products.find((item) => String(item?.id) === String(sharedProductId));
    if (matched) setSelectedProduct(matched);
  }, [products]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (selectedProduct?.id != null) url.searchParams.set('product', String(selectedProduct.id));
    else url.searchParams.delete('product');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, [selectedProduct]);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const fetchProducts = useCallback(() => {
    setLoading(true);
    setCatalogError('');
    API.get('/api/products', { params: { limit: 1000 } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
        setProducts(list);
      })
      .catch((err) => {
        setProducts([]);
        setCatalogError(
          err?.userMessage ||
            err?.response?.data?.detail ||
            'Unable to load active products from Zoho Books right now. Please try again.'
        );
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const mapsLinkUrl = reviewSummary.uri || SHOWROOM_INFO.mapsUrl;
  const ratingBadgeText = reviewSummary.rating
    ? `${Number(reviewSummary.rating).toFixed(1)} ★ on Google Maps${
        reviewSummary.count ? ` (${reviewSummary.count} reviews)` : ''
      }`
    : SHOWROOM_INFO.ratingText;

  const handleOpenNotifyModal = (product, e) => {
    if (e) e.stopPropagation();
    setNotifySubmitted(false);
    setNotifyContact('');
    setNotifyTargetProduct(product);
  };

  const handleSubmitNotifyRequest = (e) => {
    e.preventDefault();
    if (!notifyTargetProduct || !notifyContact.trim()) return;
    try {
      const existing = JSON.parse(localStorage.getItem('mf_restock_alerts') || '[]');
      const next = [
        {
          productId: notifyTargetProduct.id,
          productTitle: notifyTargetProduct.title || notifyTargetProduct.name || 'Furniture Item',
          sku: notifyTargetProduct.product_code || notifyTargetProduct.sku || '',
          contact: notifyContact.trim(),
          createdAt: new Date().toISOString(),
        },
        ...(Array.isArray(existing) ? existing : []),
      ];
      localStorage.setItem('mf_restock_alerts', JSON.stringify(next));
    } catch {}
    setNotifySubmitted(true);
  };

  const scrollToSection = (ref) => {
    if (ref?.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openWhatsAppEnquiry = (product, e) => {
    if (e) e.stopPropagation();
    const title = product?.title || product?.name || 'Furniture Collection';
    const sku = product?.product_code || product?.sku || '';
    const code = sku ? ` (SKU: ${sku})` : '';
    const msg = product
      ? `Hello Mohan Furnitures, I would like to enquire about "${title}"${code}.`
      : 'Hello Mohan Furnitures, I would like personal sales assistance for your furniture collection.';
    window.open(buildWhatsAppUrl(msg), '_blank', 'noopener,noreferrer');
  };

  const toggleWishlist = (productId, e) => {
    if (e) e.stopPropagation();
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const getCategoryImage = (item) => {
    if (!item?.image) return PLACEHOLDER_IMG;
    return typeof item.image === 'string' ? resolveStoreImage(item.image) : item.image;
  };

  const isConchChakraProduct = (p) => {
    const text = `${p.title || ''} ${p.name || ''} ${p.category || ''} ${p.group_name || ''} ${p.product_code || ''} ${p.sku || ''} ${p.description || ''}`;
    return (
      inferCategory(p).toLowerCase() === 'pooja mandir' ||
      /conch|chakra|mandir|pooja|swing|jhoola|oonjal|golu|iyyappa|ayyappa|step|padi|cradle|thottil/i.test(text)
    );
  };

  const searchTokens = getSearchTokens(searchQuery);
  const filteredProducts = products.filter((p) => {
    const matchesCat =
      selectedCategory === 'All' ||
      (selectedCategory === 'Conch & Chakra'
        ? isConchChakraProduct(p)
        : inferCategory(p).toLowerCase() === selectedCategory.toLowerCase());
    const searchableTokens = new Set([
      ...getSearchTokens(p.title),
      ...getSearchTokens(p.name),
      ...getSearchTokens(p.product_code),
      ...getSearchTokens(p.sku),
      ...getSearchTokens(p.description),
    ]);
    const isVisibleStock = p.in_stock !== false || outOfStockMode !== 'hide';
    const matchesSearch = searchTokens.every((token) => searchableTokens.has(token));
    return isVisibleStock && matchesCat && matchesSearch;
  });

  const bestDealsProducts = filteredProducts.slice(0, 4);
  const readyStockProducts = filteredProducts.filter((p) => p.in_stock !== false).slice(0, 4);
  const bestSellerProducts = filteredProducts.slice(0, 4);
  const newArrivalProducts = [...filteredProducts].reverse().slice(0, 4);
  const allConchChakraProducts = products.filter(
    (p) => (p.in_stock !== false || outOfStockMode !== 'hide') && isConchChakraProduct(p)
  );
  const conchChakraProducts = allConchChakraProducts.slice(0, 4);

  const ribbonCategories = (() => {
    const seen = new Set();
    const items = [];
    const fallbackCategoryImages = {
      'pooja mandir': poojaMandirImg,
      'conch & chakra': ccLogoImg,
      sofas: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=600&q=80',
      'dining tables': 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=600&q=80',
      'cots & beds': 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80',
      wardrobes: 'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80',
      mattresses: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=600&q=80',
      'dressing tables': 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=600&q=80',
      'office furniture': 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=600&q=80',
      general: 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=600&q=80',
    };
    const addItem = (label, filterValue, image) => {
      const key = String(filterValue || label || '').trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      items.push({
        label: String(label || filterValue).trim(),
        filterValue: String(filterValue || label).trim(),
        image: image || fallbackCategoryImages[key] || PLACEHOLDER_IMG,
      });
    };
    for (const cat of VISUAL_CATEGORIES) addItem(cat.label, cat.filterValue, cat.image);
    if (allConchChakraProducts.length > 0) addItem('Conch & Chakra', 'Conch & Chakra', ccLogoImg);
    for (const p of products) {
      if (p.in_stock === false && outOfStockMode === 'hide') continue;
      const inferred = inferCategory(p);
      if (!inferred) continue;
      addItem(inferred, inferred, fallbackCategoryImages[inferred.toLowerCase()] || PLACEHOLDER_IMG);
    }
    return items;
  })();

  const addToCart = (productOrItem, e) => {
    if (e) e.stopPropagation();
    if (!productOrItem || productOrItem.in_stock === false) return;
    const unitPrice = Number(productOrItem.selectedVariant?.price ?? productOrItem.price ?? 0);
    const skuCode = productOrItem.selectedVariant?.sku || productOrItem.product_code || productOrItem.sku || null;
    const resolvedTitle = productOrItem.title || productOrItem.name || 'Furniture Item';
    const normalizedItem = { ...productOrItem, title: resolvedTitle, price: unitPrice, product_code: skuCode, quantity: 1 };
    setCart((prev) => {
      const targetKey = getCartItemKey(normalizedItem);
      const existing = prev.find((item) => getCartItemKey(item) === targetKey);
      const next = existing
        ? prev.map((item) =>
            getCartItemKey(item) === targetKey ? { ...item, quantity: item.quantity + 1 } : item
          )
        : [...prev, normalizedItem];
      savePersistedCart(next);
      return next;
    });
    setCartNotice(`Added "${resolvedTitle}" to cart.`);
    setIsCartOpen(true);
  };

  const updateQuantity = (itemKey, delta) => {
    setCart((prev) => {
      const next = prev
        .map((item) => {
          if (getCartItemKey(item) === itemKey) {
            const nextQty = item.quantity + delta;
            return nextQty > 0 ? { ...item, quantity: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean);
      savePersistedCart(next);
      return next;
    });
  };

  const handleImageFallback = (e) => {
    const img = e.currentTarget;
    if (img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = 'true';
    img.src = PLACEHOLDER_IMG;
  };

  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
    0
  );
  const {
    subtotal: displaySubtotal,
    gst: displayGst,
    productTotal: roundedProductTotal,
  } = computeRoundedProductPricing(cartTotal);
  const orderVehicleSize = getOrderVehicleSize(cart, deliveryConfig);

  const addressPinMatch = String(customerInfo.address || '').match(/\b([1-9]\d{5})\b/);
  const savedPin = addressPinMatch?.[1] || checkedPincode || '';
  const hasValidPincode = /^[1-9]\d{5}$/.test(savedPin);
  const isPinRequiredForCheckout = fulfillmentMode === 'delivery' && !hasValidPincode;
  const pinMismatch =
    fulfillmentMode === 'delivery' &&
    Boolean(addressPinMatch?.[1]) &&
    Boolean(checkedPincode) &&
    addressPinMatch[1] !== checkedPincode;

  const activeQuote =
    deliveryQuote ||
    calculatePincodeDeliveryQuote({
      pincode: savedPin,
      items: cart,
      orderSubtotal: cartTotal,
      fulfillment: fulfillmentMode,
      config: deliveryConfig,
    });

  const isZoneEnquiryRequired =
    fulfillmentMode === 'delivery' &&
    Boolean(savedPin) &&
    (activeQuote?.status === 'outstation' || activeQuote?.requiresEnquiry);

  const orderDeliveryFee =
    fulfillmentMode === 'pickup'
      ? 0
      : activeQuote?.serviceable && Number.isFinite(Number(activeQuote.charge))
      ? Number(activeQuote.charge)
      : 0;

  const cartGrandTotal =
    Math.round((roundedProductTotal + orderDeliveryFee + Number.EPSILON) * 100) / 100;
  const formattedTotalPayable =
    fulfillmentMode === 'pickup' || orderDeliveryFee === 0
      ? formatWholeINR(roundedProductTotal)
      : `${formatWholeINR(roundedProductTotal)} + ${formatWholeINR(orderDeliveryFee)}`;
  const cartCount = cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);

  const handleQuoteChange = useCallback((nextQuote, nextMode) => {
    setDeliveryQuote(nextQuote);
    if (nextQuote && 'pincode' in nextQuote) {
      setCheckedPincode(nextQuote.pincode || '');
    }
    if (nextMode) setFulfillmentMode(nextMode);
  }, []);

  const handleBackToCart = () => {
    setCheckoutErrors({});
    setIsCheckoutOpen(false);
    setCheckoutStep(1);
    setIsCartOpen(true);
  };

  const handleCheckoutSubmit = (e) => {
    e.preventDefault();
    if (!cart.length) return;
    if (isZoneEnquiryRequired) {
      window.open(
        buildTransportWhatsappUrl({
          pincode: savedPin,
          items: cart,
          config: deliveryConfig,
        }),
        '_blank',
        'noopener,noreferrer'
      );
      return;
    }
    const errors = validateCheckoutForm(customerInfo, countryCode, {
      fulfillment: fulfillmentMode,
      verifiedPin: savedPin,
    });
    setCheckoutErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const { e164 } = buildE164Phone(countryCode, customerInfo.phone);
    const finalAddress =
      fulfillmentMode === 'pickup'
        ? customerInfo.address.trim().replace(/\s+/g, ' ') || 'Showroom Pickup - Virugambakkam'
        : composeShippingAddress(customerInfo, savedPin);

    handleRazorpayPayment({
      ...customerInfo,
      name: customerInfo.name.trim(),
      phone: e164,
      address: finalAddress,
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
        door_no: info.doorNo?.trim() || null,
        floor_no: info.floorNo?.trim() || null,
        fulfillment: fulfillmentMode,
        delivery_zone: fulfillmentMode === 'delivery' ? activeQuote?.zone?.id || null : null,
        pincode: fulfillmentMode === 'delivery' ? savedPin : null,
        items: cart.map((item) => ({
          product_id: item.id,
          variant_id: item.selectedVariant?.id || null,
          quantity: item.quantity,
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
              const snapshot = {
                orderRef: verifyRes.data.order_reference || order_reference || '',
                name: info.name,
                phone: info.phone,
                address: info.address,
                fulfillmentLabel:
                  fulfillmentMode === 'pickup'
                    ? 'Showroom Pickup'
                    : activeQuote?.shipmentSummary || `PIN ${savedPin} Shipment`,
                totalPayable: Number(orderRes.data?.total_amount ?? cartGrandTotal),
                items: cart.map((item) => ({
                  title: item.title || item.name || 'Furniture Item',
                  sku: item.product_code || item.sku || '',
                  quantity: Number(item.quantity || 1),
                  price: Number(item.price || 0),
                })),
              };
              setLastConfirmedOrder(snapshot);
              if (verifyRes.data.order_reference) setOrderRef(verifyRes.data.order_reference);
              setCheckoutStep(2);
              setCart([]);
              savePersistedCart([]);
              setCartNotice('');
            }
          } catch (err) {
            alert(err?.userMessage || err?.response?.data?.detail || 'Payment verification failed.');
          }
        },
        prefill: { name: info.name, contact: info.phone },
        theme: { color: '#3F4A32' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        alert(resp.error?.description || 'Payment failed or was cancelled.');
      });
      rzp.open();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const readableError = Array.isArray(detail)
        ? detail.map((d) => d.msg).join('\n')
        : err?.userMessage || detail || 'Could not initialize gateway.';
      alert(readableError);
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const renderProductCard = (p) => {
    const isOutOfStock = p.in_stock === false;
    const productTitle = p.title || p.name || 'Furniture Piece';
    const isSaved = wishlist.includes(p.id);
    const { finalPrice, mrp, savings } = getPricingBreakdown(p);
    const dimensions = inferDimensions(p);

    return (
      <div
        key={p.id}
        onClick={() => setSelectedProduct(p)}
        className="mf-product-card"
        style={{ opacity: isOutOfStock ? 0.92 : 1 }}
      >
        <div>
          <div
            style={{
              width: '100%',
              height: '215px',
              background: '#F7F6F2',
              borderBottom: '1px solid var(--mf-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '14px',
              position: 'relative',
            }}
          >
            {p.product_code && (
              <span
                style={{
                  position: 'absolute',
                  top: '10px',
                  left: '10px',
                  background: '#241E18',
                  color: '#FFFFFF',
                  fontSize: '0.66rem',
                  fontWeight: '700',
                  padding: '3px 8px',
                  borderRadius: '4px',
                }}
              >
                {p.product_code}
              </span>
            )}
            <img
              src={resolveStoreImage(p.image_url)}
              alt={productTitle}
              onError={handleImageFallback}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>

          <div style={{ padding: '12px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              style={{
                background: isOutOfStock ? '#FEE2E2' : '#EAF4EC',
                color: isOutOfStock ? '#B91C1C' : '#246B3B',
                fontSize: '0.73rem',
                fontWeight: '700',
                padding: '3px 9px',
                borderRadius: '6px',
              }}
            >
              {isOutOfStock ? 'Check Availability' : 'Ready Stock'}
            </span>
            <button
              type="button"
              aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
              onClick={(e) => toggleWishlist(p.id, e)}
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                fontSize: '1.1rem',
                color: isSaved ? '#9B7342' : '#241E18',
                padding: '2px 4px',
              }}
            >
              {isSaved ? '♥' : '♡'}
            </button>
          </div>

          <div style={{ padding: '8px 16px 12px' }}>
            <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.05rem', fontWeight: '700', color: '#241E18', margin: '0 0 4px 0', lineHeight: '1.3' }}>
              {productTitle}
            </h3>
            <div style={{ fontSize: '0.79rem', color: '#6B6257', marginBottom: '8px' }}>{dimensions}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.16rem', fontWeight: '800', color: '#2B6E3E' }}>{formatWholeINR(finalPrice)}</span>
              {mrp > finalPrice && (
                <span style={{ fontSize: '0.84rem', color: '#8C8479', textDecoration: 'line-through' }}>{formatWholeINR(mrp)}</span>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#7A7267', marginTop: '2px' }}>Inclusive of all taxes</div>
            {savings > 0 && (
              <div style={{ fontSize: '0.77rem', fontWeight: '700', color: '#2B6E3E', marginTop: '3px' }}>
                Save {formatWholeINR(savings)}
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {isOutOfStock && outOfStockMode === 'enquire' ? (
            <button type="button" onClick={(e) => openWhatsAppEnquiry(p, e)} style={{ width: '100%', background: '#9B7342', color: '#FFFFFF', border: 'none', padding: '10px 14px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.86rem' }}>
              Enquire Now
            </button>
          ) : isOutOfStock && outOfStockMode === 'notify' ? (
            <button type="button" onClick={(e) => handleOpenNotifyModal(p, e)} style={{ width: '100%', background: '#241E18', color: '#FFFFFF', border: 'none', padding: '10px 14px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.86rem' }}>
              Notify Me
            </button>
          ) : (
            <button type="button" disabled={isOutOfStock} onClick={(e) => addToCart(p, e)} style={{ width: '100%', background: isOutOfStock ? '#9CA3AF' : '#3F4A32', color: '#FFFFFF', border: 'none', padding: '10px 14px', borderRadius: '8px', cursor: isOutOfStock ? 'not-allowed' : 'pointer', fontWeight: '600', fontSize: '0.86rem' }}>
              {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
            </button>
          )}
          <button type="button" onClick={(e) => openWhatsAppEnquiry(p, e)} style={{ width: '100%', background: '#FFFFFF', color: '#241E18', border: '1px solid #DDD6C7', padding: '9px 14px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            <span style={{ color: '#25D366' }}>●</span>
            <span>Enquire on WhatsApp</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div ref={topRef} className="mf-storefront">
      <style>{`
        @keyframes mfReviewFadeIn {
          from { opacity: 0; transform: translateX(14px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .mf-review-slide-item {
          animation: mfReviewFadeIn 0.45s ease;
        }
      `}</style>

      <header className="storefront-header">
        <div className="storefront-brand">
          <img src={logoImg} alt="Mohan Furnitures" className="storefront-brand-logo" />
          <div className="storefront-brand-meta">
            <span className="storefront-brand-eyebrow">Established 70+ Years</span>
            <div className="storefront-brand-city">Virugambakkam, Chennai</div>
          </div>
        </div>

        <div className="storefront-search">
          <input
            type="text"
            placeholder="Search teak mandirs, sofa sets, SKUs..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <button type="button" className="storefront-cart-button" onClick={() => setIsCartOpen(true)}>
          <span>🛒 Cart</span>
          {cartCount > 0 && <span className="storefront-cart-badge">{cartCount}</span>}
        </button>
      </header>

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
          <span className="hero-kicker">Handcrafted Teak & Rosewood Heritage</span>
          <h1 className="hero-title">Beautiful Furniture. Timeless Trust.</h1>
          <p className="hero-subtitle">Curated solid wood living, dining & pooja collections crafted in Chennai.</p>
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

      <main className="mf-main">
        <section ref={categoryRef} className="mf-section">
          <div className="mf-section-header">
            <h2 className="mf-section-title">Shop by Category</h2>
            {selectedCategory !== 'All' && (
              <span style={{ fontSize: '0.84rem', fontWeight: '600', color: 'var(--mf-accent)' }}>
                Filtered: {selectedCategory}
              </span>
            )}
          </div>
          <div className="category-photo-grid" role="tablist" aria-label="Furniture categories">
            {ribbonCategories.map((item) => {
              const isSelected = selectedCategory.toLowerCase() === item.filterValue.toLowerCase();
              return (
                <button
                  key={item.label}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(item.filterValue)}
                  className={`category-photo-card ${isSelected ? 'active' : ''}`}
                >
                  <img src={getCategoryImage(item)} alt={item.label} onError={handleImageFallback} />
                  <span className="category-photo-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section
          className="mf-section mf-feature-banner mf-feature-banner--warm"
          style={{
            display: 'block',
            background: 'linear-gradient(135deg, #FBF6EE 0%, #F1E4CF 100%)',
            border: '1px solid #C8A474',
            borderRadius: '14px',
            padding: '22px 24px',
            boxShadow: '0 8px 24px rgba(43, 33, 24, 0.07)',
          }}
        >
          <div className="mf-section-header" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '18px', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', maxWidth: '880px', flexWrap: 'wrap' }}>
              <div style={{ width: '215px', height: '82px', borderRadius: '12px', background: '#FBF6EE', border: '1.5px solid #B5894C', padding: '8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                <img src={ccLogoImg} alt="Conch & Chakra Official Brand Logo" style={{ width: '100%', height: '100%', objectFit: 'contain', mixBlendMode: 'multiply', filter: 'contrast(1.08)', transform: 'scale(1.24)' }} />
              </div>
              <div style={{ flex: '1 1 340px' }}>
                <div style={{ display: 'inline-block', fontSize: '0.72rem', fontWeight: '700', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#6B4216', background: '#E8D2B0', border: '1px solid #C6A16E', padding: '4px 11px', borderRadius: '999px', marginBottom: '8px' }}>
                  Official Exclusive India Dealer — Available Exclusively at Mohan Furnitures
                </div>
                <h2 className="mf-section-title" style={{ margin: '0 0 6px 0', fontSize: '1.42rem', color: '#241910' }}>
                  Conch & Chakra — Exclusive India Dealer
                </h2>
                <p style={{ margin: 0, fontSize: '0.92rem', color: '#3E3125', lineHeight: 1.58 }}>
                  Mohan Furnitures is the <strong>sole authorized & exclusive dealer in India</strong> for{' '}
                  <strong style={{ color: '#6B4216' }}>Conch & Chakra</strong>, crafting heirloom-grade teak wood{' '}
                  <strong>Pooja Mandirs</strong>, <strong>Swings</strong>, <strong>Ayyappa Steps</strong>,{' '}
                  <strong>Golu Padis</strong>, and <strong>Baby Cradles</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('Conch & Chakra');
              }}
              style={{ background: '#6B4216', color: '#FFFDF9', border: '1px solid #53320F', padding: '10px 18px', borderRadius: '9px', fontSize: '0.84rem', fontWeight: '600', cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              Explore All Conch & Chakra ({allConchChakraProducts.length})
            </button>
          </div>
          {!loading && !catalogError && selectedCategory === 'All' && conchChakraProducts.length > 0 && (
            <div className="mf-product-grid" style={{ marginTop: '16px' }}>
              {conchChakraProducts.map(renderProductCard)}
            </div>
          )}
        </section>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--mf-muted)', fontSize: '1.05rem' }}>
            Loading exquisite showroom collection...
          </div>
        ) : catalogError ? (
          <div style={{ textAlign: 'center', padding: '44px 24px', color: '#991B1B', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '12px', maxWidth: '640px', margin: '0 auto' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', marginBottom: '14px' }}>{catalogError}</div>
            <button type="button" onClick={fetchProducts} style={{ background: 'var(--mf-accent)', color: '#FFFFFF', border: 'none', padding: '10px 22px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}>
              Retry
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--mf-muted)', fontSize: '1.05rem' }}>
            No furniture pieces match your search or filter.
          </div>
        ) : (
          <>
            {selectedCategory !== 'All' ? (
              <section className="mf-section">
                <div className="mf-section-header">
                  <div>
                    <span className="mf-section-eyebrow">Filtered Collection</span>
                    <h2 className="mf-section-title">{selectedCategory} ({filteredProducts.length})</h2>
                  </div>
                  <button type="button" onClick={() => setSelectedCategory('All')} style={{ background: 'transparent', color: 'var(--mf-accent)', border: '1px solid var(--mf-accent)', padding: '7px 14px', borderRadius: '8px', fontSize: '0.82rem', fontWeight: '600', cursor: 'pointer' }}>
                    Show All Categories
                  </button>
                </div>
                <div className="mf-product-grid">{filteredProducts.map(renderProductCard)}</div>
              </section>
            ) : (
              <>
                <section ref={dealsRef} className="mf-section">
                  <div className="mf-section-header"><h2 className="mf-section-title">Today's Best Deals</h2></div>
                  <div className="mf-product-grid">{bestDealsProducts.map(renderProductCard)}</div>
                </section>
                <section className="mf-section">
                  <div className="mf-section-header"><h2 className="mf-section-title">Ready Stock – Shop Now</h2></div>
                  <div className="mf-product-grid">{readyStockProducts.map(renderProductCard)}</div>
                </section>
                <section className="mf-section">
                  <div className="mf-section-header"><h2 className="mf-section-title">Best Sellers</h2></div>
                  <div className="mf-product-grid">{bestSellerProducts.map(renderProductCard)}</div>
                </section>
                <section className="mf-section">
                  <div className="mf-section-header"><h2 className="mf-section-title">Shop Your Way</h2></div>
                  <div className="conversion-grid">
                    <div className="conversion-card" onClick={() => scrollToSection(dealsRef)}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>🛒</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Buy Online</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>Direct online purchases</div>
                    </div>
                    <div className="conversion-card" onClick={(e) => openWhatsAppEnquiry(null, e)}>
                      <div style={{ fontSize: '1.5rem', color: '#25D366', marginBottom: '8px' }}>💬</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>WhatsApp Enquiry</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>Personal sales assistance</div>
                    </div>
                    <div className="conversion-card" onClick={() => setInfoModal('video')}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>🎥</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Video Shopping</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>Live furniture demonstration</div>
                    </div>
                    <div className="conversion-card" onClick={() => setInfoModal('showroom')}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>📍</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Visit Showroom</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>Get directions and visit</div>
                    </div>
                  </div>
                </section>
                <section className="mf-section">
                  <div className="mf-section-header"><h2 className="mf-section-title">New Arrivals</h2></div>
                  <div className="mf-product-grid">{newArrivalProducts.map(renderProductCard)}</div>
                </section>
              </>
            )}

            <section
              className="mf-section"
              onMouseEnter={() => setIsReviewPaused(true)}
              onMouseLeave={() => setIsReviewPaused(false)}
            >
              <div className="mf-section-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
                <h2 className="mf-section-title">Customer Reviews</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {googleReviews.length > 1 && (
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        aria-label="Previous Google review"
                        onClick={() =>
                          setReviewSlideIndex((prev) => (prev - 1 + googleReviews.length) % googleReviews.length)
                        }
                        style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #DDD6C7', background: '#FFFFFF', cursor: 'pointer', fontWeight: 700 }}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        aria-label="Next Google review"
                        onClick={() => setReviewSlideIndex((prev) => (prev + 1) % googleReviews.length)}
                        style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #DDD6C7', background: '#FFFFFF', cursor: 'pointer', fontWeight: 700 }}
                      >
                        ›
                      </button>
                    </div>
                  )}
                  <a href={mapsLinkUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.84rem', fontWeight: '700', color: 'var(--mf-accent)', textDecoration: 'none' }}>
                    {ratingBadgeText} →
                  </a>
                </div>
              </div>

              {reviewsLoading ? (
                <div className="editorial-card" style={{ textAlign: 'center', color: 'var(--mf-muted)' }}>
                  Loading Google Maps reviews...
                </div>
              ) : googleReviews.length === 0 ? (
                <div className="editorial-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <span style={{ color: 'var(--mf-muted)', fontSize: '0.9rem' }}>
                    Read verified customer feedback directly on Google Maps.
                  </span>
                  <a href={mapsLinkUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--mf-accent)', fontWeight: 700, textDecoration: 'none' }}>
                    Open Google Maps Reviews →
                  </a>
                </div>
              ) : (
                <>
                  <div className="editorial-grid-3">
                    {Array.from({ length: Math.min(3, googleReviews.length) }, (_, offset) => {
                      const idx = (reviewSlideIndex + offset) % googleReviews.length;
                      const rev = googleReviews[idx];
                      const stars = Math.min(5, Math.max(1, Number(rev.rating || 5)));
                      return (
                        <div
                          key={`${rev.authorName || 'review'}-${idx}-${reviewSlideIndex}`}
                          className="editorial-card mf-review-slide-item"
                          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                        >
                          <div>
                            <div style={{ color: 'var(--mf-warm)', fontWeight: '700', fontSize: '0.86rem', marginBottom: '6px' }}>
                              {'★'.repeat(stars)}
                            </div>
                            <p style={{ margin: '0 0 10px 0', fontSize: '0.88rem', color: 'var(--mf-ink)', lineHeight: 1.55 }}>
                              “{rev.text}”
                            </p>
                          </div>
                          <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--mf-muted)', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            {rev.authorUri ? (
                              <a href={rev.authorUri} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
                                — {rev.authorName || 'Google Customer'}
                              </a>
                            ) : (
                              <span>— {rev.authorName || 'Google Customer'}</span>
                            )}
                            {rev.relativeTime && <span>{rev.relativeTime}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {googleReviews.length > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '12px' }}>
                      {googleReviews.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          aria-label={`Show review ${i + 1}`}
                          onClick={() => setReviewSlideIndex(i)}
                          style={{
                            width: i === reviewSlideIndex ? '20px' : '8px',
                            height: '8px',
                            borderRadius: '999px',
                            border: 'none',
                            background: i === reviewSlideIndex ? 'var(--mf-accent)' : '#D5CCBC',
                            cursor: 'pointer',
                            transition: 'all 0.25s ease',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </main>

      <nav className="mf-bottom-nav" aria-label="Bottom Navigation">
        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(topRef)}><span>Home</span></button>
        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(categoryRef)}><span>Shop</span></button>
        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(dealsRef)}><span>Offers</span></button>
        <button type="button" className="mf-bottom-nav-btn mf-bottom-nav-wa" onClick={(e) => openWhatsAppEnquiry(null, e)}><span>WhatsApp</span></button>
        <button type="button" className="mf-bottom-nav-btn" onClick={() => setIsCartOpen(true)}>
          <span className="mf-bottom-nav-icon-wrap">
            <span>Cart</span>
            {cartCount > 0 && <span className="mf-bottom-nav-badge">{cartCount}</span>}
          </span>
        </button>
      </nav>

      {infoModal && (
        <div onClick={() => setInfoModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 4200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#FFFFFF', borderRadius: '14px', maxWidth: '460px', width: '100%', padding: '24px' }}>
            <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.3rem', margin: '0 0 8px 0', color: '#241E18' }}>
              {infoModal === 'video' ? 'Live Video Shopping' : 'Visit Mohan Furnitures Showroom'}
            </h3>
            <p style={{ fontSize: '0.9rem', color: '#5A5147', lineHeight: 1.55, margin: '0 0 18px 0' }}>
              {infoModal === 'video'
                ? 'Connect with our showroom team on WhatsApp for a live video walkthrough.'
                : 'Mohan Furnitures Showroom is located in Virugambakkam, Chennai.'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={() => setInfoModal(null)} style={{ background: '#F4F1EA', color: '#241E18', border: '1px solid #E6E1D6', padding: '9px 14px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>Close</button>
              <button type="button" onClick={(e) => { openWhatsAppEnquiry({ title: infoModal === 'video' ? 'Video Shopping Session' : 'Showroom Visit Directions' }, e); setInfoModal(null); }} style={{ background: 'var(--mf-accent)', color: '#FFFFFF', border: 'none', padding: '9px 16px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>Chat on WhatsApp</button>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <ProductViewer
          key={selectedProduct.id}
          product={selectedProduct}
          outOfStockMode={outOfStockMode}
          onEnquireProduct={(prod) => { setSelectedProduct(null); openWhatsAppEnquiry(prod); }}
          onNotifyMe={(prod) => { setSelectedProduct(null); handleOpenNotifyModal(prod); }}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={(customizedItem) => { addToCart(customizedItem || selectedProduct); setSelectedProduct(null); }}
        />
      )}

      {isCartOpen && (
        <div onClick={() => setIsCartOpen(false)} style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.5)', zIndex: 3000, display: 'flex', justifyContent: 'flex-end' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '420px', background: '#FFFFFF', height: '100%', maxHeight: '100vh', minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flexShrink: 0, padding: '18px 22px', borderBottom: '1px solid var(--mf-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.25rem', margin: 0, color: '#241E18' }}>
                  Your Shopping Cart ({cartCount})
                </h2>
                {cartNotice && <div style={{ fontSize: '0.74rem', color: '#246B3B', fontWeight: 600, marginTop: '2px' }}>{cartNotice}</div>}
              </div>
              <button type="button" onClick={() => setIsCartOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 22px' }}>
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mf-muted)' }}>Your cart is empty.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {cart.map((item) => {
                    const itemKey = getCartItemKey(item);
                    return (
                      <div key={itemKey} style={{ display: 'flex', gap: '14px', alignItems: 'center', borderBottom: '1px solid #F0EEE8', paddingBottom: '14px' }}>
                        <div style={{ width: '65px', height: '65px', background: '#F7F6F2', borderRadius: '8px', border: '1px solid var(--mf-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px', flexShrink: 0 }}>
                          <img src={resolveStoreImage(item.image_url)} alt={item.title} onError={handleImageFallback} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h4 style={{ fontSize: '0.95rem', fontWeight: '600', margin: '0 0 4px 0', color: '#241E18' }}>{item.title}</h4>
                          <div style={{ fontSize: '0.85rem', color: 'var(--mf-warm)', fontWeight: '700' }}>
                            ₹{Number(item.price || 0).toLocaleString('en-IN')}
                          </div>
                          <div className="mf-qty-stepper">
                            <button type="button" onClick={() => updateQuantity(itemKey, -1)} className="mf-qty-btn">{'\u2212'}</button>
                            <span className="mf-qty-value">{item.quantity}</span>
                            <button type="button" onClick={() => updateQuantity(itemKey, 1)} className="mf-qty-btn">+</button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="mf-cart-footer">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                  <span>Subtotal (excluding GST):</span>
                  <span>{formatINR(displaySubtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                  <span>GST ({GST_RATE}%):</span>
                  <span>{formatINR(displayGst)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                  <span>Products Total (incl. GST):</span>
                  <span>{formatWholeINR(roundedProductTotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', marginBottom: '8px', fontSize: '0.88rem' }}>
                  <span>
                    Shipment ({fulfillmentMode === 'pickup' ? 'Showroom Pickup' : savedPin ? `PIN ${savedPin}` : 'PIN Pending'} · {orderVehicleSize})
                  </span>
                  <span style={{ fontWeight: 600 }}>
                    {fulfillmentMode === 'pickup' ? 'FREE' : isZoneEnquiryRequired ? 'On Enquiry' : formatINR(orderDeliveryFee)}
                  </span>
                </div>
                <DeliveryChecker
                  items={cart}
                  orderSubtotal={cartTotal}
                  addressPincode={savedPin}
                  fulfillment={fulfillmentMode}
                  onQuoteChange={handleQuoteChange}
                  compact
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                  <span>Shipment Charges:</span>
                  <span>{fulfillmentMode === 'pickup' ? 'FREE' : isZoneEnquiryRequired ? 'On Enquiry' : formatINR(orderDeliveryFee)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingTop: '10px', borderTop: '1px solid var(--mf-border)', fontSize: '1.04rem', fontWeight: '700' }}>
                  <span>Total payable:</span>
                  <span>{isZoneEnquiryRequired ? 'WhatsApp Quote' : formattedTotalPayable}</span>
                </div>
                {isZoneEnquiryRequired ? (
                  <a
                    href={buildTransportWhatsappUrl({ pincode: savedPin, items: cart, config: deliveryConfig })}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'block', textAlign: 'center', width: '100%', background: '#25D366', color: '#FFFFFF', textDecoration: 'none', padding: '13px', borderRadius: '8px', fontWeight: '700', fontSize: '0.96rem' }}
                  >
                    Enquire on WhatsApp for Checkout →
                  </a>
                ) : (
                  <>
                    {isPinRequiredForCheckout && (
                      <div
                        role="alert"
                        style={{
                          marginBottom: '8px',
                          padding: '8px 10px',
                          borderRadius: '8px',
                          background: '#FEF2F2',
                          border: '1px solid #FECACA',
                          color: '#991B1B',
                          fontSize: '0.79rem',
                          fontWeight: 600,
                        }}
                      >
                        Enter and check a valid 6-digit PIN code above (or switch to Free Showroom Pickup) to checkout.
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={isPinRequiredForCheckout}
                      onClick={() => {
                        if (isPinRequiredForCheckout) {
                          setCartNotice('Please enter a valid 6-digit PIN code before checkout.');
                          return;
                        }
                        setCartNotice('');
                        setIsCartOpen(false);
                        setIsCheckoutOpen(true);
                        setCheckoutStep(1);
                      }}
                      style={{
                        width: '100%',
                        background: isPinRequiredForCheckout ? '#9CA3AF' : 'var(--mf-accent)',
                        color: '#FFFFFF',
                        border: 'none',
                        padding: '13px',
                        borderRadius: '8px',
                        fontWeight: '600',
                        fontSize: '1rem',
                        cursor: isPinRequiredForCheckout ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Proceed to Checkout →
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {isCheckoutOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(0, 0, 0, 0.6)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            zIndex: 4000,
            padding: '20px',
            overflowY: 'auto',
            boxSizing: 'border-box',
          }}
        >
          <style>{`
            .mf-checkout-modal,
            .mf-checkout-modal * {
              box-sizing: border-box;
            }
            .mf-checkout-input,
            .mf-checkout-select,
            .mf-checkout-textarea {
              width: 100%;
              padding: 10px 12px;
              border-radius: 8px;
              border: 1px solid #CFC5B0;
              background-color: #FFFFFF !important;
              color: #241E18 !important;
              color-scheme: light;
              font-size: 0.92rem;
              line-height: 1.4;
              outline: none;
              -webkit-appearance: none;
            }
            .mf-checkout-select {
              width: auto;
              min-width: 148px;
              padding-right: 28px;
              background-image: linear-gradient(45deg, transparent 50%, #241E18 50%), linear-gradient(135deg, #241E18 50%, transparent 50%);
              background-position: calc(100% - 14px) calc(50% - 2px), calc(100% - 9px) calc(50% - 2px);
              background-size: 5px 5px, 5px 5px;
              background-repeat: no-repeat;
              font-weight: 600;
            }
            .mf-checkout-select option {
              background-color: #FFFFFF;
              color: #241E18;
            }
            .mf-checkout-input:focus,
            .mf-checkout-select:focus,
            .mf-checkout-textarea:focus {
              border-color: #3F4A32;
              box-shadow: 0 0 0 3px rgba(63, 74, 50, 0.14);
            }
            .mf-checkout-input:-webkit-autofill,
            .mf-checkout-textarea:-webkit-autofill {
              -webkit-box-shadow: 0 0 0 1000px #FFFFFF inset !important;
              -webkit-text-fill-color: #241E18 !important;
            }
            .mf-checkout-error {
              border-color: #B91C1C !important;
            }
          `}</style>

          <div
            className="mf-checkout-modal"
            style={{
              background: '#FFFDF8',
              color: '#241E18',
              colorScheme: 'light',
              borderRadius: '16px',
              maxWidth: '500px',
              width: '100%',
              maxHeight: 'calc(100vh - 40px)',
              overflowY: 'auto',
              padding: '28px',
              position: 'relative',
              margin: 'auto',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
            }}
          >
            <button
              type="button"
              onClick={() => setIsCheckoutOpen(false)}
              aria-label="Close checkout"
              style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                background: '#F4F1EA',
                color: '#241E18',
                border: '1px solid #DDD6C7',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                fontSize: '1rem',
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
                    color: 'var(--mf-accent)',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    padding: 0,
                    marginBottom: '10px',
                  }}
                >
                  ← Back to Cart
                </button>

                <h2
                  style={{
                    fontFamily: "'Playfair Display', Georgia, serif",
                    fontSize: '1.4rem',
                    color: '#241E18',
                    margin: '0 0 4px 0',
                  }}
                >
                  Delivery & Order Details
                </h2>
                <p style={{ fontSize: '0.85rem', color: '#6B6257', margin: '0 0 18px 0' }}>
                  Mohan Furnitures Showroom Pickup & PIN-Based Chennai Shipment
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <label
                      htmlFor="mf-checkout-name"
                      style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: '#241E18' }}
                    >
                      Full Name <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <input
                      id="mf-checkout-name"
                      type="text"
                      required
                      value={customerInfo.name}
                      onChange={(e) => {
                        setCustomerInfo({ ...customerInfo, name: e.target.value });
                        if (checkoutErrors.name) setCheckoutErrors((p) => ({ ...p, name: '' }));
                      }}
                      className={`mf-checkout-input ${checkoutErrors.name ? 'mf-checkout-error' : ''}`}
                    />
                    {checkoutErrors.name && (
                      <span style={{ display: 'block', marginTop: '4px', color: '#B91C1C', fontSize: '0.78rem' }}>
                        {checkoutErrors.name}
                      </span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="mf-checkout-phone"
                      style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: '#241E18' }}
                    >
                      Phone Number <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <select
                        aria-label="Country code"
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="mf-checkout-select"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="mf-checkout-phone"
                        type="tel"
                        required
                        value={customerInfo.phone}
                        onChange={(e) => {
                          setCustomerInfo({ ...customerInfo, phone: e.target.value });
                          if (checkoutErrors.phone) setCheckoutErrors((p) => ({ ...p, phone: '' }));
                        }}
                        className={`mf-checkout-input ${checkoutErrors.phone ? 'mf-checkout-error' : ''}`}
                        style={{ flex: 1 }}
                      />
                    </div>
                    {checkoutErrors.phone && (
                      <span style={{ display: 'block', marginTop: '4px', color: '#B91C1C', fontSize: '0.78rem' }}>
                        {checkoutErrors.phone}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label
                          htmlFor="mf-checkout-door"
                          style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: '#241E18' }}
                        >
                          Door / House No. {fulfillmentMode === 'delivery' && <span style={{ color: '#B91C1C' }}>*</span>}
                        </label>
                        <input
                          id="mf-checkout-door"
                          type="text"
                          placeholder="e.g. 43, Plot 12"
                          value={customerInfo.doorNo}
                          onChange={(e) => {
                            setCustomerInfo({ ...customerInfo, doorNo: e.target.value });
                            if (checkoutErrors.doorNo) setCheckoutErrors((p) => ({ ...p, doorNo: '' }));
                          }}
                          className={`mf-checkout-input ${checkoutErrors.doorNo ? 'mf-checkout-error' : ''}`}
                        />
                        {checkoutErrors.doorNo && (
                          <span style={{ display: 'block', marginTop: '4px', color: '#B91C1C', fontSize: '0.78rem' }}>
                            {checkoutErrors.doorNo}
                          </span>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="mf-checkout-floor"
                          style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: '#241E18' }}
                        >
                          Floor No.
                        </label>
                        <input
                          id="mf-checkout-floor"
                          type="text"
                          placeholder="e.g. Ground / 2nd (Lift)"
                          value={customerInfo.floorNo}
                          onChange={(e) => setCustomerInfo({ ...customerInfo, floorNo: e.target.value })}
                          className="mf-checkout-input"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="mf-checkout-address"
                        style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: '#241E18' }}
                      >
                        {fulfillmentMode === 'pickup' ? 'Pickup Notes' : 'Street, Apartment & Area'}{' '}
                        {fulfillmentMode === 'delivery' && (
                          <span style={{ fontWeight: 500, color: '#246B3B' }}>
                            (PIN {savedPin || 'pending'} verified)
                          </span>
                        )}{' '}
                        {fulfillmentMode === 'delivery' && <span style={{ color: '#B91C1C' }}>*</span>}
                      </label>
                      <textarea
                        id="mf-checkout-address"
                        rows="2"
                        placeholder={
                          fulfillmentMode === 'pickup'
                            ? 'Optional arrival time or notes'
                            : 'Arcot Rd, Virugambakkam, Chennai'
                        }
                        value={customerInfo.address}
                        onChange={(e) => {
                          setCustomerInfo({ ...customerInfo, address: e.target.value });
                          if (checkoutErrors.address) setCheckoutErrors((p) => ({ ...p, address: '' }));
                        }}
                        className={`mf-checkout-textarea ${checkoutErrors.address ? 'mf-checkout-error' : ''}`}
                        style={{ resize: 'vertical', minHeight: '64px' }}
                      />
                      {pinMismatch && (
                        <span style={{ display: 'block', marginTop: '4px', color: '#9B7342', fontSize: '0.78rem', fontWeight: 600 }}>
                          Note: Address PIN ({addressPinMatch[1]}) differs from checked PIN ({checkedPincode}). Quote uses {savedPin}.
                        </span>
                      )}
                      {checkoutErrors.address && (
                        <span style={{ display: 'block', marginTop: '4px', color: '#B91C1C', fontSize: '0.78rem' }}>
                          {checkoutErrors.address}
                        </span>
                      )}
                    </div>
                  </div>

                  <DeliveryChecker
                    items={cart}
                    orderSubtotal={cartTotal}
                    addressPincode={savedPin}
                    fulfillment={fulfillmentMode}
                    onQuoteChange={handleQuoteChange}
                    compact
                  />

                  <div style={{ background: '#F4F1EA', padding: '15px', borderRadius: '10px', border: '1px solid #E4DCCB' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                      <span>Subtotal (excluding GST):</span>
                      <span>{formatINR(displaySubtotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                      <span>GST ({GST_RATE}%):</span>
                      <span>{formatINR(displayGst)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                      <span>Products Total (incl. GST):</span>
                      <span>{formatWholeINR(roundedProductTotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.9rem' }}>
                      <span>
                        Shipment ({fulfillmentMode === 'pickup' ? 'Showroom Pickup' : activeQuote?.shipmentSummary || (savedPin ? `PIN ${savedPin}` : 'PIN Pending')}):
                      </span>
                      <span>{fulfillmentMode === 'pickup' ? 'FREE' : isZoneEnquiryRequired ? 'On Enquiry' : formatINR(orderDeliveryFee)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #DDD6C7', paddingTop: '10px', fontWeight: 700 }}>
                      <span>Total payable:</span>
                      <span>{isZoneEnquiryRequired ? 'WhatsApp Quote' : formattedTotalPayable}</span>
                    </div>
                  </div>

                  {isZoneEnquiryRequired ? (
                    <a
                      href={buildTransportWhatsappUrl({ pincode: savedPin, items: cart, config: deliveryConfig })}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'block',
                        textAlign: 'center',
                        width: '100%',
                        background: '#25D366',
                        color: '#FFFFFF',
                        textDecoration: 'none',
                        padding: '14px 18px',
                        borderRadius: '8px',
                        fontWeight: 700,
                        fontSize: '1rem',
                      }}
                    >
                      Enquire on WhatsApp for Checkout
                    </a>
                  ) : (
                    <button
                      type="submit"
                      disabled={submittingCheckout || cart.length === 0}
                      style={{
                        width: '100%',
                        background: submittingCheckout ? '#7A7267' : 'var(--mf-accent)',
                        color: '#FFFFFF',
                        border: 'none',
                        padding: '14px 18px',
                        borderRadius: '8px',
                        fontWeight: 700,
                        fontSize: '1rem',
                        cursor: submittingCheckout ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {submittingCheckout ? 'Opening secure payment...' : `Proceed to Pay ${formattedTotalPayable}`}
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: '15px' }}>🎉</div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.5rem', color: '#241E18', marginBottom: '10px' }}>
                  Order Placed Successfully!
                </h2>
                {orderRef && (
                  <p style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--mf-accent)', marginBottom: '10px' }}>
                    Order Reference: {orderRef}
                  </p>
                )}
                <p style={{ fontSize: '0.95rem', color: '#5A5147', lineHeight: 1.6, marginBottom: '25px' }}>
                  Thank you, <b>{customerInfo.name}</b>. Our showroom team at Virugambakkam, Chennai will contact you on <b>{customerInfo.phone}</b> regarding your shipment.
                </p>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <a
                    href={buildOrderConfirmationWhatsAppUrl(lastConfirmedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ background: '#25D366', color: '#FFFFFF', textDecoration: 'none', padding: '12px 20px', borderRadius: '8px', fontWeight: 600 }}
                  >
                    Confirm Shipment on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      savePersistedCart([]);
                      setOrderRef('');
                      setLastConfirmedOrder(null);
                      setIsCheckoutOpen(false);
                    }}
                    style={{ background: 'var(--mf-accent)', color: '#FFFFFF', border: 'none', padding: '12px 25px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Return to Storefront
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {notifyTargetProduct && (
        <div onClick={() => setNotifyTargetProduct(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(24, 19, 14, 0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '16px' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '420px', background: '#FFFDF8', color: '#241E18', borderRadius: '14px', padding: '24px' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>Notify Me When Restocked</h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: '#5E5346' }}>{notifyTargetProduct.title || notifyTargetProduct.name}</p>
            {notifySubmitted ? (
              <div>
                <p style={{ margin: '0 0 14px', fontSize: '0.9rem', color: '#246B3B', fontWeight: '600' }}>We have noted your request.</p>
                <button type="button" onClick={() => setNotifyTargetProduct(null)} style={{ background: '#3F4A32', color: '#FFFFFF', border: 'none', padding: '9px 18px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>Done</button>
              </div>
            ) : (
              <form onSubmit={handleSubmitNotifyRequest}>
                <input type="text" required placeholder="Phone Number or Email" value={notifyContact} onChange={(e) => setNotifyContact(e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CFC5B0', marginBottom: '14px', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button type="button" onClick={() => setNotifyTargetProduct(null)} style={{ background: 'transparent', color: '#241E18', border: '1px solid #CFC5B0', padding: '9px 14px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" style={{ background: '#3F4A32', color: '#FFFFFF', border: 'none', padding: '9px 16px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>Notify Me</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <footer className="mf-footer">
        <div className="mf-footer-inner">
          <div className="mf-footer-col">
            <h3 className="mf-footer-heading">{SHOWROOM_INFO.name}</h3>
            <p className="mf-footer-text">{SHOWROOM_INFO.address}</p>
            <p className="mf-footer-text">Phone: {SHOWROOM_INFO.phone}</p>
            <p className="mf-footer-text">Hours: {SHOWROOM_INFO.hoursSummary}</p>
            <a href={mapsLinkUrl} target="_blank" rel="noopener noreferrer" className="mf-footer-link">
              View Showroom on Google Maps ({ratingBadgeText})
            </a>
          </div>

          <div className="mf-footer-col mf-footer-reviews">
            <h3 className="mf-footer-heading">Customer Feedback</h3>
            <div className="mf-footer-review-list">
              {(googleReviews.length > 0 ? googleReviews : CURATED_GOOGLE_REVIEWS)
                .slice(0, 3)
                .map((item, reviewIdx) => (
                  <div key={`${item.authorName || 'fb'}-${reviewIdx}`} className="mf-footer-review-item">
                    <p className="mf-footer-quote">"{item.text}"</p>
                    <span className="mf-footer-author">
                      <span className="mf-footer-stars">
                        {'\u2605'.repeat(Math.min(5, Math.max(1, Number(item.rating || 5))))}
                      </span>{' '}
                      · {item.authorName || 'Google Customer'}
                    </span>
                  </div>
                ))}
            </div>
            <a
              href={mapsLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mf-footer-link"
              style={{ marginTop: '10px', display: 'inline-block' }}
            >
              Read or leave a review on Google Maps →
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}