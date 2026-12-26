export type Headers = Record<string, string>;

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request(url: string, init: any = {}, timeoutMs = 20000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    // credentials: 'omit' je bitan: inače Android prepiše naš Cookie (MAC) kolačićem servera.
    const res = await fetch(url, { credentials: 'omit', ...init, signal: ctl.signal });
    if (!res.ok) throw new HttpError(res.status, `Server je vratio grešku ${res.status}`);
    return res;
  } catch (e: any) {
    if (e instanceof HttpError) throw e;
    if (e?.name === 'AbortError') throw new Error('Server ne odgovara (isteklo vrijeme)');
    throw new Error('Nema veze sa serverom. Provjeri adresu i internet.');
  } finally {
    clearTimeout(timer);
  }
}

export async function getText(url: string, headers: Headers = {}, timeoutMs = 60000) {
  return (await request(url, { headers }, timeoutMs)).text();
}

export async function getBytes(url: string, headers: Headers = {}, timeoutMs = 60000) {
  return new Uint8Array(await (await request(url, { headers }, timeoutMs)).arrayBuffer());
}

export async function getJson<T = any>(url: string, headers: Headers = {}, timeoutMs = 45000): Promise<T> {
  const text = await (await request(url, { headers }, timeoutMs)).text();
  return parseJson(text);
}

export async function postForm<T = any>(url: string, form: Record<string, string>, headers: Headers = {}): Promise<T> {
  const body = Object.entries(form)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body,
  });
  return parseJson(await res.text());
}

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Server nije vratio očekivani odgovor. Provjeri adresu i podatke.');
  }
}

/** "server.com:8080/" -> "http://server.com:8080" */
export function normalizeBase(raw: string): string {
  let s = raw.trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/\/+$/, '');
}
