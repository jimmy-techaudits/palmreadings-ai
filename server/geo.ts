// Approximate visitor location from Cloudflare's IP lookup: the country, and the state for US visitors.

export interface Place {
  country: string | null;
  region: string | null;
}

export function placeOf(request: Request): Place {
  const cf = (request as Request & { cf?: { country?: unknown; regionCode?: unknown } }).cf;
  const c = typeof cf?.country === 'string' ? cf.country.toUpperCase() : '';
  // XX: unknown, T1: Tor.
  const country = /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
  const r = typeof cf?.regionCode === 'string' ? cf.regionCode.toUpperCase() : '';
  const region = country === 'US' && /^[A-Z]{2}$/.test(r) ? r : null;
  return { country, region };
}
