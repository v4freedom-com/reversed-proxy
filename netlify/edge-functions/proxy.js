import { createProxy } from '../../src/proxy.js';

// Netlify Edge Function (Deno runtime), mounted on every path.
export default (request, context) =>
	createProxy({
		targetHost: Netlify.env.get('TARGET_HOST'),
		proxyKey: Netlify.env.get('PROXY_KEY'),
		clientIpSecret: Netlify.env.get('CLIENT_IP_SECRET'),
	})(request, context?.ip);

export const config = { path: '/*' };
