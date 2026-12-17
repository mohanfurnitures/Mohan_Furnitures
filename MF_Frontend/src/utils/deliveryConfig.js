import API from '../api/axios';

export const DELIVERY_CONFIG_KEY = 'mf_delivery_config_v1';

export const DEFAULT_DELIVERY_CONFIG = {
  showroomPincode: '600092',
  showroomAddress: '43, Arcot Rd, Virugambakkam, Chennai 600092',
  whatsappNumber: '919840000000',
  pickupEnabled: true,
  pickupLabel: 'Free Showroom Pickup (43, Arcot Rd, Virugambakkam, Chennai 600092)',
  freeDeliveryCampaign: {
    enabled: false,
    minOrderValue: 25000,
    label: 'Free Chennai delivery on eligible orders',
    freeZoneIds: [],
    freeProductIds: [],
  },
  handlingTerms: {
    unloading: 'Standard Porter ground-floor / doorstep unloading included.',
    upperFloor: 'Upper-floor manual carry (without service lift) is chargeable separately based on floor count and item size.',
    installation: 'Basic assembly/installation for beds, wardrobes, and mandirs is coordinated post-delivery by our team.',
  },
  zones: [
    {
      id: 'zone_0_5',
      name: 'Zone A (0-5 km)',
      rangeLabel: '0-5 km from Virugambakkam',
      pincodes: ['600092', '600093', '600087', '600026', '600078', '600083', '600095'],
      charges: { small: 250, medium: 450, large: 700 },
      etaText: 'Same-day / Next-day Porter dispatch',
      freeDelivery: false,
    },
    {
      id: 'zone_5_10',
      name: 'Zone B (5-10 km)',
      rangeLabel: '5-10 km from Virugambakkam',
      pincodes: ['600024', '600017', '600032', '600033', '600040', '600102', '600106', '600116', '600089', '600094', '600101', '600034', '600015'],
      charges: { small: 350, medium: 650, large: 950 },
      etaText: '1-2 business days via Porter',
      freeDelivery: false,
    },
    {
      id: 'zone_10_20',
      name: 'Zone C (10-20 km)',
      rangeLabel: '10-20 km from Virugambakkam',
      pincodes: ['600004', '600014', '600018', '600020', '600028', '600041', '600042', '600053', '600058', '600037', '600088', '600091', '600096', '600097', '600100', '600061', '600016'],
      charges: { small: 500, medium: 850, large: 1300 },
      etaText: '2-3 business days via Porter',
      freeDelivery: false,
    },
    {
      id: 'zone_20_35',
      name: 'Zone D (20-35 km)',
      rangeLabel: '20-35 km from Virugambakkam',
      pincodes: ['600044', '600045', '600043', '600054', '600059', '600063', '600073', '600119', '600125', '600126', '600127', '600130', '600060', '600115'],
      charges: { small: 750, medium: 1200, large: 1850 },
      etaText: '2-4 business days via Porter',
      freeDelivery: false,
    },
  ],
  productSizeOverrides: {},
  sizeLabels: {
    small: 'Small (2-Wheeler / Mini Porter)',
    medium: 'Medium (3-Wheeler / Ape Porter)',
    large: 'Large (Tata Ace / 8ft Pickup)',
  },
};

const SIZE_RANK = { small: 1, medium: 2, large: 3 };

export function loadDeliveryConfig() {
  try {
    const raw = localStorage.getItem(DELIVERY_CONFIG_KEY);
    if (!raw) return DEFAULT_DELIVERY_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_DELIVERY_CONFIG,
      ...parsed,
      freeDeliveryCampaign: {
        ...DEFAULT_DELIVERY_CONFIG.freeDeliveryCampaign,
        ...(parsed.freeDeliveryCampaign || {}),
      },
      handlingTerms: {
        ...DEFAULT_DELIVERY_CONFIG.handlingTerms,
        ...(parsed.handlingTerms || {}),
      },
      zones: Array.isArray(parsed.zones) && parsed.zones.length > 0
        ? parsed.zones
        : DEFAULT_DELIVERY_CONFIG.zones,
      productSizeOverrides: parsed.productSizeOverrides || {},
    };
  } catch {
    return DEFAULT_DELIVERY_CONFIG;
  }
}

