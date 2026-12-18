import DeliveryChecker from './DeliveryChecker';
import {
  calculateDeliveryQuote,
  getOrderVehicleSize,
  loadDeliveryConfig,
} from '../utils/deliveryConfig';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import API from '../api/axios';
import logoImg from '../assets/MohanFurnituresLogoV2.png';
import poojaMandirImg from '../assets/poojaMandirCategory.jpg';
import ccLogoImg from '../assets/C&C_Logo.jpeg';
import ProductViewer from './ProductViewer';
import '../styles/storefront/design-tokens.css';
import './Storefront.css';

const rawApiEnv = String(import.meta.env?.VITE_API_URL || '').trim();
const extractedUrl =
  rawApiEnv.match(/https?:\/\/[^\s\])]+/i)?.[0] || 'http://127.0.0.1:8000';
const API_ORIGIN = extractedUrl.replace(/\/+$/, '');

// Replace with official showroom WhatsApp number if needed (digits only, with country code, no +)
const WHATSAPP_NUMBER = '9080983581';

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

const FALLBACK_REVIEWS = [
  {
    authorName: 'Subramanian R., Valasaravakkam',
    rating: 5,
    text: 'Our carved pooja mandir has rich wood finish and sturdy craftsmanship that elevates our living space.',
    relativeTime: '',
    authorUri: null,
  },
  {
    authorName: 'Kavitha M., KK Nagar',
    rating: 5,
    text: 'We checked the dining set on a quick video call before visiting the showroom. Smooth experience from start to finish.',
    relativeTime: '',
    authorUri: null,
  },
  {
    authorName: 'Karthik N., Ashok Nagar',
    rating: 5,
    text: 'Solid wood durability you can feel right away. A trusted name in Chennai for decades.',
    relativeTime: '',
    authorUri: null,
  },
];

const SHOWROOM_INFO = {
  name: 'Mohan Furnitures',
  address: '43, Arcot Rd, beside Specsmakers, Udhayam Colony, Lambert Nagar, Virugambakkam, Chennai, Tamil Nadu 600092',
  phone: '090809 83581',
  hoursSummary: '10:30 AM - 8:30 PM (check Maps for daily schedule)',
  ratingText: '4.5 / 5 (89 Google reviews)',
  mapsUrl: 'https://maps.app.goo.gl/h6Ye2MLXRSxRuDgX8',
  highlights: [
    {
      author: 'Living Room & Corner Sofa Buyer',
      rating: 5,
      quote: 'Curated, stylish pieces you will not find in big-box stores, with a corner sofa becoming the centerpiece at home.',
    },
    {
      author: 'Dining, Recliner & Custom Cupboard Buyer',
      rating: 5,
      quote: 'Friendly staff, helpful service, genuine products, and fair pricing and offers on custom pieces.',
    },
    {
      author: 'Mattress Offer Customer',
      rating: 5,
      quote: 'Genuine pricing, helpful selection guidance, and no-pressure selling.',
    },
  ],
};

