// Minimal stand-ins for native modules so pure app logic can run under Vitest (Node).
const store = new Map<string, string>();
export default {
  getItem: async (key: string) => store.get(key) ?? null,
  setItem: async (key: string, value: string) => { store.set(key, value); },
  removeItem: async (key: string) => { store.delete(key); },
  multiRemove: async (keys: string[]) => { keys.forEach((k) => store.delete(k)); },
};
export const Platform = { OS: "ios", select: (o: Record<string, unknown>) => o.ios ?? o.default };
export const maybeCompleteAuthSession = () => {};
export const openAuthSessionAsync = async () => ({ type: "cancel" });
export const openBrowserAsync = async () => ({ type: "cancel" });
export const createURL = (path: string) => `mosaicbeats://${path.replace(/^\//, "")}`;
export const expoConfig = { extra: {} };
