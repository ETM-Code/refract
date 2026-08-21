import { useRef } from "react";

export function useVersionedFilterId(uid: string, definitionKey: string) {
  const state = useRef({ key: definitionKey, version: 0 });
  if (state.current.key !== definitionKey) {
    state.current = {
      key: definitionKey,
      version: state.current.version + 1,
    };
  }
  return `gk-glass-${uid}-v${state.current.version}`;
}
