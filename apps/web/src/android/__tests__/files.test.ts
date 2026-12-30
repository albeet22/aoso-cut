import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { openPhoneFile, packPiece } from "@/android/files";

type Shell = { Capacitor?: unknown; aosoFiles?: unknown };
const shell = globalThis as unknown as Shell & { window?: unknown };
let stored: Uint8Array;
let calls: string[];

/** Stands in for the Android app: keeps what is written to one file. */
function phone({ bytes, fails = false }: { bytes: boolean; fails?: boolean }) {
	stored = new Uint8Array(0);
	calls = [];
	const put = (position: number, data: Uint8Array) => {
		const next = new Uint8Array(Math.max(stored.length, position + data.length));
		next.set(stored);
		next.set(data, position);
		stored = next;
	};
	shell.window = shell;
	shell.Capacitor = {
		isNativePlatform: () => true,
		Plugins: {
			AosoMedia: {
				begin: async ({ name, mime }: { name: string; mime: string }) => (calls.push(`begin ${name} ${mime}`), { id: 7, free: 1e9 }),
				write: async ({ position, data }: { position: number; data: string }) => {
					calls.push("text");
					put(position, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
				},
				finish: async () => (calls.push("finish"), { where: "Movies/AOSO CUT/a.mp4" }),
				drop: async () => void calls.push("drop"),
				share: async ({ id }: { id: number }) => void calls.push(`share ${id}`),
			},
		},
	};
	const channel = {
		onmessage: null as ((event: { data: string }) => void) | null,
		postMessage(message: ArrayBuffer) {
			const view = new DataView(message);
			calls.push("bytes");
			if (!fails) put(view.getFloat64(8), new Uint8Array(message, 16));
			setTimeout(() => channel.onmessage?.({ data: `${view.getInt32(4)}:${fails ? "No space left on device" : ""}` }));
		},
	};
	shell.aosoFiles = bytes ? channel : undefined;
}

let windowBefore: unknown;
beforeEach(() => {
	windowBefore = shell.window;
});
afterEach(() => {
	shell.window = windowBefore;
	shell.Capacitor = undefined;
	shell.aosoFiles = undefined;
});

const parts = (size: number, fill: number) => new Uint8Array(size).fill(fill);

describe("writing a video on the phone while it is made", () => {
	for (const bytes of [true, false]) {
		test(`pieces land in their place (${bytes ? "as bytes" : "as text"})`, async () => {
			phone({ bytes });
			const file = await openPhoneFile({ name: "a.mp4", mime: "video/mp4" });
			const writer = file?.writable.getWriter();
			await writer?.write({ data: parts(5_000_000, 1), position: 0 });
			await writer?.write({ data: parts(100, 2), position: 5_000_000 });
			// The length at the start is known only at the end.
			await writer?.write({ data: parts(8, 3), position: 16 });
			expect(file?.saved()).toBeNull();
			await writer?.close();
			expect([stored.length, stored[0], stored[16], stored[24], stored[5_000_050]]).toEqual([5_000_100, 1, 3, 1, 2]);
			expect(calls.filter((call) => call === (bytes ? "bytes" : "text"))).toHaveLength(5);
			file?.saved()?.share();
			expect([calls[0], ...calls.slice(-2)]).toEqual(["begin a.mp4 video/mp4", "finish", "share 7"]);
			expect(file?.saved()?.where).toBe("Movies/AOSO CUT/a.mp4");
		});
	}

	test("a full phone is an error, and what was written is taken away", async () => {
		phone({ bytes: true, fails: true });
		const file = await openPhoneFile({ name: "a.mp4", mime: "video/mp4" });
		const writer = file?.writable.getWriter();
		writer?.closed.catch(() => {});
		expect(writer?.write({ data: parts(10, 1), position: 0 })).rejects.toThrow("The phone is full");
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(calls.at(-1)).toBe("drop");
		phone({ bytes: true });
		const other = await openPhoneFile({ name: "b.mp4", mime: "video/mp4" });
		await other?.writable.abort();
		expect(calls).toEqual(["begin b.mp4 video/mp4", "drop"]);
	});

	test("the header is read by the app the way it is written", () => {
		const view = new DataView(packPiece({ id: 3, piece: 9, position: 5_000_000_000, data: new Uint8Array([42]) }));
		expect([view.getInt32(0), view.getInt32(4), view.getFloat64(8), view.getUint8(16)]).toEqual([3, 9, 5_000_000_000, 42]);
	});

	test("not on a phone", async () => {
		expect(await openPhoneFile({ name: "a.mp4", mime: "video/mp4" })).toBeNull();
	});
});
