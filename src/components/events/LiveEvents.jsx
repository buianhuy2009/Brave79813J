import React, { useState, useEffect, useCallback } from 'react';
import EventList from './EventList';
import EventHub from './EventHub';

function parseEventIdFromHash() {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const match = hash.match(/^#(?:events|live-events)\/([^/?#]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export default function LiveEvents({ lang = 'en' }) {
  const [selectedEventId, setSelectedEventId] = useState(parseEventIdFromHash);
  const [selectedEventObj, setSelectedEventObj] = useState(null);

  useEffect(() => {
    const onHashChange = () => {
      const nextId = parseEventIdFromHash();
      setSelectedEventId(nextId);
      if (!nextId) {
        setSelectedEventObj(null);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleSelectEvent = useCallback((event) => {
    if (!event) return;
    const idForRoute = event.id != null ? String(event.id) : String(event.sku || '');
    if (!idForRoute) return;

    setSelectedEventObj(event);
    setSelectedEventId(idForRoute);

    if (typeof window !== 'undefined') {
      const nextHash = `#events/${encodeURIComponent(idForRoute)}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleBack = useCallback(() => {
    setSelectedEventId(null);
    setSelectedEventObj(null);

    if (typeof window !== 'undefined') {
      if (window.location.hash !== '#events') {
        window.history.replaceState(null, '', '#events');
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  if (selectedEventId) {
    return (
      <EventHub
        eventId={selectedEventId}
        initialEvent={selectedEventObj}
        onBack={handleBack}
        lang={lang}
      />
    );
  }

  return <EventList onSelectEvent={handleSelectEvent} lang={lang} />;
}
