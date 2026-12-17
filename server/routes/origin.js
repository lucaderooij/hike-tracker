/**
 * Basisadres voor QR-codes en links: PUBLIC_URL als die gezet is (productie: https://hike.l9j.nl), anders het adres
 * van het verzoek (trust proxy: X-Forwarded-Proto). Zo wijzen QR-codes altijd naar het publieke domein, ook als Beheer
 * via localhost of een ander adres geopend is.
 */
export const publicOrigin = (req) => req.app.locals.deps?.config?.publicUrl ?? `${req.protocol}://${req.get('host')}`;
