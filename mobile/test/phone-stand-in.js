// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
//
// Stands in for the Android app (AosoMediaPlugin) when the phone layout is
// tested in a desktop browser: files sent to it are kept in window.__phone.
(() => {
	const files = new Map();
	const calls = [];
	let last = 0;
	const phone = {
		files,
		calls,
		/** Bytes the "phone" says are free. */
		free: 50e9,
		/** Set to a message to make every write fail with it. */
		fail: null,
		saved: () => [...files.values()].filter((f) => f.done).map((f) => ({ name: f.name, mime: f.mime, bytes: f.length })),
	};
	window.__phone = phone;

	const put = (id, position, data) => {
		const file = files.get(id);
		if (!file) throw new Error("The file isn't open");
		if (phone.fail) throw new Error(phone.fail);
		const end = position + data.length;
		if (end > file.room.length) {
			const next = new Uint8Array(Math.max(end, file.room.length * 2));
			next.set(file.room);
			file.room = next;
		}
		file.room.set(data, position);
		file.length = Math.max(file.length, end);
	};

	const channel = {
		onmessage: null,
		postMessage(message) {
			const view = new DataView(message);
			const piece = view.getInt32(4);
			let error = "";
			try {
				put(view.getInt32(0), view.getFloat64(8), new Uint8Array(message, 16));
			} catch (e) {
				error = e.message;
			}
			setTimeout(() => channel.onmessage?.({ data: `${piece}:${error}` }));
		},
	};
	if (!window.__noBytes) window.aosoFiles = channel;

	const note = (name) => async (options) => void calls.push([name, options]);
	window.Capacitor = {
		isNativePlatform: () => true,
		Plugins: {
			SystemBars: { setStyle: note("setStyle") },
			AosoMedia: {
				begin: async ({ name, mime }) => {
					const id = ++last;
					files.set(id, { name, mime, room: new Uint8Array(1 << 20), length: 0, done: false });
					calls.push(["begin", { name, mime }]);
					return { id, free: phone.free };
				},
				write: async ({ id, position, data }) => put(id, position, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))),
				finish: async ({ id }) => {
					const file = files.get(id);
					file.done = true;
					calls.push(["finish", { name: file.name }]);
					return { where: `Movies/AOSO CUT/${file.name}` };
				},
				drop: async ({ id }) => {
					files.delete(id);
					calls.push(["drop", {}]);
				},
				share: note("share"),
				working: note("working"),
				announce: note("announce"),
				askNotifications: note("askNotifications"),
				info: async () => ({ version: "0.0.0", sdk: 35 }),
				openUrl: note("openUrl"),
				keepAwake: note("keepAwake"),
				look: note("look"),
				hold: note("hold"),
			},
		},
	};
})();
