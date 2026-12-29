export function mockFetch(handler) {
	const calls = [];
	const fn = async (url, init = {}) => {
		const call = {
			url,
			init,
			method: init.method || "GET",
			body: init.body ? JSON.parse(init.body) : undefined,
		};
		calls.push(call);
		const out = await handler(call, calls.length);
		const status = out?.status ?? 200;
		const body = out?.body;
		const text =
			body === undefined || body === null
				? ""
				: typeof body === "string"
					? body
					: JSON.stringify(body);
		return { ok: status >= 200 && status < 300, status, text: async () => text };
	};
	fn.calls = calls;
	return fn;
}

export function createMemoryStorage() {
	const store = new Map();
	return {
		store,
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => {
			store.set(key, String(value));
		},
		removeItem: (key) => {
			store.delete(key);
		},
		clear: () => {
			store.clear();
		},
	};
}
