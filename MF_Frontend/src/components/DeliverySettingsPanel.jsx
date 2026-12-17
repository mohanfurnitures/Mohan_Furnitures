import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_DELIVERY_CONFIG,
  inferProductDeliverySize,
  loadDeliveryConfig,
  fetchDeliveryConfigFromApi,
  persistDeliveryConfigToApi,
  saveDeliveryConfig,
} from '../utils/deliveryConfig';

export default function DeliverySettingsPanel({ products = [] }) {
  const [config, setConfig] = useState(() => loadDeliveryConfig());
  const [savedMsg, setSavedMsg] = useState('');
  const [productQuery, setProductQuery] = useState('');

  useEffect(() => {
    let active = true;
    fetchDeliveryConfigFromApi().then((remoteCfg) => {
      if (active && remoteCfg) setConfig(remoteCfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const list = Array.isArray(products) ? products : [];
    if (!q) return list.slice(0, 25);
    return list
      .filter((p) => {
        const hay = `${p.id || ''} ${p.title || p.name || ''} ${p.category || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 50);
  }, [products, productQuery]);

  const markSaved = (msg = 'Delivery settings saved to storefront.') => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleSave = async () => {
    try {
      const saved = await persistDeliveryConfigToApi(config);
      setConfig(saved);
      markSaved('Saved to server & storefront! Product page and checkout now use these rates.');
    } catch (err) {
      saveDeliveryConfig(config);
      markSaved(err?.userMessage || 'Saved locally (backend sync pending).');
    }
  };

  const handleReset = async () => {
    setConfig(DEFAULT_DELIVERY_CONFIG);
    try {
      const saved = await persistDeliveryConfigToApi(DEFAULT_DELIVERY_CONFIG);
      setConfig(saved);
      markSaved('Reset to default Virugambakkam Porter zones on server & storefront.');
    } catch {
      saveDeliveryConfig(DEFAULT_DELIVERY_CONFIG);
      markSaved('Reset locally to default Virugambakkam Porter zones.');
    }
  };

  const updateZone = (zoneId, patch) => {
    setConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z)),
    }));
  };

  const updateZoneCharge = (zoneId, sizeKey, value) => {
    setConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) =>
        z.id === zoneId
          ? { ...z, charges: { ...z.charges, [sizeKey]: Number(value || 0) } }
          : z
      ),
    }));
  };

  const setProductSizeOverride = (productId, size) => {
    setConfig((prev) => ({
      ...prev,
      productSizeOverrides: {
        ...(prev.productSizeOverrides || {}),
        [String(productId)]: size,
      },
    }));
  };

  const toggleFreeProduct = (productId) => {
    const pid = String(productId);
    setConfig((prev) => {
      const current = (prev.freeDeliveryCampaign?.freeProductIds || []).map(String);
      const exists = current.includes(pid);
      const next = exists ? current.filter((id) => id !== pid) : [...current, pid];
      return {
        ...prev,
        freeDeliveryCampaign: {
          ...prev.freeDeliveryCampaign,
          freeProductIds: next,
        },
      };
    });
  };

  const cardStyle = {
    background: '#FFFFFF',
    border: '1px solid #E2D8C8',
    borderRadius: '10px',
    padding: '16px',
    marginBottom: '16px',
  };

  const inputStyle = {
    padding: '7px 10px',
    borderRadius: '6px',
    border: '1px solid #C8BC9F',
    fontSize: '0.86rem',
    width: '100%',
    boxSizing: 'border-box',
  };

  return (
    <section
      style={{
        marginTop: '28px',
        padding: '20px',
        borderRadius: '12px',
        background: '#FAF6EE',
        border: '1px solid #DFD4C2',
        color: '#2B2118',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
            Delivery & Porter Logistics Controls
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#6B5E50' }}>
            Manage Virugambakkam (600092) distance zones, PIN codes, vehicle charges, free delivery rules, product sizes, and handling terms.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleReset}
            style={{
              padding: '8px 14px',
              borderRadius: '7px',
              border: '1px solid #C8BC9F',
              background: '#FFFFFF',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.84rem',
            }}
          >
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            style={{
              padding: '8px 16px',
              borderRadius: '7px',
              border: 'none',
              background: '#2B2118',
              color: '#FFFFFF',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.84rem',
            }}
          >
            Save Delivery Settings
          </button>
        </div>
      </div>

      {savedMsg && (
        <div
          style={{
            marginBottom: '14px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#ECFDF3',
            border: '1px solid #ABEFC6',
            color: '#067647',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
        >
          {savedMsg}
        </div>
      )}

      {/* 1. Showroom Pickup & Outstation WhatsApp */}
      <div style={cardStyle}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>
          Showroom Pickup & Outstation WhatsApp
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              WhatsApp Number (with 91)
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.whatsappNumber}
              onChange={(e) => setConfig({ ...config, whatsappNumber: e.target.value })}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Pickup Label
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.pickupLabel}
              onChange={(e) => setConfig({ ...config, pickupLabel: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '18px' }}>
            <input
              id="mf-pickup-toggle"
              type="checkbox"
              checked={Boolean(config.pickupEnabled)}
              onChange={(e) => setConfig({ ...config, pickupEnabled: e.target.checked })}
            />
            <label htmlFor="mf-pickup-toggle" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
              Enable Free Showroom Pickup
            </label>
          </div>
        </div>
      </div>

      {/* 2. Chennai Distance Zones & Porter Rates */}
      <div style={cardStyle}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>
          Chennai Delivery Zones & Vehicle Rates (INR)
        </h3>
        <div style={{ display: 'grid', gap: '14px' }}>
          {config.zones.map((zone) => (
            <div
              key={zone.id}
              style={{
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #E5DCCB',
                background: '#FFFDFA',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <input
                  type="text"
                  value={zone.name}
                  onChange={(e) => updateZone(zone.id, { name: e.target.value })}
                  style={{ ...inputStyle, maxWidth: '240px', fontWeight: 700 }}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(zone.freeDelivery)}
                    onChange={(e) => updateZone(zone.id, { freeDelivery: e.target.checked })}
                  />
                  Free delivery in this zone
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px', marginBottom: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.74rem', color: '#6B5E50' }}>Small (INR)</label>
                  <input
                    type="number"
                    min="0"
                    style={inputStyle}
                    value={zone.charges.small}
                    onChange={(e) => updateZoneCharge(zone.id, 'small', e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', color: '#6B5E50' }}>Medium (INR)</label>
                  <input
                    type="number"
                    min="0"
                    style={inputStyle}
                    value={zone.charges.medium}
                    onChange={(e) => updateZoneCharge(zone.id, 'medium', e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', color: '#6B5E50' }}>Large (INR)</label>
                  <input
                    type="number"
                    min="0"
                    style={inputStyle}
                    value={zone.charges.large}
                    onChange={(e) => updateZoneCharge(zone.id, 'large', e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', color: '#6B5E50' }}>ETA Text</label>
                  <input
                    type="text"
                    style={inputStyle}
                    value={zone.etaText || ''}
                    onChange={(e) => updateZone(zone.id, { etaText: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '0.74rem', color: '#6B5E50' }}>
                  PIN Codes (comma-separated 6-digit codes)
                </label>
                <textarea
                  rows={2}
                  style={{ ...inputStyle, fontFamily: 'monospace' }}
                  value={(zone.pincodes || []).join(', ')}
                  onChange={(e) =>
                    updateZone(zone.id, {
                      pincodes: e.target.value
                        .split(',')
                        .map((p) => p.replace(/\D/g, '').slice(0, 6))
                        .filter(Boolean),
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Promotional Free Delivery Campaign */}
      <div style={cardStyle}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>
          Promotional Free Delivery Campaign
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={Boolean(config.freeDeliveryCampaign.enabled)}
              onChange={(e) =>
                setConfig({
                  ...config,
                  freeDeliveryCampaign: {
                    ...config.freeDeliveryCampaign,
                    enabled: e.target.checked,
                  },
                })
              }
            />
            Enable promotional free delivery
          </label>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Min Order Value (INR)
            </label>
            <input
              type="number"
              min="0"
              style={inputStyle}
              value={config.freeDeliveryCampaign.minOrderValue}
              onChange={(e) =>
                setConfig({
                  ...config,
                  freeDeliveryCampaign: {
                    ...config.freeDeliveryCampaign,
                    minOrderValue: Number(e.target.value || 0),
                  },
                })
              }
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Campaign Label
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.freeDeliveryCampaign.label}
              onChange={(e) =>
                setConfig({
                  ...config,
                  freeDeliveryCampaign: {
                    ...config.freeDeliveryCampaign,
                    label: e.target.value,
                  },
                })
              }
            />
          </div>
        </div>
      </div>

      {/* 4. Handling Terms */}
      <div style={cardStyle}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>
          Unloading, Upper-Floor & Installation Terms
        </h3>
        <div style={{ display: 'grid', gap: '10px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Unloading Terms
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.handlingTerms.unloading}
              onChange={(e) =>
                setConfig({
                  ...config,
                  handlingTerms: { ...config.handlingTerms, unloading: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Upper-Floor Carry Terms
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.handlingTerms.upperFloor}
              onChange={(e) =>
                setConfig({
                  ...config,
                  handlingTerms: { ...config.handlingTerms, upperFloor: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>
              Installation / Assembly Terms
            </label>
            <input
              type="text"
              style={inputStyle}
              value={config.handlingTerms.installation}
              onChange={(e) =>
                setConfig({
                  ...config,
                  handlingTerms: { ...config.handlingTerms, installation: e.target.value },
                })
              }
            />
          </div>
        </div>
      </div>

      {/* 5. Product Size Overrides & Free Delivery Flags */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>
            Product Size Classification & Free Delivery ({products.length} items)
          </h3>
          <input
            type="text"
            placeholder="Search product by name, category, or ID..."
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            style={{ ...inputStyle, maxWidth: '300px' }}
          />
        </div>
        <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1px solid #E5DCCB', borderRadius: '8px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead style={{ background: '#F3ECE0', position: 'sticky', top: 0 }}>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 10px' }}>Product</th>
                <th style={{ textAlign: 'left', padding: '8px 10px' }}>Category</th>
                <th style={{ textAlign: 'left', padding: '8px 10px' }}>Vehicle Size</th>
                <th style={{ textAlign: 'center', padding: '8px 10px' }}>Free Delivery</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const pid = String(p.id);
                const currentSize = inferProductDeliverySize(p, config);
                const isFree = (config.freeDeliveryCampaign.freeProductIds || [])
                  .map(String)
                  .includes(pid);
                return (
                  <tr key={pid} style={{ borderTop: '1px solid #EFE7DA' }}>
                    <td style={{ padding: '7px 10px' }}>{p.title || p.name}</td>
                    <td style={{ padding: '7px 10px', color: '#6B5E50' }}>{p.category || '-'}</td>
                    <td style={{ padding: '7px 10px' }}>
                      <select
                        value={currentSize}
                        onChange={(e) => setProductSizeOverride(pid, e.target.value)}
                        style={{ padding: '4px 6px', borderRadius: '5px', border: '1px solid #C8BC9F' }}
                      >
                        <option value="small">Small</option>
                        <option value="medium">Medium</option>
                        <option value="large">Large</option>
                      </select>
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isFree}
                        onChange={() => toggleFreeProduct(pid)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
