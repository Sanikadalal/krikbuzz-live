'use client';
import { useEffect } from 'react';

/** Registers the service worker that keeps the scorecard readable offline. */
export default function Offline() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
