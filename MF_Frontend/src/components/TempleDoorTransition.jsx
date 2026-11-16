
import React, { useEffect, useState } from 'react';
import './TempleDoorTransition.css';

const DOOR_ASSETS = {
  left: '/assets/temple-door-left-wide.webp',
  right: '/assets/temple-door-right-wide.webp',
};

function DoorLeaf({ side }) {
  return (
    <img
      className="door-artwork"
      src={DOOR_ASSETS[side]}
      alt=""
      draggable="false"
      loading="eager"
      decoding="async"
    />
  );
}

export default function TempleDoorTransition({ triggerKey }) {
  const [phase, setPhase] = useState('closed');

  useEffect(() => {
    setPhase('closed');

    let cancelled = false;
    let started = false;
    const timers = [];

    // Preload and decode an image before displaying the transition.
    const preloadImage = (src) =>
      new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = async () => {
          try {
            if (image.decode) {
              await image.decode();
            }
            resolve();
          } catch {
            // Image loaded successfully; continue if decode is unsupported.
            resolve();
          }
        };

        image.onerror = () => {
          reject(new Error(`Failed to load door image: ${src}`));
        };

        image.src = src;

        // Handle images already available in browser cache.
        if (image.complete && image.naturalWidth > 0) {
          image.onload();
        }
      });

    const startTransition = async () => {
      if (started || cancelled) return;

      started = true;

      try {
        // Wait for both ornamental door images.
        await Promise.all([
          preloadImage(DOOR_ASSETS.left),
          preloadImage(DOOR_ASSETS.right),
        ]);

        // Wait for website fonts.
        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch (error) {
        console.error('Temple door asset loading:', error);
        // Do not leave the website permanently covered if an asset fails.
      }

      if (cancelled) return;

      // Let visitors appreciate the closed temple doors.
      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('opening');
        }, 3000)
      );

      // Allow the complete 2.2-second door animation to finish.
      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('fading');
        }, 5300)
      );

      // Remove the overlay after the fade.
      timers.push(
        setTimeout(() => {
          if (!cancelled) setPhase('hidden');
        }, 5770)
      );
    };

    const handlePageLoad = () => {
      startTransition();
    };

    if (document.readyState === 'complete') {
      startTransition();
    } else {
      window.addEventListener('load', handlePageLoad, {
        once: true,
      });
    }

    return () => {
      cancelled = true;

      window.removeEventListener('load', handlePageLoad);

      timers.forEach(clearTimeout);
    };
  }, [triggerKey]);

  if (phase === 'hidden') return null;

  return (
    <div
      className={`temple-transition-overlay mode-hinge ${
        phase === 'opening' || phase === 'fading'
          ? 'opening'
          : ''
      } ${phase === 'fading' ? 'fade-out' : ''}`}
      aria-hidden="true"
    >
      <div className="doors-container">

        {/* Left temple door */}
        <div className="door-panel left">
          <DoorLeaf side="left" />
          <span className="door-handle" />
        </div>

        {/* Right temple door */}
        <div className="door-panel right">
          <DoorLeaf side="right" />
          <span className="door-handle" />
        </div>

      </div>
    </div>
  );
}
