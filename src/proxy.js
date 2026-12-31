// Platform-agnostic core. Only uses web-standard Request/Response/fetch, so the
// same code runs on Cloudflare Workers, Vercel Edge, Netlify Edge, Deno and Node.

export const DEFAULT_TARGET_HOST = 'api.v4f.info';
export const PROXY_KEY_HEADER = 'x-proxy-key';
// The upstream hop (Cloudflare in front of api.v4f.info) overwrites
// CF-Connecting-IP with an edge address, so the visitor IP is passed in our own
// header, signed with a shared secret the API checks (PROXY_CLIENT_IP_SECRET).
export const CLIENT_IP_HEADER = 'x-v4f-client-ip';
export const CLIENT_IP_AUTH_HEADER = 'x-v4f-client-ip-auth';

// Headers the hosting platforms set to the connecting visitor, most reliable first.
const PLATFORM_IP_HEADERS = ['cf-connecting-ip', 'true-client-ip', 'x-nf-client-connection-ip', 'x-real-ip'];

// Plausible textual IPv4/IPv6 only; the API validates it again.
const IP_PATTERN = /^[0-9a-fA-F:.]{2,45}$/;

function cleanIp(value) {
	const ip = (value ?? '').trim();
	return IP_PATTERN.test(ip) ? ip : '';
}

/** Visitor IP as seen by the platform running this proxy, or ''. */
export function resolveClientIp(headers, remoteIp) {
	for (const name of PLATFORM_IP_HEADERS) {
		const ip = cleanIp(headers.get(name));
		if (ip) return ip;
	}
	const forwarded = cleanIp((headers.get('x-forwarded-for') ?? '').split(',')[0]);
	return forwarded || cleanIp(remoteIp);
}

/**
 * @param {{ targetHost?: string, proxyKey?: string }} [options]
 *   targetHost: upstream hostname (https is always used).
 *   proxyKey: when set, requests must carry it in the `x-proxy-key` header.
 *   clientIpSecret: when set, the visitor IP is forwarded to the upstream in
 *     `x-v4f-client-ip` together with this secret. Unset = nothing is added.
 *
 * The returned handler takes an optional second argument, the socket address of
 * the visitor, for platforms that do not expose it in a header.
 */
export function createProxy({ targetHost, proxyKey, clientIpSecret } = {}) {
	const host = targetHost || DEFAULT_TARGET_HOST;

	return async function proxy(request, remoteIp) {
		if (proxyKey && request.headers.get(PROXY_KEY_HEADER) !== proxyKey) {
			return new Response('Forbidden', { status: 403 });
		}

		const url = new URL(request.url);
		url.protocol = 'https:';
		url.hostname = host;
		url.port = '';

		const headers = new Headers(request.headers);
		headers.delete(PROXY_KEY_HEADER);

		// Another of our proxies may already have resolved the visitor and signed it
		// (gateway -> worker). Only that case keeps the incoming value; anything else
		// a client sent under these names is dropped.
		const preSigned = clientIpSecret && headers.get(CLIENT_IP_AUTH_HEADER) === clientIpSecret && cleanIp(headers.get(CLIENT_IP_HEADER));
		if (!preSigned) {
			headers.delete(CLIENT_IP_HEADER);
			headers.delete(CLIENT_IP_AUTH_HEADER);
			const clientIp = clientIpSecret ? resolveClientIp(headers, remoteIp) : '';
			if (clientIp) {
				headers.set(CLIENT_IP_HEADER, clientIp);
				headers.set(CLIENT_IP_AUTH_HEADER, clientIpSecret);
			}
		}

		return fetch(
			new Request(url.toString(), {
				method: request.method,
				headers,
				body: request.body,
				duplex: 'half',
			}),
		);
	};
}