const VISUAL_CATEGORIES = [
  {
    label: 'All Furniture',
    filterValue: 'All',
    image:
      'https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Pooja Mandirs',
    filterValue: 'Pooja Mandir',
    image: poojaMandirImg,
  },
  {
    label: 'Sofas',
    filterValue: 'Sofas',
    image:
      'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Dining Sets',
    filterValue: 'Dining Tables',
    image:
      'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Beds',
    filterValue: 'Cots & Beds',
    image:
      'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Wardrobes',
    filterValue: 'Wardrobes',
    image:
      'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Mattresses',
    filterValue: 'Mattresses',
    image:
      'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Dressing Tables',
    filterValue: 'Dressing Tables',
    image:
      'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'Office Furniture',
    filterValue: 'Office Furniture',
    image:
      'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=600&q=80',
  },
  {
    label: 'General',
    filterValue: 'General',
    image:
      'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=600&q=80',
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

  if (image.startsWith('data:image/')) {
    return image;
  }

  if (/^\/(src\/)?assets\/[^?]+/i.test(image)) {
    return image;
  }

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
  const text = `${product.title || ''} ${product.name || ''} ${product.category || ''} ${product.group_name || ''} ${product.product_code || ''} ${product.sku || ''} ${product.description || ''}`.toLowerCase();
  const rawCat = (product.category || '').trim();

  // Dressing tables/mirrors must be matched before generic tables or office heuristics
  if (/\bdressing\b|\bdresser\b|\bmirror\b/.test(text)) return 'Dressing Tables';

  if (rawCat && rawCat.toLowerCase() !== 'general' && rawCat.toLowerCase() !== 'office furniture') {
    return rawCat;
  }

  if (/\bmandir\b|\bpooja\b|\bpadi\b|\bgolu\b/.test(text)) return 'Pooja Mandir';
  if (/\bsofa\b|\bsettee\b|\blounger\b|\brecliner\b|\bwsof\b/.test(text)) return 'Sofas';
  if (/\bdining\b|\btable\b/.test(text)) return 'Dining Tables';
  if (/\bwardrobe\b|\balmirah\b|\bcupboard\b|\b2dw\b|\b3dw\b/.test(text)) return 'Wardrobes';
  if (/\bcot\b|\bbed\b|\bking\b|\bqueen\b/.test(text)) return 'Cots & Beds';
  if (/\bmattress\b/.test(text)) return 'Mattresses';
  if (rawCat.toLowerCase() === 'office furniture' && !/\boffice\b|\bdesk\b|\bchair\b|\bworkstation\b|\bexecutive\b|\bconference\b/.test(text)) {
    return 'General';
  }
  if (/\boffice\b|\bdesk\b|\bchair\b|\bworkstation\b/.test(text)) return 'Office Furniture';

  return rawCat || 'General';
};

const inferDimensions = (product) => {
  if (product.dimensions) return String(product.dimensions);
  const desc = String(product.description || '');
  const match = desc.match(/\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?(?:\s*[x×]\s*\d+(?:\.\d+)?\s*(?:"|in|ft|cm|mm)?)?/i);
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

const buildWhatsAppUrl = (text) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

const buildOrderConfirmationWhatsAppUrl = (order) => {
  if (!order) {
    return buildWhatsAppUrl('Hello Mohan Furnitures, please share my order confirmation.');
  }
  const itemLines = order.items
    .map((item) => {
      const sku = item.sku ? ` [${item.sku}]` : '';
      return `• ${item.title}${sku} x${item.quantity} — ${formatINR(item.price * item.quantity)}`;
    })
    .join('\n');

  const msg = [
    'Hello Mohan Furnitures, please confirm my order:',
    order.orderRef ? `Order Ref: ${order.orderRef}` : null,
    `Customer: ${order.name} (${order.phone})`,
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
  const [googleReviews, setGoogleReviews] = useState([]);
  const [reviewSummary, setReviewSummary] = useState({
    rating: null,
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

  useEffect(() => {
    const syncMode = () => {
      try {
        const saved = localStorage.getItem('mf_out_of_stock_mode');
        if (['hide', 'enquire', 'notify'].includes(saved)) {
          setOutOfStockMode(saved);
        }
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('storage', syncMode);
    window.addEventListener('focus', syncMode);
    return () => {
      window.removeEventListener('storage', syncMode);
      window.removeEventListener('focus', syncMode);
    };
  }, []);

  useEffect(() => {
    let active = true;
    API.get('/api/google-reviews', { params: { min_rating: 4 } })
      .then((res) => {
        if (!active) return;
        const data = res.data || {};
        const positive = Array.isArray(data.reviews)
          ? data.reviews.filter((r) => Number(r?.rating || 0) >= 4 && String(r?.text || '').trim())
          : [];
        if (positive.length > 0) {
          setGoogleReviews(positive);
        }
        setReviewSummary({
          rating: data.rating ?? null,
          count: data.userRatingCount ?? 0,
          uri: data.googleMapsUri || SHOWROOM_INFO.mapsUrl,
        });
      })
      .catch(() => {
        // Keep fallback reviews if live Google Maps reviews are unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  const displayedReviews = googleReviews.length > 0 ? googleReviews : FALLBACK_REVIEWS;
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
    } catch {
      // Ignore storage errors
    }
    setNotifySubmitted(true);
  };
  const [infoModal, setInfoModal] = useState(null);

  const topRef = useRef(null);
  const categoryRef = useRef(null);
  const dealsRef = useRef(null);

  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedProductId = params.get('product');
    if (!sharedProductId) return;

    if (selectedProduct && String(selectedProduct.id) === String(sharedProductId)) {
      return;
    }

    const matched = (Array.isArray(products) ? products : []).find(
      (item) => String(item?.id) === String(sharedProductId)
    );
    if (matched) {
      setSelectedProduct(matched);
    }
  }, [products, selectedProduct]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (selectedProduct?.id != null) {
      url.searchParams.set('product', String(selectedProduct.id));
    } else {
      url.searchParams.delete('product');
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, [selectedProduct]);

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(1);
  const [orderRef, setOrderRef] = useState('');
  const [lastConfirmedOrder, setLastConfirmedOrder] = useState(null);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [countryCode, setCountryCode] = useState('+91');
  const [customerInfo, setCustomerInfo] = useState({ name: '', phone: '', address: '' });
  const [checkoutErrors, setCheckoutErrors] = useState({});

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

  const scrollToSection = (ref) => {
    if (ref?.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openWhatsAppEnquiry = (product, e) => {
    if (e) e.stopPropagation();
    const title = product?.title || product?.name || 'Furniture Collection';
    const sku = product?.product_code || product?.sku || '';
    const code = sku ? ` (SKU: ${sku})` : '';
    const stockNote =
      product?.in_stock === false
        ? ' — currently out of stock, please let me know restock/availability'
        : '';
    const msg = product
      ? `Hello Mohan Furnitures, I would like to enquire about "${title}"${code}${stockNote}.`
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
      'sofas': 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=600&q=80',
      'dining tables': 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=600&q=80',
      'cots & beds': 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80',
      'wardrobes': 'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80',
      'mattresses': 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=600&q=80',
      'dressing tables': 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=600&q=80',
      'office furniture': 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=600&q=80',
      'general': 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=600&q=80',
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

    for (const cat of VISUAL_CATEGORIES) {
      addItem(cat.label, cat.filterValue, cat.image);
    }

    if (allConchChakraProducts.length > 0) {
      addItem('Conch & Chakra', 'Conch & Chakra', ccLogoImg);
    }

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

  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
    0
  );
  const cartGst = Math.round(((cartTotal * GST_RATE) / 100 + Number.EPSILON) * 100) / 100;
  const deliveryConfig = loadDeliveryConfig();
  const orderVehicleSize = getOrderVehicleSize(cart, deliveryConfig);
  const savedPin = (() => {
    try {
      return localStorage.getItem('mf_last_pincode') || '';
    } catch {
      return '';
    }
  })();
  const orderDeliveryQuote = calculateDeliveryQuote({
    pincode: savedPin,
    items: cart,
    orderSubtotal: cartTotal,
    fulfillment: 'delivery',
    config: deliveryConfig,
  });
  const orderDeliveryFee =
    orderDeliveryQuote?.serviceable && Number.isFinite(Number(orderDeliveryQuote.charge))
      ? Number(orderDeliveryQuote.charge)
      : 0;
  const rawGrandTotal = Math.round((cartTotal + cartGst + orderDeliveryFee + Number.EPSILON) * 100) / 100;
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
              const snapshot = {
                orderRef: verifyRes.data.order_reference || order_reference || '',
                name: info.name,
                phone: info.phone,
                address: info.address,
                totalPayable: cartGrandTotal,
                items: cart.map((item) => ({
                  title: item.title || item.name || 'Furniture Item',
                  sku: item.product_code || item.sku || '',
                  quantity: Number(item.quantity || 1),
                  price: Number(item.price || 0),
                })),
              };
              setLastConfirmedOrder(snapshot);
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
          color: '#3F4A32',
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

          <div
            style={{
              padding: '12px 16px 0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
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
            <h3
              style={{
                fontFamily: "'Playfair Display', Georgia, serif",
                fontSize: '1.05rem',
                fontWeight: '700',
                color: '#241E18',
                margin: '0 0 4px 0',
                lineHeight: '1.3',
              }}
            >
              {productTitle}
            </h3>
            <div style={{ fontSize: '0.79rem', color: '#6B6257', marginBottom: '8px' }}>
              {dimensions}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.16rem', fontWeight: '800', color: '#2B6E3E' }}>
                {formatWholeINR(finalPrice)}
              </span>
              {mrp > finalPrice && (
                <span
                  style={{
                    fontSize: '0.84rem',
                    color: '#8C8479',
                    textDecoration: 'line-through',
                  }}
                >
                  {formatWholeINR(mrp)}
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#7A7267', marginTop: '2px' }}>
              Inclusive of all taxes
            </div>
            {savings > 0 && (
              <div
                style={{
                  fontSize: '0.77rem',
                  fontWeight: '700',
                  color: '#2B6E3E',
                  marginTop: '3px',
                }}
              >
                Save {formatWholeINR(savings)}
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {isOutOfStock && outOfStockMode === 'enquire' ? (
            <button
              type="button"
              onClick={(e) => openWhatsAppEnquiry(p, e)}
              style={{
                width: '100%',
                background: '#9B7342',
                color: '#FFFFFF',
                border: 'none',
                padding: '10px 14px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '0.86rem',
              }}
            >
              Enquire Now
            </button>
          ) : isOutOfStock && outOfStockMode === 'notify' ? (
            <button
              type="button"
              onClick={(e) => handleOpenNotifyModal(p, e)}
              style={{
                width: '100%',
                background: '#241E18',
                color: '#FFFFFF',
                border: 'none',
                padding: '10px 14px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '0.86rem',
              }}
            >
              Notify Me
            </button>
          ) : (
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={(e) => addToCart(p, e)}
              style={{
                width: '100%',
                background: isOutOfStock ? '#9CA3AF' : '#3F4A32',
                color: '#FFFFFF',
                border: 'none',
                padding: '10px 14px',
                borderRadius: '8px',
                cursor: isOutOfStock ? 'not-allowed' : 'pointer',
                fontWeight: '600',
                fontSize: '0.86rem',
              }}
            >
              {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => openWhatsAppEnquiry(p, e)}
            style={{
              width: '100%',
              background: '#FFFFFF',
              color: '#241E18',
              border: '1px solid #DDD6C7',
              padding: '9px 14px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <span style={{ color: '#25D366' }}>●</span>
            <span>Enquire on WhatsApp</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div ref={topRef} className="mf-storefront">
      {/* Top Header */}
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

        <button
          type="button"
          className="storefront-cart-button"
          onClick={() => setIsCartOpen(true)}
        >
          <span>🛒 Cart</span>
          {cartCount > 0 && <span className="storefront-cart-badge">{cartCount}</span>}
        </button>
      </header>

      {/* Main Banner */}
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
          <p className="hero-subtitle">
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

      <main className="mf-main">
        {/* Shop by Category */}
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
              const categoryPhoto = getCategoryImage(item);
              return (
                <button
                  key={item.label}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(item.filterValue)}
                  className={`category-photo-card ${isSelected ? 'active' : ''}`}
                >
                  <img
                    src={categoryPhoto}
                    alt={item.label}
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (item.image && img.src !== item.image && !img.dataset.triedFallbackAsset) {
                        img.dataset.triedFallbackAsset = 'true';
                        img.src = item.image;
                        return;
                      }
                      handleImageFallback(e);
                    }}
                  />
                  <span className="category-photo-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Conch & Chakra Exclusive India Dealership Spotlight */}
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
          <div
            className="mf-section-header"
            style={{
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '18px',
              marginBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', maxWidth: '880px', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: '215px',
                  height: '82px',
                  borderRadius: '12px',
                  background: '#FBF6EE',
                  border: '1.5px solid #B5894C',
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 14px rgba(43, 33, 24, 0.06)',
                  flexShrink: 0,
                  overflow: 'hidden',
                }}
              >
                <img
                  src={ccLogoImg}
                  alt="Conch & Chakra Official Brand Logo"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    mixBlendMode: 'multiply',
                    filter: 'contrast(1.08)',
                    transform: 'scale(1.24)',
                  }}
                />
              </div>

              <div style={{ flex: '1 1 340px' }}>
                <div
                  style={{
                    display: 'inline-block',
                    fontSize: '0.72rem',
                    fontWeight: '700',
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#6B4216',
                    background: '#E8D2B0',
                    border: '1px solid #C6A16E',
                    padding: '4px 11px',
                    borderRadius: '999px',
                    marginBottom: '8px',
                  }}
                >
                  Official Exclusive India Dealer — Available Exclusively at Mohan Furnitures
                </div>
                <h2
                  className="mf-section-title"
                  style={{ margin: '0 0 6px 0', fontSize: '1.42rem', color: '#241910' }}
                >
                  Conch & Chakra — Exclusive India Dealer
                </h2>
                <p style={{ margin: 0, fontSize: '0.92rem', color: '#3E3125', lineHeight: 1.58 }}>
                  Mohan Furnitures is the <strong>sole authorized & exclusive dealer in India</strong> for{' '}
                  <strong style={{ color: '#6B4216' }}>Conch & Chakra</strong>, crafting heirloom-grade
                  traditional and modern teak wood <strong>Pooja Mandirs</strong>,{' '}
                  <strong>Swings (Oonjal / Jhoola)</strong>, <strong>Ayyappa Steps (Iyyappa Padis)</strong>,{' '}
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
              style={{
                background: '#6B4216',
                color: '#FFFDF9',
                border: '1px solid #53320F',
                padding: '10px 18px',
                borderRadius: '9px',
                fontSize: '0.84rem',
                fontWeight: '600',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Explore All Conch & Chakra ({allConchChakraProducts.length})
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {[
              { label: `All Creations (${allConchChakraProducts.length})`, query: '' },
              { label: 'Pooja Mandirs', query: 'mandir' },
              { label: 'Swings', query: 'swing' },
              { label: 'Ayyappa Steps (Iyyappa Padis)', query: 'ayyappa' },
              { label: 'Golu Padis', query: 'golu' },
              { label: 'Baby Cradles', query: 'cradle' },
            ].map((tag) => (
              <button
                key={tag.label}
                type="button"
                onClick={() => {
                  setSelectedCategory('Conch & Chakra');
                  setSearchQuery(tag.query);
                }}
                style={{
                  background: '#FFFDF9',
                  color: '#2B2118',
                  border: '1px solid #C29B67',
                  padding: '5px 13px',
                  borderRadius: '999px',
                  fontSize: '0.78rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                {tag.label}
              </button>
            ))}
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
          <div
            style={{
              textAlign: 'center',
              padding: '44px 24px',
              color: '#991B1B',
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '12px',
              maxWidth: '640px',
              margin: '0 auto',
            }}
          >
            <div style={{ fontSize: '1.05rem', fontWeight: '600', marginBottom: '14px' }}>
              {catalogError}
            </div>
            <button
              type="button"
              onClick={fetchProducts}
              style={{
                background: 'var(--mf-accent)',
                color: '#FFFFFF',
                border: 'none',
                padding: '10px 22px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              Retry
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--mf-muted)', fontSize: '1.05rem' }}>
            {products.length === 0
              ? 'No active furniture products are currently available in the Zoho Books catalogue.'
              : 'No furniture pieces match your search or filter.'}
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
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('All')}
                    style={{
                      background: 'transparent',
                      color: 'var(--mf-accent)',
                      border: '1px solid var(--mf-accent)',
                      padding: '7px 14px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Show All Categories
                  </button>
                </div>
                <div className="mf-product-grid">
                  {filteredProducts.map(renderProductCard)}
                </div>
              </section>
            ) : (
              <>
                {/* Today's Best Deals */}
                <section ref={dealsRef} className="mf-section">
                  <div className="mf-section-header">
                    <h2 className="mf-section-title">Today's Best Deals</h2>
                  </div>
                  <div className="mf-product-grid">{bestDealsProducts.map(renderProductCard)}</div>
                </section>

                {/* Ready Stock */}
                <section className="mf-section">
                  <div className="mf-section-header">
                    <h2 className="mf-section-title">Ready Stock – Shop Now</h2>
                  </div>
                  <div className="mf-product-grid">{readyStockProducts.map(renderProductCard)}</div>
                </section>

                {/* Best Sellers */}
                <section className="mf-section">
                  <div className="mf-section-header">
                    <h2 className="mf-section-title">Best Sellers</h2>
                  </div>
                  <div className="mf-product-grid">{bestSellerProducts.map(renderProductCard)}</div>
                </section>

                {/* Shop Your Way */}
                <section className="mf-section">
                  <div className="mf-section-header">
                    <h2 className="mf-section-title">Shop Your Way</h2>
                  </div>
                  <div className="conversion-grid">
                    <div className="conversion-card" onClick={() => scrollToSection(dealsRef)}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>🛒</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Buy Online</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>
                        Direct online purchases
                      </div>
                    </div>
                    <div className="conversion-card" onClick={(e) => openWhatsAppEnquiry(null, e)}>
                      <div style={{ fontSize: '1.5rem', color: '#25D366', marginBottom: '8px' }}>💬</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>WhatsApp Enquiry</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>
                        Personal sales assistance
                      </div>
                    </div>
                    <div className="conversion-card" onClick={() => setInfoModal('video')}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>🎥</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Video Shopping</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>
                        Live furniture demonstration
                      </div>
                    </div>
                    <div className="conversion-card" onClick={() => setInfoModal('showroom')}>
                      <div style={{ fontSize: '1.5rem', color: 'var(--mf-warm)', marginBottom: '8px' }}>📍</div>
                      <div style={{ fontWeight: '700', fontSize: '1rem' }}>Visit Showroom</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--mf-muted)', marginTop: '4px' }}>
                        Get directions and visit
                      </div>
                    </div>
                  </div>
                </section>

                {/* New Arrivals */}
                <section className="mf-section">
                  <div className="mf-section-header">
                    <h2 className="mf-section-title">New Arrivals</h2>
                  </div>
                  <div className="mf-product-grid">{newArrivalProducts.map(renderProductCard)}</div>
                </section>
              </>
            )}

            {/* Why Mohan Furnitures? */}
            <section className="mf-section">
              <div className="mf-section-header">
                <h2 className="mf-section-title">Why Mohan Furnitures?</h2>
              </div>
              <div className="editorial-grid-3">
                <div className="editorial-card">
                  <div style={{ fontWeight: '700', color: 'var(--mf-accent)', marginBottom: '6px' }}>
                    70+ Years of Legacy
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#5A5147', lineHeight: 1.55 }}>
                    Serving Chennai households since generations with seasoned timber and traditional joinery.
                  </p>
                </div>
                <div className="editorial-card">
                  <div style={{ fontWeight: '700', color: 'var(--mf-accent)', marginBottom: '6px' }}>
                    Honest Pricing & Transparency
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#5A5147', lineHeight: 1.55 }}>
                    Clear item pricing, live Zoho Books inventory, and upfront GST & round-off breakdown.
                  </p>
                </div>
                <div className="editorial-card">
                  <div style={{ fontWeight: '700', color: 'var(--mf-accent)', marginBottom: '6px' }}>
                    Showroom & Home Care
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#5A5147', lineHeight: 1.55 }}>
                    Personal video demos, showroom walk-ins, and attentive local delivery coordination.
                  </p>
                </div>
              </div>
            </section>

            {/* Customer Reviews (4+ Star Google Maps Reviews) */}
            <section className="mf-section">
              <div className="mf-section-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
                <h2 className="mf-section-title">Customer Reviews</h2>
                <a
                  href={mapsLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: '700',
                    color: 'var(--mf-accent)',
                    textDecoration: 'none',
                  }}
                >
                  {ratingBadgeText} →
                </a>
              </div>
              <div className="editorial-grid-3">
                {displayedReviews.map((rev, idx) => {
                  const stars = Math.min(5, Math.max(4, Number(rev.rating || 5)));
                  return (
                    <div
                      key={`${rev.authorName || 'review'}-${idx}`}
                      className="editorial-card"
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
                          <a
                            href={rev.authorUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'inherit', textDecoration: 'none' }}
                          >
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
            </section>

            {/* Showroom Tour */}
            <section className="mf-feature-banner">
              <div>
                <span className="mf-section-eyebrow">Experience in Person</span>
                <h2 className="mf-section-title" style={{ marginBottom: '6px' }}>
                  Showroom Tour — Virugambakkam, Chennai
                </h2>
                <p style={{ margin: 0, fontSize: '0.9rem', color: '#5A5147' }}>
                  Walk through our display floors or schedule a live video walkthrough with our showroom team.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setInfoModal('video')}
                  style={{
                    background: '#FFFFFF',
                    color: '#241E18',
                    border: '1px solid #DDD6C7',
                    padding: '10px 16px',
                    borderRadius: '8px',
                    fontWeight: '600',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Request Video Tour
                </button>
                <button
                  type="button"
                  onClick={() => setInfoModal('showroom')}
                  style={{
                    background: 'var(--mf-accent)',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '10px 16px',
                    borderRadius: '8px',
                    fontWeight: '600',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Showroom Details
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Bottom Navigation (Mobile/Tablet) */}
      <nav className="mf-bottom-nav" aria-label="Bottom Navigation">
        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(topRef)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 10.5L12 3l9 7.5" />
            <path d="M5 9.5V20h14V9.5" />
          </svg>
          <span>Home</span>
        </button>

        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(categoryRef)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
          <span>Shop</span>
        </button>

        <button type="button" className="mf-bottom-nav-btn" onClick={() => scrollToSection(dealsRef)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
            <circle cx="7" cy="7" r="1.5" />
          </svg>
          <span>Offers</span>
        </button>

        <button type="button" className="mf-bottom-nav-btn mf-bottom-nav-wa" onClick={(e) => openWhatsAppEnquiry(null, e)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
          <span>WhatsApp</span>
        </button>

        <button type="button" className="mf-bottom-nav-btn" onClick={() => setIsCartOpen(true)}>
          <span className="mf-bottom-nav-icon-wrap">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="18" cy="20" r="1.5" />
              <path d="M2.5 3h2l2.4 12.5a2 2 0 0 0 2 1.5h9.6a2 2 0 0 0 2-1.6L22 7H6" />
            </svg>
            {cartCount > 0 && <span className="mf-bottom-nav-badge">{cartCount}</span>}
          </span>
          <span>Cart</span>
        </button>
      </nav>

      {/* Info Modal */}
      {infoModal && (
        <div
          onClick={() => setInfoModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            zIndex: 4200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: '14px',
              maxWidth: '460px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <h3 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.3rem', margin: '0 0 8px 0', color: '#241E18' }}>
              {infoModal === 'video' ? 'Live Video Shopping' : 'Visit Mohan Furnitures Showroom'}
            </h3>
            <p style={{ fontSize: '0.9rem', color: '#5A5147', lineHeight: 1.55, margin: '0 0 18px 0' }}>
              {infoModal === 'video'
                ? 'Connect with our showroom team on WhatsApp for a live video walkthrough of teak mandirs, sofa sets, dining tables, and wood finishes.'
                : 'Mohan Furnitures Showroom is located in Virugambakkam, Chennai. Reach out on WhatsApp for live directions, parking info, and appointment timing.'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                style={{
                  background: '#F4F1EA',
                  color: '#241E18',
                  border: '1px solid #E6E1D6',
                  padding: '9px 14px',
                  borderRadius: '8px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={(e) => {
                  openWhatsAppEnquiry(
                    { title: infoModal === 'video' ? 'Video Shopping Session' : 'Showroom Visit Directions' },
                    e
                  );
                  setInfoModal(null);
                }}
                style={{
                  background: 'var(--mf-accent)',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Chat on WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <ProductViewer
          key={selectedProduct.id}
          product={selectedProduct}
          outOfStockMode={outOfStockMode}
          onEnquireProduct={(prod) => {
            setSelectedProduct(null);
            openWhatsAppEnquiry(prod);
          }}
          onNotifyMe={(prod) => {
            setSelectedProduct(null);
            handleOpenNotifyModal(prod);
          }}
          onClose={() => {
            setSelectedProduct(null);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              url.searchParams.delete('product');
              window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            }
          }}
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
              maxHeight: '100vh',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '-5px 0 30px rgba(0,0,0,0.1)',
            }}
          >
            <div
              style={{
                padding: '20px 25px',
                borderBottom: '1px solid var(--mf-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.3rem', margin: 0, color: '#241E18' }}>
                Your Shopping Cart
              </h2>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 25px', WebkitOverflowScrolling: 'touch' }}>
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mf-muted)' }}>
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
                          borderBottom: '1px solid #F0EEE8',
                          paddingBottom: '15px',
                        }}
                      >
                        <div
                          style={{
                            width: '65px',
                            height: '65px',
                            background: '#F7F6F2',
                            borderRadius: '8px',
                            border: '1px solid var(--mf-border)',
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
                          <h4 style={{ fontSize: '0.95rem', fontWeight: '600', margin: '0 0 4px 0', color: '#241E18' }}>
                            {item.title}
                          </h4>
                          {(item.product_code || item.selectedFinish) && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--mf-muted)', marginBottom: '2px' }}>
                              {[
                                item.product_code,
                                item.selectedFinish ? `${item.selectedFinish} Finish` : null,
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          )}
                          <div style={{ fontSize: '0.85rem', color: 'var(--mf-warm)', fontWeight: '700' }}>
                            ₹{Number(item.price || 0).toLocaleString('en-IN')}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px' }}>
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, -1)}
                              style={{
                                width: '24px',
                                height: '24px',
                                background: '#F4F1EA',
                                border: '1px solid var(--mf-border)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                              }}
                            >
                              -
                            </button>
                            <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, 1)}
                              style={{
                                width: '24px',
                                height: '24px',
                                background: '#F4F1EA',
                                border: '1px solid var(--mf-border)',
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

            {cart.length > 0 && (
              <div style={{ padding: '20px 25px', borderTop: '1px solid var(--mf-border)', background: '#FAF9F6' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                  <span>Subtotal (excluding GST):</span>
                  <span>{formatINR(cartTotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                  <span>GST ({GST_RATE}%):</span>
                  <span>{formatINR(cartGst)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', marginBottom: '8px', fontSize: '0.9rem', width: '100%' }}>
                    <span style={{ color: '#2B2118' }}>Order Delivery ({orderDeliveryQuote?.serviceable ? orderDeliveryQuote.zone.name : 'PIN / Pickup'} · {orderVehicleSize ? orderVehicleSize.charAt(0).toUpperCase() + orderVehicleSize.slice(1) : 'Standard'})</span>
                    <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{orderDeliveryQuote?.isFree ? 'FREE' : formatINR(orderDeliveryFee)}</span>
                  </div>
                </div>
                <DeliveryChecker items={cart} orderSubtotal={cartTotal} compact />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '0.85rem', color: 'var(--mf-muted)' }}>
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
                    borderTop: '1px solid var(--mf-border)',
                    fontSize: '1.05rem',
                    fontWeight: '700',
                  }}
                >
                  <span>Total payable:</span>
                  <span>{formatINR(cartGrandTotal)}</span>
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--mf-muted)', margin: '0 0 15px', lineHeight: 1.4 }}>
                  Product prices exclude GST. 18% GST is added and rounded to 999 at checkout. Final amount is calculated by the server.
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
                    background: 'var(--mf-accent)',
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
            }}
          >
            <button
              type="button"
              onClick={() => setIsCheckoutOpen(false)}
              style={{ position: 'absolute', top: '15px', right: '15px', background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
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
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.4rem', color: '#241E18', marginBottom: '5px' }}>
                  Delivery & Order Details
                </h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--mf-muted)', marginBottom: '20px' }}>
                  Mohan Furnitures Showroom Pickup & Delivery
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>
                      Full Name <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rajesh Kumar"
                      value={customerInfo.name}
                      onChange={(e) => {
                        setCustomerInfo({ ...customerInfo, name: e.target.value });
                        if (checkoutErrors.name) setCheckoutErrors((prev) => ({ ...prev, name: '' }));
                      }}
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: '6px',
                        border: `1px solid ${checkoutErrors.name ? '#B91C1C' : 'var(--mf-border)'}`,
                        backgroundColor: '#ffffff',
                      }}
                    />
                    {checkoutErrors.name && (
                      <span style={{ color: '#B91C1C', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                        {checkoutErrors.name}
                      </span>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>
                      Phone Number <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <select
                        aria-label="Country Code"
                        value={countryCode}
                        onChange={(e) => {
                          setCountryCode(e.target.value);
                          if (checkoutErrors.phone) setCheckoutErrors((prev) => ({ ...prev, phone: '' }));
                        }}
                        style={{
                          padding: '10px 8px',
                          borderRadius: '6px',
                          border: `1px solid ${checkoutErrors.phone ? '#B91C1C' : 'var(--mf-border)'}`,
                          backgroundColor: '#ffffff',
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
                          if (checkoutErrors.phone) setCheckoutErrors((prev) => ({ ...prev, phone: '' }));
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '10px',
                          borderRadius: '6px',
                          border: `1px solid ${checkoutErrors.phone ? '#B91C1C' : 'var(--mf-border)'}`,
                          backgroundColor: '#ffffff',
                        }}
                      />
                    </div>
                    {checkoutErrors.phone && (
                      <span style={{ color: '#B91C1C', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                        {checkoutErrors.phone}
                      </span>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>
                      Delivery Address <span style={{ color: '#B91C1C' }}>*</span>
                    </label>
                    <textarea
                      rows="3"
                      required
                      placeholder="e.g. No. 12, Arcot Road, Virugambakkam, Chennai 600092"
                      value={customerInfo.address}
                      onChange={(e) => {
                        setCustomerInfo({ ...customerInfo, address: e.target.value });
                        if (checkoutErrors.address) setCheckoutErrors((prev) => ({ ...prev, address: '' }));
                      }}
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: '6px',
                        border: `1px solid ${checkoutErrors.address ? '#B91C1C' : 'var(--mf-border)'}`,
                        backgroundColor: '#ffffff',
                      }}
                    />
                    {checkoutErrors.address && (
                      <span style={{ color: '#B91C1C', fontSize: '0.78rem', marginTop: '4px', display: 'block' }}>
                        {checkoutErrors.address}
                      </span>
                    )}
                  </div>

                  <div style={{ background: '#F4F1EA', padding: '15px', borderRadius: '8px', margin: '10px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                      <span>Subtotal (excluding GST):</span>
                      <span>{formatINR(cartTotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
                      <span>GST ({GST_RATE}%):</span>
                      <span>{formatINR(cartGst)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.85rem', color: 'var(--mf-muted)' }}>
                      <span>Round Off:</span>
                      <span>
                        {cartRoundOff >= 0 ? '+' : '-'}
                        {formatINR(Math.abs(cartRoundOff))}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #DDD6C7', paddingTop: '10px', fontWeight: '700' }}>
                      <span>Total payable:</span>
                      <span>{formatINR(cartGrandTotal)}</span>
                    </div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--mf-muted)', margin: '8px 0 0', lineHeight: 1.4 }}>
                      Final amount is calculated by the server. 18% GST and round-off to 999 are applied at checkout.
                    </p>
                  </div>

                  <p style={{ fontSize: '0.8rem', color: '#5A5147', margin: '4px 0 2px', lineHeight: 1.4 }}>
                    Policy: All orders are final. Cancellations, returns, and refunds are not permitted once placed.
                  </p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--mf-muted)', margin: '0 0 10px', textAlign: 'center', lineHeight: 1.4 }}>
                    You will be redirected to Razorpay to complete your payment securely.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingCheckout || cart.length === 0}
                    style={{
                      width: '100%',
                      background: submittingCheckout ? '#7A7267' : 'var(--mf-accent)',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '15px 18px',
                      borderRadius: '8px',
                      fontWeight: '700',
                      fontSize: '1rem',
                      cursor: submittingCheckout ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {submittingCheckout ? 'Opening secure payment...' : `Proceed to Pay ${formatINR(cartGrandTotal)}`}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: '15px' }}>🎉</div>
                <h2 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '1.5rem', color: '#241E18', marginBottom: '10px' }}>
                  Order Placed Successfully!
                </h2>
                {orderRef && (
                  <p style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--mf-accent)', marginBottom: '10px' }}>
                    Order Reference: {orderRef}
                  </p>
                )}
                <p style={{ fontSize: '0.95rem', color: '#5A5147', lineHeight: '1.6', marginBottom: '25px' }}>
                  Thank you, <b>{customerInfo.name}</b>. Our showroom team at Virugambakkam, Chennai will call you shortly on <b>{customerInfo.phone}</b> to coordinate delivery and white-glove setup.
                </p>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <a
                    href={buildOrderConfirmationWhatsAppUrl(lastConfirmedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      background: '#25D366',
                      color: '#FFFFFF',
                      textDecoration: 'none',
                      padding: '12px 20px',
                      borderRadius: '8px',
                      fontWeight: '600',
                    }}
                  >
                    Confirm Order on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setOrderRef('');
                      setLastConfirmedOrder(null);
                      setIsCheckoutOpen(false);
                    }}
                    style={{
                      background: 'var(--mf-accent)',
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
              </div>
            )}
          </div>
        </div>
      )}
      {notifyTargetProduct && (
        <div
          onClick={() => setNotifyTargetProduct(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(24, 19, 14, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#FFFDF8',
              color: '#241E18',
              borderRadius: '14px',
              padding: '24px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>
              Notify Me When Restocked
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: '#5E5346' }}>
              {notifyTargetProduct.title || notifyTargetProduct.name}
            </p>
            {notifySubmitted ? (
              <div>
                <p style={{ margin: '0 0 14px', fontSize: '0.9rem', color: '#246B3B', fontWeight: '600' }}>
                  We have noted your request and will reach out when this item returns to stock.
                </p>
                <button
                  type="button"
                  onClick={() => setNotifyTargetProduct(null)}
                  style={{
                    background: '#3F4A32',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '9px 18px',
                    borderRadius: '8px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitNotifyRequest}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px' }}>
                  Phone Number or Email
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. +91 98400 00000 or name@example.com"
                  value={notifyContact}
                  onChange={(e) => setNotifyContact(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #CFC5B0',
                    marginBottom: '14px',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setNotifyTargetProduct(null)}
                    style={{
                      background: 'transparent',
                      color: '#241E18',
                      border: '1px solid #CFC5B0',
                      padding: '9px 14px',
                      borderRadius: '8px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{
                      background: '#3F4A32',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '9px 16px',
                      borderRadius: '8px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Notify Me
                  </button>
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
            <p className="mf-footer-text" style={{ color: '#E8D8BE', fontWeight: '600' }}>
              Exclusive India Dealer for Conch & Chakra (Pooja Mandirs, Swings, Ayyappa Steps, Golu Padis & Baby Cradles)
            </p>
            <a
              href={mapsLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mf-footer-link"
            >
              View Showroom on Google Maps ({ratingBadgeText})
            </a>
          </div>

          <div className="mf-footer-col mf-footer-reviews">
            <h3 className="mf-footer-heading">Customer Feedback</h3>
            <div className="mf-footer-review-list">
              {displayedReviews.slice(0, 3).map((item, reviewIdx) => (
                <div key={`${item.authorName || 'fb'}-${reviewIdx}`} className="mf-footer-review-item">
                  <p className="mf-footer-quote">"{item.text}"</p>
                  <span className="mf-footer-author">
                    <span className="mf-footer-stars">{'\u2605'.repeat(Math.min(5, Math.max(4, Number(item.rating || 5))))}</span> · {item.authorName || 'Google Customer'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </footer>

    </div>
  );
}