import { useEffect } from 'react';

import { demoTypingEvents } from '@/features/social/radio';
import { isDemoMode } from '@/lib/demo';

/** Mode démo : « TurboLéa écrit… » avant sa réponse automatique. */
export function useDemoTyping(conversationId: string, show: (id: string, name: string) => void, stop: (id: string) => void) {
  useEffect(() => {
    if (!isDemoMode) return;
    const onTyping = (e: Event) => {
      const { conversationId: c, id, username } = (e as CustomEvent).detail;
      if (c === conversationId) show(id, username);
    };
    const onStop = (e: Event) => {
      const { conversationId: c, id } = (e as CustomEvent).detail;
      if (c === conversationId) stop(id);
    };
    demoTypingEvents.addEventListener('typing', onTyping);
    demoTypingEvents.addEventListener('stop', onStop);
    return () => {
      demoTypingEvents.removeEventListener('typing', onTyping);
      demoTypingEvents.removeEventListener('stop', onStop);
    };
  }, [conversationId, show, stop]);
}
