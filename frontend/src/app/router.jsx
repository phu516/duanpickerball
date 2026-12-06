import { useEffect, useState } from 'react';

export function currentRoute() {
  if (location.hash) return location.hash.slice(1);
  const params = new URLSearchParams(location.search);
  const type = params.get('paymentType');
  const code = params.get('resourceCode');
  if (['booking', 'order'].includes(type) && /^[A-Za-z0-9]+$/.test(code || '')) {
    return `/${type === 'booking' ? 'bookings' : 'orders'}/${code}`;
  }
  return '/';
}

export function useRoute() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener('hashchange', update);
    window.addEventListener('pageshow', update);
    update();
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('pageshow', update);
    };
  }, []);
  return route;
}

export function navigate(path, { replace = false } = {}) {
  if (replace) {
    const destination = new URL(location.href);
    destination.hash = path;
    window.history.replaceState(window.history.state, '', destination.href);
    // replaceState does not emit hashchange, so notify the router explicitly.
    window.dispatchEvent(new Event('hashchange'));
  } else {
    location.hash = path;
  }
  window.scrollTo(0, 0);
}
