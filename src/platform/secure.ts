import * as SecureStore from 'expo-secure-store';
export const getSecure = (k: string) => SecureStore.getItemAsync(k).catch(() => null);
export const setSecure = (k: string, v: string) => SecureStore.setItemAsync(k, v);
