
import React, { useState, useRef, useEffect, useCallback } from 'react';
import './Product360Viewer.css';

const mod = (n, m) => ((n % m) + m) % m;

/**
 * images: array of ALREADY-RESOLVED image URLs, ordered by angle
 *         (front -> right side -> back -> left side -> back to front).
 */
export default function Product360Viewer({ images = [], productName = 'Product' }) {
  const count = images.length;
  const [frame, setFrame] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [playing, setPlaying] = useState(false);

  const stageRef = useRef(null);
  const posRef = useRef(0); // fractional frame position
  const dragRef = useRef({ startX: 0, startPos: 0, lastX: 0, lastT: 0, velocity: 0 });
  const rafRef = useRef(null);

  const goTo = useCallback(
    (pos) => {
      posRef.current = pos;
      setFrame(mod(Math.round(pos), count));
    },
    [count]
  );

  const stopMotion = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  };

  // Preload every angle so rotation is instant (no flicker while dragging)
  useEffect(() => {
    let cancelled = false;
    setLoadedCount(0);
    images.forEach((src) => {
      const img = new Image();
      const done = () => !cancelled && setLoadedCount((c) => c + 1);
      img.onload = done;
      img.onerror = done;
      img.src = src;
    });
    return () => {
      cancelled = true;
    };
  }, [images]);

  // Auto-rotate
  useEffect(() => {
    if (!playing || count < 2) return undefined;
    const id = setInterval(() => goTo(posRef.current + 1), 120);
    return () => clearInterval(id);
  }, [playing, count, goTo]);

  useEffect(() => stopMotion, []);

  const ready = loadedCount >= count;

  const onPointerDown = (e) => {
    if (!ready) return;
    stopMotion();
    setPlaying(false);
    setDragging(true);
    const d = dragRef.current;
    d.startX = e.clientX;
    d.startPos = posRef.current;
    d.lastX = e.clientX;
    d.lastT = performance.now();
    d.velocity = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const d = dragRef.current;
    const width = stageRef.current?.clientWidth || 400;
    // dragging ~1.5x the stage width = one full turn
    const pxPerFrame = (width * 1.5) / count;
    goTo(d.startPos - (e.clientX - d.startX) / pxPerFrame);

    const now = performance.now();
    const dt = Math.max(now - d.lastT, 1);
    d.velocity = (-(e.clientX - d.lastX) / pxPerFrame) / dt; // frames per ms
    d.lastX = e.clientX;
    d.lastT = now;
  };

  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    // Momentum glide
    let v = dragRef.current.velocity * 16; // frames per tick
    if (Math.abs(v) < 0.05) return;
    const tick = () => {
      v *= 0.94;
      if (Math.abs(v) < 0.02) {
        rafRef.current = null;
        return;
      }
      goTo(posRef.current + v);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(Math.round(posRef.current) + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(Math.round(posRef.current) - 1);
    }
  };

  if (count === 0) return <div className="r360-fallback">No 360° views available</div>;

  const degrees = Math.round((frame / count) * 360);

  return (
    <div className="r360">
      <div
        ref={stageRef}
        className={`r360-stage ${dragging ? 'is-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        tabIndex={0}
        role="img"
        aria-label={`${productName} 360 degree view, ${degrees} degrees`}
      >
        <img
          className="r360-img"
          src={images[frame]}
          alt=""
          draggable={false}
        />

        <div className="r360-ground" aria-hidden="true" />

        {!ready && (
          <div className="r360-loading">
            <span>Loading 360° view… {Math.round((loadedCount / count) * 100)}%</span>
            <div className="r360-bar">
              <i style={{ width: `${(loadedCount / count) * 100}%` }} />
            </div>
          </div>
        )}

        {ready && <div className="r360-badge">↔ Drag to rotate</div>}
        {ready && <div className="r360-angle">{degrees}°</div>}
      </div>

      <div className="r360-controls">
        <button
          type="button"
          className="r360-btn"
          onClick={() => goTo(Math.round(posRef.current) - 1)}
          aria-label="Rotate left"
        >
          ◀
        </button>

        <input
          className="r360-slider"
          type="range"
          min={0}
          max={count - 1}
          step={1}
          value={frame}
          disabled={!ready}
          onChange={(e) => {
            setPlaying(false);
            stopMotion();
            goTo(Number(e.target.value));
          }}
          aria-label="Rotate product"
          style={{ '--pct': `${count > 1 ? (frame / (count - 1)) * 100 : 0}%` }}
        />

        <button
          type="button"
          className="r360-btn"
          onClick={() => goTo(Math.round(posRef.current) + 1)}
          aria-label="Rotate right"
        >
          ▶
        </button>

        <button
          type="button"
          className={`r360-btn r360-play ${playing ? 'active' : ''}`}
          onClick={() => {
            stopMotion();
            setPlaying((p) => !p);
          }}
          disabled={!ready}
        >
          {playing ? '⏸ Pause' : '▶ Auto'}
        </button>
      </div>
    </div>
  );
}
