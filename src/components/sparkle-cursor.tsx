"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#ff9fd0", "#b69cff", "#8fd8ff", "#9ff0d0", "#ffe28a"];
const MAX_PARTICLES = 20;
const MIN_DISTANCE = 22; // px the pointer must travel before the next sparkle
const MIN_INTERVAL = 55; // ms between sparkles

/**
 * A light sparkle trail behind a mouse pointer.
 *
 * Deliberately restrained: it does nothing on touch devices or for people who
 * prefer reduced motion, caps how many sparkles exist at once, and never
 * intercepts clicks. Particles are plain DOM nodes removed when their CSS
 * animation ends, so there is no React state updating on every mouse move.
 */
export function SparkleCursor() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const finePointer = window.matchMedia("(pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lastX = -1000;
    let lastY = -1000;
    let lastTime = 0;

    function spawn(x: number, y: number) {
      if (!layer) return;
      if (layer.childElementCount >= MAX_PARTICLES) layer.firstElementChild?.remove();

      const particle = document.createElement("span");
      particle.className = "sparkle-particle";
      particle.style.left = `${x}px`;
      particle.style.top = `${y}px`;
      particle.style.setProperty("--size", `${7 + Math.random() * 8}px`);
      particle.style.setProperty("--c", COLORS[Math.floor(Math.random() * COLORS.length)]);
      particle.style.setProperty("--dx", `${(Math.random() - 0.5) * 36}px`);
      particle.style.setProperty("--dy", `${14 + Math.random() * 26}px`);
      particle.addEventListener("animationend", () => particle.remove(), { once: true });
      layer.appendChild(particle);
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !finePointer.matches || reducedMotion.matches) return;

      const now = performance.now();
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      if (now - lastTime < MIN_INTERVAL || dx * dx + dy * dy < MIN_DISTANCE * MIN_DISTANCE) return;

      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = now;
      spawn(event.clientX, event.clientY);
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      layer.replaceChildren();
    };
  }, []);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    />
  );
}
