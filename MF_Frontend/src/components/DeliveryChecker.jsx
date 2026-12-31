import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTransportWhatsappUrl,
  fetchDeliveryConfigFromApi,
  loadDeliveryConfig,
} from '../utils/deliveryConfig';

// Showroom origin: 43, Arcot Rd, Virugambakkam, Chennai 600092
const SHOWROOM_COORDS = { lat: 13.0585, lon: 80.1936 };

// Approximate coordinates for Chennai PIN codes to compute distance from showroom
const PIN_COORDS = {
  '600001': { lat: 13.0827, lon: 80.2855 },
  '600002': { lat: 13.0736, lon: 80.2736 },
  '600004': { lat: 13.0336, lon: 80.2676 },
  '600006': { lat: 13.0604, lon: 80.2591 },
  '600008': { lat: 13.0772, lon: 80.2588 },
  '600010': { lat: 13.0785, lon: 80.2244 },
  '600017': { lat: 13.0418, lon: 80.2341 },
  '600018': { lat: 13.0405, lon: 80.2512 },
  '600020': { lat: 13.0012, lon: 80.2565 },
  '600024': { lat: 13.0519, lon: 80.2121 },
  '600026': { lat: 13.0558, lon: 80.2119 },
  '600028': { lat: 13.0213, lon: 80.2672 },
  '600030': { lat: 13.0732, lon: 80.2215 },
  '600032': { lat: 13.0067, lon: 80.2206 },
  '600033': { lat: 13.0382, lon: 80.2255 },
  '600034': { lat: 13.0569, lon: 80.2425 },
  '600040': { lat: 13.085, lon: 80.2101 },
  '600041': { lat: 12.9899, lon: 80.2636 },
  '600042': { lat: 12.9854, lon: 80.218 },
  '600056': { lat: 13.0496, lon: 80.1469 },
  '600075': { lat: 13.1067, lon: 80.1489 },
  '600077': { lat: 13.1143, lon: 80.1548 },
  '600078': { lat: 13.0725, lon: 80.193 },
  '600083': { lat: 13.0369, lon: 80.1982 },
  '600087': { lat: 13.0637, lon: 80.184 },
  '600088': { lat: 13.0332, lon: 80.1592 },
  '600089': { lat: 13.0109, lon: 80.2036 },
  '600092': { lat: 13.0585, lon: 80.1936 },
  '600093': { lat: 13.0664, lon: 80.2096 },
  '600094': { lat: 13.0794, lon: 80.1945 },
  '600095': { lat: 13.0281, lon: 80.1806 },
  '600100': { lat: 12.9516, lon: 80.1804 },
  '600107': { lat: 13.0758, lon: 80.1755 },
  '600115': { lat: 12.9229, lon: 80.1275 },
  '600116': { lat: 12.9716, lon: 80.1437 },
  '600119': { lat: 12.8996, lon: 80.2279 },
  '600130': { lat: 12.8406, lon: 80.1534 },
};

const HEAVY_KEYWORDS =
  /sofa|dining|cot|bed|wardrobe|almirah|cupboard|mandir|pooja|mattress|office|desk|swing|oonjal|jhoola/i;

const formatINR = (value) => `\u20B9${Number(value || 0).toLocaleString('en-IN')}`;

const isHeavyCart = (items = []) =>
  items.some((item) => {
    const qty = Number(item?.quantity || 1);
    const text = `${item?.title || ''} ${item?.name || ''} ${item?.category || ''} ${item?.description || ''}`;
    return qty >= 2 || HEAVY_KEYWORDS.test(text);
  });

const extractPincode = (value = '') => {
  const match = String(value || '').match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : String(value || '').replace(/\D/g, '').slice(0, 6);
};

// Road-factor Haversine distance in km from Virugambakkam showroom
const getDistanceKmFromShowroom = (pincode) => {
  const coords = PIN_COORDS[pincode];
  if (!coords) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(coords.lat - SHOWROOM_COORDS.lat);
  const dLon = toRad(coords.lon - SHOWROOM_COORDS.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(SHOWROOM_COORDS.lat)) *
      Math.cos(toRad(coords.lat)) *
      Math.sin(dLon / 2) ** 2;
  const straightKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((straightKm * 1.25).toFixed(1));
};

