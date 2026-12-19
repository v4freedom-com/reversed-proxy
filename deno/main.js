import { createProxy } from '../src/proxy.js';

// Deno Deploy entrypoint.
const proxy = createProxy({
	targetHost: Deno.env.get('TARGET_HOST'),
	proxyKey: Deno.env.get('PROXY_KEY'),
	clientIpSecret: Deno.env.get('CLIENT_IP_SECRET'),
});

Deno.serve((request, info) => proxy(request, info?.remoteAddr?.hostname));
