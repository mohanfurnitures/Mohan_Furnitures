
import React, { useEffect, useState } from 'react';
import './TempleDoorTransition.css';

const DOOR_ASSETS = {
  left: '/assets/temple-door-left.png',
  right: '/assets/temple-door-right.png',
};

function DoorLeaf({ side }) {
  return (
    <div className={`door-panel ${side}`}>
      <img
        className="door-artwork"
        src={DOOR_ASSETS[side]}
        alt=""
        draggable="false"
        loading="eager"
        decoding="async"
      />
      <span className="door-handle" />
    </div>
  );
}

export default function TempleDoorTransition({ triggerKey }) {
  const [phase, setPhase] = useState('closed');

  useEffect(() => {
    setPhase('closed');

    let cancelled = false;
    let started = false;
    const timers = [];

    const preloadImage = (src) =>
      new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = async () => {
          try {
            if (image.decode) await image.decode();
            resolve();
          } catch {
            resolve();
          }
        };

        image.onerror = () => {
          reject(new Error(`Failed to load image: ${src}`));
        };

        image.src = src;

        if (image.complete && image.naturalWidth > 0) {
          image.onload();
        }
      });

    const startTransition = async () => {
      if (started || cancelled) return;
      started = true;

      try {
        await Promise.all([
          preloadImage(DOOR_ASSETS.left),
          preloadImage(DOOR_ASSETS.right),
        ]);

        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch (error) {
        console.error('Temple transition asset loading:', error);
      }

      if (cancelled) return;

      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('opening');
        }, 3000)
      );

      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('fading');
        }, 5000)
      );

      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('hidden');
        }, 5470)
      );
    };

    const handlePageLoad = () => startTransition();

    if (document.readyState === 'complete') {
      startTransition();
    } else {
      window.addEventListener('load', handlePageLoad, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', handlePageLoad);
      timers.forEach(clearTimeout);
    };
  }, [triggerKey]);

  if (phase === 'hidden') return null;

  const isOpening = phase === 'opening' || phase === 'fading';

  return (
    <div
      className={`temple-transition-overlay ${
        isOpening ? 'opening' : ''
      } ${phase === 'fading' ? 'fade-out' : ''}`}
      aria-hidden="true"
    >
      <div className="doorway">
        <DoorLeaf side="left" />
        <DoorLeaf side="right" />
      </div>
    </div>
  );
}