const getSlabForDistance = (distanceKm) => {
  if (distanceKm <= 5) {
    return { id: 'zone_a', label: '0–5 km', small: 250, heavy: 500, eta: 'Same day / 1–2 days' };
  }
  if (distanceKm <= 10) {
    return { id: 'zone_b', label: '5–10 km', small: 350, heavy: 700, eta: '1–2 days' };
  }
  if (distanceKm <= 20) {
    return { id: 'zone_c', label: '10–20 km', small: 500, heavy: 1000, eta: '2–3 days' };
  }
  if (distanceKm <= 35) {
    return { id: 'zone_d', label: '20–35 km', small: 750, heavy: 1500, eta: '2–4 days' };
  }
  return null;
};

export const calculatePincodeDeliveryQuote = ({
  pincode,
  items = [],
  orderSubtotal = 0,
  fulfillment = 'delivery',
  config = null,
}) => {
  const cleanPin = extractPincode(pincode);

  if (fulfillment === 'pickup') {
    return {
      status: 'serviceable',
      serviceable: true,
      requiresEnquiry: false,
      isFree: true,
      pincode: cleanPin,
      distanceKm: 0,
      zone: { id: 'pickup', name: config?.pickupLabel || 'Showroom Pickup (Virugambakkam)' },
      tierLabel: 'Showroom Pickup',
      shipmentSummary: 'Showroom Pickup · Virugambakkam',
      charge: 0,
      etaText: 'Ready at showroom',
    };
  }

  if (cleanPin.length !== 6) {
    return {
      status: 'pending',
      serviceable: false,
      requiresEnquiry: false,
      isFree: false,
      pincode: cleanPin,
      distanceKm: null,
      zone: null,
      shipmentSummary: 'Enter 6-digit PIN',
      charge: 0,
      message: 'Enter a 6-digit PIN code to calculate distance and delivery charges from the showroom.',
    };
  }

  const distanceKm = getDistanceKmFromShowroom(cleanPin);
  if (distanceKm === null) {
    return {
      status: 'outstation',
      serviceable: false,
      requiresEnquiry: true,
      isFree: false,
      pincode: cleanPin,
      distanceKm: null,
      zone: { id: 'beyond_35km', name: 'Beyond 35 km / Unmapped PIN' },
      shipmentSummary: `PIN ${cleanPin} · Enquiry`,
      charge: 0,
      message: `PIN ${cleanPin} is beyond our auto-calculated showroom radius. Please enquire on WhatsApp for transport charges.`,
    };
  }

  const slab = getSlabForDistance(distanceKm);
  if (!slab) {
    return {
      status: 'outstation',
      serviceable: false,
      requiresEnquiry: true,
      isFree: false,
      pincode: cleanPin,
      distanceKm,
      zone: { id: 'beyond_35km', name: 'Beyond 35 km' },
      shipmentSummary: `PIN ${cleanPin} · ${distanceKm} km`,
      charge: 0,
      message: `PIN ${cleanPin} is ~${distanceKm} km from the showroom (beyond 35 km). Please enquire on WhatsApp for transport charges.`,
    };
  }

  const cfgZones = Array.isArray(config?.zones) ? config.zones : [];
  const cfgZone = cfgZones.find((z) => z?.id === slab.id);
  const heavy = isHeavyCart(items);
  const charge = Number(heavy ? cfgZone?.heavyCharge ?? slab.heavy : cfgZone?.smallCharge ?? slab.small);

  return {
    status: 'serviceable',
    serviceable: true,
    requiresEnquiry: false,
    isFree: charge === 0,
    pincode: cleanPin,
    orderSubtotal,
    distanceKm,
    zone: { id: slab.id, name: `${slab.label} (${distanceKm} km)` },
    tierLabel: heavy ? 'Heavy furniture' : 'Small products',
    shipmentSummary: `PIN ${cleanPin} · ${distanceKm} km`,
    charge,
    etaText: cfgZone?.etaText || slab.eta,
  };
};

