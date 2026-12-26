export const getSecure = async (k: string) => localStorage.getItem(k);
export const setSecure = async (k: string, v: string) => localStorage.setItem(k, v);
