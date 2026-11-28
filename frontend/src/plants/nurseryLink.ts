// Pure nursery-link URL builder. No React, no API key, no maps API.

const SEARCH_WORDS = ['plant', 'nurseries', 'near'];

/**
 * Plain Google Maps search URL. Each search word and the postcode are URL-encoded and
 * joined with "+", so the postcode is the last segment of the search path.
 */
export function buildNurseryLinkUrl(postcode: string): string {
  const query = [...SEARCH_WORDS, postcode].map(encodeURIComponent).join('+');
  return `https://www.google.com/maps/search/${query}`;
}
