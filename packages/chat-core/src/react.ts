import { useEffect, useRef, useSyncExternalStore } from "react";
import { ChatClient, type ChatClientOptions, type ChatState } from "./client";

export interface UseChat extends ChatState {
  send: (text: string) => Promise<void>;
  stop: () => void;
  reset: () => void;
  /** Present only when a feedback endpoint is configured. */
  rate?: (messageId: string, rating: 1 | -1) => void;
  client: ChatClient;
}

/**
 * React binding for ChatClient. The client is created once per component; options are read
 * at call time through the getters (userToken, extraBody), so pass those as functions.
 */
export function useChat(options: ChatClientOptions): UseChat {
  const ref = useRef<ChatClient | null>(null);
  ref.current ??= new ChatClient(options);
  const client = ref.current;
  const state = useSyncExternalStore(
    (cb) => client.subscribe(cb),
    () => client.getState(),
    () => client.getState(),
  );
  useEffect(() => () => client.stop(), [client]);
  return {
    ...state,
    client,
    send: (text) => client.send(text),
    stop: () => client.stop(),
    reset: () => client.reset(),
    rate: client.canRate ? (id, r) => void client.rate(id, r) : undefined,
  };
}
