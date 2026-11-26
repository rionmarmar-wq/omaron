import { useEffect, useRef } from 'react';
import { getWebSocketUrl } from '../lib/api';

export interface LiveEvent {
  event: string;
  data: any;
}

export function useLiveSocket(token: string | null, onEvent: (msg: LiveEvent) => void) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!token) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;

    const connect = () => {
      if (closedByCleanup) return;
      try {
        ws = new WebSocket(getWebSocketUrl(token));
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data) as LiveEvent;
            if (parsed?.event) {
              onEventRef.current(parsed);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        ws.onclose = () => {
          if (!closedByCleanup) {
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      ws?.close();
    };
  }, [token]);
}