export default function DeliveryChecker({
  items = [],
  orderSubtotal = 0,
  addressPincode = '',
  fulfillment: controlledFulfillment,
  onQuoteChange,
  compact = false,
}) {
  const [config, setConfig] = useState(() => loadDeliveryConfig());
  const [pincode, setPincode] = useState(() => {
    try {
      return extractPincode(addressPincode || localStorage.getItem('mf_last_pincode') || '');
    } catch {
      return extractPincode(addressPincode);
    }
  });
  // The parent owns the choice when it passes `fulfillment`. Keeping a second copy
  // here made the two overwrite each other on every render (visible as jitter).
  const [localFulfillment, setLocalFulfillment] = useState('delivery');
  const fulfillment = controlledFulfillment || localFulfillment;
  const lastSyncedAddressPinRef = useRef(extractPincode(addressPincode));

  useEffect(() => {
    const derived = extractPincode(addressPincode);
    if (derived.length === 6 && derived !== lastSyncedAddressPinRef.current) {
      lastSyncedAddressPinRef.current = derived;
      setPincode(derived);
      try {
        localStorage.setItem('mf_last_pincode', derived);
      } catch {}
    }
  }, [addressPincode]);

  useEffect(() => {
    let active = true;
    fetchDeliveryConfigFromApi().then((remoteCfg) => {
      if (active && remoteCfg) setConfig(remoteCfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const quote = useMemo(
    () =>
      calculatePincodeDeliveryQuote({
        pincode,
        items,
        orderSubtotal,
        fulfillment,
        config,
      }),
    [config, fulfillment, items, orderSubtotal, pincode]
  );

  useEffect(() => {
    onQuoteChange?.(quote, fulfillment);
  }, [quote, fulfillment, onQuoteChange]);

  // Tell the parent only when the customer actually clicks.
  const chooseFulfillment = (mode) => {
    setLocalFulfillment(mode);
    onQuoteChange?.(
      calculatePincodeDeliveryQuote({ pincode, items, orderSubtotal, fulfillment: mode, config }),
      mode
    );
  };

  const persistPincode = (nextPin) => {
    try {
      if (nextPin.length === 6) {
        localStorage.setItem('mf_last_pincode', nextPin);
      } else if (!nextPin) {
        localStorage.removeItem('mf_last_pincode');
      }
    } catch {}
  };

  const handlePincodeChange = (e) => {
    const nextPin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPincode(nextPin);
    persistPincode(nextPin);
  };

  const handleClearPincode = () => {
    setPincode('');
    lastSyncedAddressPinRef.current = '';
    persistPincode('');
    const nextQuote = calculatePincodeDeliveryQuote({
      pincode: '',
      items,
      orderSubtotal,
      fulfillment,
      config,
    });
    onQuoteChange?.(nextQuote, fulfillment);
  };

  const handleCheck = (e) => {
    e?.preventDefault();
    const cleanPin = extractPincode(pincode);
    setPincode(cleanPin);
    persistPincode(cleanPin);
    const nextQuote = calculatePincodeDeliveryQuote({
      pincode: cleanPin,
      items,
      orderSubtotal,
      fulfillment,
      config,
    });
    onQuoteChange?.(nextQuote, fulfillment);
  };

  const handlingNotes = [
    config?.handlingTerms?.unloading,
    config?.handlingTerms?.upperFloor,
    config?.handlingTerms?.installation,
  ].filter(Boolean);

  const isEnquiryRequired =
    fulfillment === 'delivery' && (quote.status === 'outstation' || quote.requiresEnquiry);

  return (
    <div
      style={{
        marginTop: compact ? '10px' : '16px',
        marginBottom: compact ? '10px' : '16px',
        padding: compact ? '11px 12px' : '14px 16px',
        borderRadius: '10px',
        border: '1px solid #DDD0BC',
        background: '#FAF6EE',
        fontSize: '0.84rem',
        color: '#2B2118',
      }}
    >
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <button
          type="button"
          onClick={() => chooseFulfillment('delivery')}
          style={{
            padding: '6px 12px',
            borderRadius: '999px',
            border: fulfillment === 'delivery' ? '1px solid #6B4216' : '1px solid #C8BC9F',
            background: fulfillment === 'delivery' ? '#6B4216' : '#FFFFFF',
            color: fulfillment === 'delivery' ? '#FFFFFF' : '#2B2118',
            fontWeight: 600,
            fontSize: '0.77rem',
            cursor: 'pointer',
          }}
        >
          Pincode Delivery
        </button>
        {config.pickupEnabled !== false && (
          <button
            type="button"
            onClick={() => chooseFulfillment('pickup')}
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              border: fulfillment === 'pickup' ? '1px solid #3F4A32' : '1px solid #C8BC9F',
              background: fulfillment === 'pickup' ? '#3F4A32' : '#FFFFFF',
              color: fulfillment === 'pickup' ? '#FFFFFF' : '#2B2118',
              fontWeight: 600,
              fontSize: '0.77rem',
              cursor: 'pointer',
            }}
          >
            Free Showroom Pickup
          </button>
        )}
      </div>

      {fulfillment === 'delivery' ? (
        <form onSubmit={handleCheck} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '130px', display: 'flex', alignItems: 'center' }}>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pincode}
              onChange={handlePincodeChange}
              placeholder="Enter 6-digit pincode"
              style={{
                width: '100%',
                padding: pincode ? '8px 30px 8px 11px' : '8px 11px',
                borderRadius: '8px',
                border: '1px solid #BFAE92',
                background: '#FFFFFF',
                color: '#1F1710',
                fontSize: '0.84rem',
              }}
            />
            {pincode && (
              <button
                type="button"
                aria-label="Clear pincode"
                onClick={handleClearPincode}
                style={{
                  position: 'absolute',
                  right: '8px',
                  background: 'transparent',
                  border: 'none',
                  color: '#6B5E50',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  lineHeight: 1,
                  padding: '2px',
                }}
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="submit"
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: 'none',
              background: '#2B2118',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            Check
          </button>
        </form>
      ) : (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            background: '#EEF5EA',
            border: '1px solid #C6D9BC',
            color: '#29421E',
            fontWeight: 600,
            fontSize: '0.82rem',
          }}
        >
          {config.pickupLabel || 'Showroom Pickup (Virugambakkam)'} · {formatINR(0)} delivery charge
        </div>
      )}

      {quote.status === 'pending' && fulfillment === 'delivery' && (
        <p style={{ margin: '8px 0 0', color: '#6B5E50', fontSize: '0.8rem' }}>
          {quote.message}
        </p>
      )}

      {quote.status === 'serviceable' && !isEnquiryRequired && (
        <div
          style={{
            marginTop: '10px',
            padding: '9px 11px',
            borderRadius: '8px',
            background: '#FFFFFF',
            border: '1px solid #E6DEC8',
            lineHeight: 1.5,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>
            {quote.shipmentSummary} · {quote.tierLabel}
          </div>
          <div style={{ marginTop: '2px', fontSize: '0.82rem' }}>
            Delivery Charge: <strong>{formatINR(quote.charge)}</strong>{' '}
            {quote.etaText && (
              <span style={{ color: '#6B5E50', fontSize: '0.78rem' }}>({quote.etaText})</span>
            )}
          </div>
        </div>
      )}

      {isEnquiryRequired && (
        <div
          style={{
            marginTop: '10px',
            padding: '9px 11px',
            borderRadius: '8px',
            background: '#FFF8EE',
            border: '1px solid #E8CFA8',
            lineHeight: 1.5,
          }}
        >
          <div style={{ color: '#7A4E24', fontWeight: 600, fontSize: '0.81rem' }}>
            {quote.message}
          </div>
          <a
            href={buildTransportWhatsappUrl({ pincode: quote.pincode || pincode, items, config })}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-block',
              marginTop: '8px',
              padding: '6px 12px',
              borderRadius: '7px',
              background: '#25D366',
              color: '#FFFFFF',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: '0.79rem',
            }}
          >
            Enquire on WhatsApp for Checkout Quote
          </a>
        </div>
      )}

      {handlingNotes.length > 0 && (
        <ul
          style={{
            listStyle: 'none',
            margin: '10px 0 0',
            padding: '9px 0 0',
            borderTop: '1px solid #E5DCCB',
            fontSize: '0.75rem',
            color: '#5A4E41',
            lineHeight: 1.5,
          }}
        >
          {handlingNotes.map((note, idx) => (
            <li key={`${idx}-${note}`} style={{ marginTop: idx === 0 ? 0 : '4px' }}>
              • {note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}