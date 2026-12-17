import React, { useEffect, useMemo, useState } from 'react';
import {
  buildTransportWhatsappUrl,
  calculateDeliveryQuote,
  fetchDeliveryConfigFromApi,
  loadDeliveryConfig,
} from '../utils/deliveryConfig';

export default function DeliveryChecker({
  items = [],
  orderSubtotal = 0,
  onQuoteChange,
  compact = false,
}) {
  const [config, setConfig] = useState(() => loadDeliveryConfig());
  const [pincode, setPincode] = useState(() => {
    try {
      return localStorage.getItem('mf_last_pincode') || '';
    } catch {
      return '';
    }
  });
  const [fulfillment, setFulfillment] = useState('delivery');
  const [checkedPin, setCheckedPin] = useState(pincode);

  useEffect(() => {
    let active = true;
    fetchDeliveryConfigFromApi().then((remoteCfg) => {
      if (active && remoteCfg) setConfig(remoteCfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const quote = useMemo(() => {
    if (fulfillment === 'pickup') {
      return calculateDeliveryQuote({
        pincode: checkedPin,
        items,
        orderSubtotal,
        fulfillment: 'pickup',
        config,
      });
    }
    if (!checkedPin) return null;
    return calculateDeliveryQuote({
      pincode: checkedPin,
      items,
      orderSubtotal,
      fulfillment: 'delivery',
      config,
    });
  }, [checkedPin, config, fulfillment, items, orderSubtotal]);

  const handleCheck = (e) => {
    e?.preventDefault();
    const clean = pincode.replace(/\D/g, '').slice(0, 6);
    setPincode(clean);
    setCheckedPin(clean);
    try {
      localStorage.setItem('mf_last_pincode', clean);
    } catch {
      // Ignore storage errors
    }
    const nextQuote = calculateDeliveryQuote({
      pincode: clean,
      items,
      orderSubtotal,
      fulfillment,
      config,
    });
    onQuoteChange?.(nextQuote, fulfillment);
  };

  const handleFulfillmentChange = (nextMode) => {
    setFulfillment(nextMode);
    const nextQuote = calculateDeliveryQuote({
      pincode: checkedPin || pincode,
      items,
      orderSubtotal,
      fulfillment: nextMode,
      config,
    });
    onQuoteChange?.(nextQuote, nextMode);
  };

  return (
    <div
      style={{
        marginTop: compact ? '12px' : '16px',
        marginBottom: compact ? '12px' : '16px',
        padding: compact ? '12px 13px' : '14px 16px',
        borderRadius: '10px',
        border: '1px solid #DDD0BC',
        background: '#FAF6EE',
        fontSize: '0.84rem',
        color: '#2B2118',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.65)',
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: '8px',
          flexWrap: 'wrap',
          marginBottom: '10px',
        }}
      >
        <button
          type="button"
          onClick={() => handleFulfillmentChange('delivery')}
          style={{
            padding: '6px 12px',
            borderRadius: '999px',
            border: fulfillment === 'delivery' ? '1px solid #6B4216' : '1px solid #C8BC9F',
            background: fulfillment === 'delivery' ? '#6B4216' : '#FFFFFF',
            color: fulfillment === 'delivery' ? '#FFFFFF' : '#2B2118',
            fontWeight: 600,
            fontSize: '0.77rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          Porter Delivery
        </button>
        {config.pickupEnabled && (
          <button
            type="button"
            onClick={() => handleFulfillmentChange('pickup')}
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              border: fulfillment === 'pickup' ? '1px solid #3F4A32' : '1px solid #C8BC9F',
              background: fulfillment === 'pickup' ? '#3F4A32' : '#FFFFFF',
              color: fulfillment === 'pickup' ? '#FFFFFF' : '#2B2118',
              fontWeight: 600,
              fontSize: '0.77rem',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            Free Showroom Pickup
          </button>
        )}
      </div>

      {fulfillment === 'delivery' ? (
        <form
          onSubmit={handleCheck}
          style={{
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincode}
            onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Enter 6-digit PIN code"
            style={{
              flex: 1,
              minWidth: '140px',
              padding: '8px 11px',
              borderRadius: '8px',
              border: '1px solid #BFAE92',
              background: '#FFFFFF',
              color: '#1F1710',
              fontSize: '0.86rem',
              fontWeight: 500,
              outline: 'none',
            }}
          />
          <button
            type="submit"
            style={{
              padding: '8px 15px',
              borderRadius: '8px',
              border: 'none',
              background: '#2B2118',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.82rem',
              cursor: 'pointer',
              flexShrink: 0,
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
          {config.pickupLabel} ? ?0 delivery charge
        </div>
      )}

      {quote?.status === 'invalid' && (
        <p style={{ margin: '8px 0 0', color: '#991B1B', fontSize: '0.8rem', fontWeight: 500 }}>
          {quote.message}
        </p>
      )}

      {quote?.status === 'serviceable' && (
        <div
          style={{
            marginTop: '10px',
            padding: '9px 11px',
            borderRadius: '8px',
            background: '#FFFFFF',
            border: '1px solid #E6DEC8',
            lineHeight: 1.5,
            color: '#2B2118',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.83rem' }}>
            {quote.zone.name} ? {quote.vehicleLabel}
          </div>
          <div style={{ marginTop: '2px', fontSize: '0.82rem' }}>
            Estimated Delivery Charge:{' '}
            {quote.isFree ? (
              <strong style={{ color: '#2F4324' }}>FREE ({quote.freeReason})</strong>
            ) : (
              <strong style={{ color: '#2B2118' }}>
                ?{Number(quote.charge).toLocaleString('en-IN')}
              </strong>
            )}{' '}
            <span style={{ color: '#6B5E50', fontSize: '0.78rem' }}>
              ({quote.etaText})
            </span>
          </div>
        </div>
      )}

      {quote?.status === 'outstation' && (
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
            href={buildTransportWhatsappUrl({ pincode: quote.pincode, items, config })}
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
            Enquire on WhatsApp for Transport Quote
          </a>
        </div>
      )}

      <div
        style={{
          marginTop: '10px',
          paddingTop: '9px',
          borderTop: '1px solid #E5DCCB',
          fontSize: '0.75rem',
          color: '#5A4E41',
          lineHeight: 1.5,
        }}
      >
        <div>? {config.handlingTerms.unloading}</div>
        <div style={{ marginTop: '3px' }}>? {config.handlingTerms.upperFloor}</div>
        <div style={{ marginTop: '3px' }}>? {config.handlingTerms.installation}</div>
      </div>
    </div>
  );
}
