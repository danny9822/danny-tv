import { getJson, postForm } from './http';

export type DebridLink = { link: string; filename: string; size: number; date: number; host: string };
export type DebridUser = { username: string; isPremium: boolean; premiumUntil: number };

const MSG: Record<string, string> = {
  AUTH_BAD_APIKEY: 'AllDebrid prijava više ne vrijedi. Poveži račun ponovno.',
  AUTH_BLOCKED: 'AllDebrid je blokirao prijavu s ove mreže. Provjeri mail od AllDebrida.',
  AUTH_USER_BANNED: 'AllDebrid račun je blokiran.',
  LINK_HOST_NOT_SUPPORTED: 'AllDebrid ne podržava tu stranicu.',
  LINK_DOWN: 'Link više ne postoji.',
  LINK_IS_MISSING: 'Upiši link.',
  LINK_PASS_PROTECTED: 'Link je zaštićen lozinkom.',
  MUST_BE_PREMIUM: 'Za ovo treba aktivan premium na AllDebridu.',
  FREE_TRIAL_LIMIT_REACHED: 'Potrošen je limit probnog računa.',
};

export class AllDebrid {
  constructor(private key?: string, private base = 'https://api.alldebrid.com', private wait = 5000) {}

  private data(r: any) {
    if (r?.status === 'success') return r.data;
    throw new Error(MSG[r?.error?.code] ?? r?.error?.message ?? 'AllDebrid ne odgovara kako treba.');
  }
  private get auth() {
    return { Authorization: `Bearer ${this.key}` };
  }

  startPin = async (): Promise<{ pin: string; check: string; expires_in: number; user_url: string; base_url: string }> =>
    this.data(await getJson(`${this.base}/v4.1/pin/get`));

  /** vraća ključ kad korisnik potvrdi PIN, inače null */
  checkPin = async (pin: string, check: string): Promise<string | null> => {
    const d = this.data(await postForm(`${this.base}/v4/pin/check`, { pin, check }));
    return d.activated ? d.apikey : null;
  };

  user = async (): Promise<DebridUser> => this.data(await getJson(`${this.base}/v4/user`, this.auth)).user;

  private links = async (path: string): Promise<DebridLink[]> => {
    const l = this.data(await getJson(`${this.base}${path}`, this.auth)).links;
    return (Array.isArray(l) ? l : Object.values(l ?? {})) as DebridLink[];
  };
  saved = () => this.links('/v4/user/links');
  history = () => this.links('/v4/user/history');
  save = async (link: string) => this.data(await postForm(`${this.base}/v4/user/links/save`, { 'links[]': link }, this.auth));

  unlock = async (link: string): Promise<{ url: string; filename: string }> => {
    const d = this.data(await postForm(`${this.base}/v4/link/unlock`, { link }, this.auth));
    let url: string = d.link;
    let delayed = d.delayed;
    if (!url && d.streams?.length) {
      // npr. video stranice: uzmi najbolju kvalitetu koja ima i sliku i zvuk
      const best = [...d.streams].sort((a: any, b: any) => (Number(b.quality) || 0) - (Number(a.quality) || 0))[0];
      const s = this.data(await postForm(`${this.base}/v4/link/streaming`, { id: d.id, stream: best.id }, this.auth));
      url = s.link;
      delayed = s.delayed;
    }
    for (let i = 0; !url && delayed && i < 24; i++) {
      await new Promise((r) => setTimeout(r, this.wait));
      const s = this.data(await postForm(`${this.base}/v4/link/delayed`, { id: String(delayed) }, this.auth));
      if (s.status === 3) throw new Error('AllDebrid nije uspio pripremiti link.');
      if (s.status === 2) url = s.link;
    }
    if (!url) throw new Error('AllDebrid nije vratio link za reprodukciju.');
    return { url, filename: d.filename ?? 'Video' };
  };
}

export const isVideo = (name: string) => /\.(mkv|mp4|avi|mov|m4v|ts|m2ts|wmv|webm|mpg)$/i.test(name) || !/\.\w{2,4}$/.test(name);