export function saveDeliveryConfig(config) {
  try {
    localStorage.setItem(DELIVERY_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function inferProductDeliverySize(product, config = loadDeliveryConfig()) {
  const pid = String(product?.id ?? '');
  if (pid && config.productSizeOverrides?.[pid]) {
    return config.productSizeOverrides[pid];
  }
  const text = `${product?.category || ''} ${product?.title || product?.name || ''}`.toLowerCase();
  if (
    text.includes('sofa') ||
    text.includes('dining') ||
    text.includes('wardrobe') ||
    text.includes('cupboard') ||
    text.includes('cot') ||
    text.includes('bed') ||
    text.includes('almirah') ||
    text.includes('swing') ||
    text.includes('oonjal') ||
    text.includes('jhoola')
  ) {
    return 'large';
  }
  if (
    text.includes('golu') ||
    text.includes('ayyappa') ||
    text.includes('iyyappa') ||
    text.includes('stool') ||
    text.includes('lamp') ||
    text.includes('decor') ||
    text.includes('pillow')
  ) {
    return 'small';
  }
  return 'medium';
}

export function getOrderVehicleSize(items, config = loadDeliveryConfig()) {
  if (!Array.isArray(items) || items.length === 0) return 'small';
  let maxRank = 1;
  let mediumCount = 0;

  for (const entry of items) {
    const prod = entry.product || entry;
    const qty = Math.max(1, Number(entry.quantity || 1));
    const size = inferProductDeliverySize(prod, config);
    const rank = SIZE_RANK[size] || 2;
    if (rank > maxRank) maxRank = rank;
    if (size === 'medium') mediumCount += qty;
  }

  if (maxRank === 2 && mediumCount >= 3) {
    return 'large';
  }
  return maxRank === 3 ? 'large' : maxRank === 2 ? 'medium' : 'small';
}

export function calculateDeliveryQuote({ pincode, items = [], orderSubtotal = 0, fulfillment = 'delivery', config = loadDeliveryConfig() }) {
  if (fulfillment === 'pickup') {
    return {
      status: 'pickup',
      serviceable: true,
      charge: 0,
      isFree: true,
      vehicleSize: getOrderVehicleSize(items, config),
      label: config.pickupLabel,
      etaText: 'Ready for pickup once confirmed by showroom',
    };
  }

  const cleanPin = String(pincode || '').replace(/\D/g, '').slice(0, 6);
  if (cleanPin.length !== 6) {
    return { status: 'invalid', serviceable: false, message: 'Enter a valid 6-digit PIN code.' };
  }

  const vehicleSize = getOrderVehicleSize(items, config);
  const matchedZone = (config.zones || []).find((z) =>
    (z.pincodes || []).map((p) => String(p).trim()).includes(cleanPin),
  );

  if (!matchedZone) {
    return {
      status: 'outstation',
      serviceable: false,
      pincode: cleanPin,
      vehicleSize,
      charge: null,
      message: 'Beyond 35 km / outstation PIN code. Please enquire on WhatsApp for transport charges.',
    };
  }

  const campaign = config.freeDeliveryCampaign || {};
  const allItemsFree =
    items.length > 0 &&
    items.every((entry) => {
      const prod = entry.product || entry;
      return (campaign.freeProductIds || []).map(String).includes(String(prod?.id));
    });

  const qualifiesFree =
    Boolean(matchedZone.freeDelivery) ||
    allItemsFree ||
    (Boolean(campaign.enabled) &&
      (campaign.freeZoneIds || []).includes(matchedZone.id)) ||
    (Boolean(campaign.enabled) &&
      Number(campaign.minOrderValue || 0) > 0 &&
      Number(orderSubtotal) >= Number(campaign.minOrderValue));

  const baseCharge = Number(matchedZone.charges?.[vehicleSize] ?? 0);

  return {
    status: 'serviceable',
    serviceable: true,
    pincode: cleanPin,
    zone: matchedZone,
    vehicleSize,
    vehicleLabel: config.sizeLabels?.[vehicleSize] || vehicleSize,
    baseCharge,
    charge: qualifiesFree ? 0 : baseCharge,
    isFree: qualifiesFree,
    etaText: matchedZone.etaText || '2-3 business days via Porter',
    freeReason: matchedZone.freeDelivery
      ? `Free delivery in ${matchedZone.name}`
      : allItemsFree
        ? 'Free delivery on selected product(s)'
        : qualifiesFree
          ? campaign.label || 'Promotional free delivery applied'
          : '',
  };
}

export function buildTransportWhatsappUrl({ pincode, items = [], config = loadDeliveryConfig() }) {
  const num = String(config.whatsappNumber || '').replace(/\D/g, '');
  const summary = items
    .map((entry) => {
      const prod = entry.product || entry;
      const qty = Math.max(1, Number(entry.quantity || 1));
      return `- ${prod?.title || prod?.name || 'Furniture item'} (Qty: ${qty})`;
    })
    .join('\n');
  const message = encodeURIComponent(
    `Hello Mohan Furnitures, I would like a transport/delivery quote for PIN code ${pincode || '(not provided)'}:\n${summary}\nPlease share the freight charges and estimated delivery time.`,
  );
  return `https://wa.me/${num}?text=${message}`;
}

export function mergeDeliveryConfig(raw) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) {
    return DEFAULT_DELIVERY_CONFIG;
  }
  return {
    ...DEFAULT_DELIVERY_CONFIG,
    ...raw,
    freeDeliveryCampaign: {
      ...DEFAULT_DELIVERY_CONFIG.freeDeliveryCampaign,
      ...(raw.freeDeliveryCampaign || {}),
    },
    handlingTerms: {
      ...DEFAULT_DELIVERY_CONFIG.handlingTerms,
      ...(raw.handlingTerms || {}),
    },
    zones: Array.isArray(raw.zones) && raw.zones.length > 0
      ? raw.zones
      : DEFAULT_DELIVERY_CONFIG.zones,
    productSizeOverrides: raw.productSizeOverrides || {},
  };
}

export async function fetchDeliveryConfigFromApi() {
  try {
    const res = await API.get('/api/delivery-config');
    const merged = mergeDeliveryConfig(res?.data);
    saveDeliveryConfig(merged);
    return merged;
  } catch {
    return loadDeliveryConfig();
  }
}

export async function persistDeliveryConfigToApi(config) {
  saveDeliveryConfig(config);
  const res = await API.put('/api/delivery-config', config);
  const merged = mergeDeliveryConfig(res?.data || config);
  saveDeliveryConfig(merged);
  return merged;
}
