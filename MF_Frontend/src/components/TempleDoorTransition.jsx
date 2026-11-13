import React, { useEffect, useState } from 'react';
import './TempleDoorTransition.css';

export default function TempleDoorTransition({ triggerKey }) {
  const [phase, setPhase] = useState('closed');

  useEffect(() => {
    const openTimer = setTimeout(() => setPhase('opening'), 50);
    const fadeTimer = setTimeout(() => setPhase('fading'), 1550);
    const hideTimer = setTimeout(() => setPhase('hidden'), 1950);

    return () => {
      clearTimeout(openTimer);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [triggerKey]);

  if (phase === 'hidden') return null;

  return (
    <div
      className={`temple-transition-overlay ${
        phase === 'opening' || phase === 'fading' ? 'opening' : ''
      } ${phase === 'fading' ? 'fade-out' : ''}`}
      aria-hidden="true"
    >
      {/* Inner Sanctum Golden Glow */}
      <div className="sanctum-glow" />

      {/* 3D Teak Door Panels */}
      <div className="doors-container">
        {/* Left Door - Conch (Shankha) Emblem */}
        <div className="door-panel left">
          <div className="brass-studs-grid">
            {[...Array(10)].map((_, i) => (
              <div key={i} className="brass-stud" />
            ))}
          </div>
          <div className="door-handle emblem-shankha" title="Panchajanya Shankha">
            <span className="sacred-emblem">🐚</span>
          </div>
        </div>

        {/* Right Door - Discus (Chakra) Emblem */}
        <div className="door-panel right">
          <div className="brass-studs-grid">
            {[...Array(10)].map((_, i) => (
              <div key={i} className="brass-stud" />
            ))}
          </div>
          <div className="door-handle emblem-chakra" title="Sudarshana Chakra">
            <span className="sacred-emblem">☸</span>
          </div>
        </div>
      </div>
    </div>
  );
}