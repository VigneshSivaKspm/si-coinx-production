import { Request } from 'express';

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/**
 * The website's address, used for links in emails and for returning from checkout.
 * It comes only from configuration: taking it from the request would let anyone send a customer a password reset
 * link that points at their own site.
 */
export function webBaseUrl(): string {
  const fallback = process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : 'https://www.sicoinx.com';
  return trimSlash(process.env.PUBLIC_WEB_URL || fallback);
}

/** The address this caller reached the API at. Set PUBLIC_API_URL if a proxy hides it. */
export function publicBaseUrl(req: Request): string {
  return trimSlash(process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`);
}
