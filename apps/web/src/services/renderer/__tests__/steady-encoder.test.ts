import { describe, expect, test } from "bun:test";
import { SteadyEncoder } from "@/services/renderer/steady-encoder";
import { sourceSideFor } from "@/services/renderer/source-size";
import { bitrateFor, encoderChoices } from "@/services/renderer/scene-exporter";
import { framesAhead } from "@/services/video-cache/service";
import type { TimelineElement } from "@/timeline";

class Chunk {
	constructor(values: object) {
		Object.assign(this, values);
	}
	copyTo(to: Uint8Array) {
		to.fill(1);
	}
}
(globalThis as { EncodedVideoChunk?: unknown }).EncodedVideoChunk ??= Chunk;

/** A pretend chip. `breakAt` names the frames at which each encoder opened fails or goes silent. */
function chip(breakAt: Array<{ frame: number; how: "error" | "silent" | "throw" } | null>, describe = (_: number) => 7) {
	let opened = 0;
	const closed: number[] = [];
	const open = (init: VideoEncoderInit) => {
		const number = opened++;
		const plan = breakAt[number] ?? null;
		const listeners: Array<() => void> = [];
		let first = true;
		let broken = false;
		const encoder = {
			state: "configured",
			encodeQueueSize: 0,
			addEventListener: (_: string, listener: () => void) => listeners.push(listener),
			configure: () => {},
			close: () => {
				encoder.state = "closed";
				closed.push(number);
			},
			flush: async () => {
				await new Promise((r) => setTimeout(r, 5));
				if (broken) await new Promise(() => {});
			},
			encode: (frame: { timestamp: number }, options: { keyFrame: boolean }) => {
				const index = Math.round((frame.timestamp / 1e6) * 30);
				if (plan && index >= plan.frame) {
					if (plan.how === "throw") throw new Error("closed codec");
					broken = true;
				}
				encoder.encodeQueueSize++;
				const { timestamp } = frame;
				setTimeout(() => {
					if (encoder.state === "closed") return;
					if (broken) {
						if (plan?.how === "error") init.error(new DOMException("Codec reclaimed", "QuotaExceededError"));
						return;
					}
					encoder.encodeQueueSize--;
					const isKey = options.keyFrame || first;
					init.output(
						new Chunk({ type: isKey ? "key" : "delta", timestamp, duration: 33333, byteLength: 1 }) as unknown as EncodedVideoChunk,
						first ? ({ decoderConfig: { codec: "avc1", description: new Uint8Array([describe(number)]) } } as EncodedVideoChunkMetadata) : undefined,
					);
					first = false;
					for (const listener of listeners) listener();
				}, 0);
			},
		};
		return encoder as unknown as VideoEncoder;
	};
	return { open, closed, count: () => opened };
}

async function run(breakAt: Parameters<typeof chip>[0], { frames = 40, describe }: { frames?: number; describe?: (n: number) => number } = {}) {
	const device = chip(breakAt, describe);
	const delivered: number[] = [];
	const keys: number[] = [];
	const encoder = new SteadyEncoder({
		config: { codec: "avc1.640028", width: 16, height: 16 },
		groupFrames: 10,
		deliver: async ({ packet }) => {
			const index = Math.round(packet.timestamp * 30);
			delivered.push(index);
			if (packet.type === "key") keys.push(index);
		},
		open: device.open,
		stallMs: 60,
		pause: async () => {},
	});
	let drawn = 0;
	let closedFrames = 0;
	for (let i = 0; ; ) {
		while (i < frames) {
			drawn++;
			i = await encoder.add({ timestamp: Math.round((i / 30) * 1e6), close: () => closedFrames++ } as unknown as VideoFrame, i);
		}
		const again = await encoder.finish(frames);
		if (again === null) break;
		i = again;
	}
	return { delivered, keys, drawn, closedFrames, device };
}

const all = (count: number) => Array.from({ length: count }, (_, i) => i);

describe("an encoder that doesn't lose the video", () => {
	test("passes every frame on once, in order", async () => {
		const { delivered, keys, drawn, closedFrames, device } = await run([]);
		expect(delivered).toEqual(all(40));
		expect(keys).toEqual([0, 10, 20, 30]);
		expect([drawn, closedFrames, device.count()]).toEqual([40, 40, 1]);
	});

	for (const how of ["error", "silent", "throw"] as const) {
		test(`goes on after the chip stops (${how})`, async () => {
			const { delivered, drawn, closedFrames, device } = await run([{ frame: 23, how }, { frame: 31, how }]);
			expect(delivered).toEqual(all(40));
			expect(device.count()).toBe(3);
			// Only the groups that were cut are drawn again.
			expect(drawn).toBeLessThan(40 + 2 * 20);
			expect(closedFrames).toBe(drawn);
			expect(device.closed.length).toBe(3);
		});
	}

	test("goes on when it stops at the very end", async () => {
		expect((await run([{ frame: 39, how: "silent" }])).delivered).toEqual(all(40));
	});

	test("gives up when no encoder gets past a place, and says why", async () => {
		const stuck = { frame: 12, how: "error" } as const;
		expect(run([stuck, stuck, stuck, stuck, stuck])).rejects.toThrow("Codec reclaimed");
	});

	test("does not glue together pictures the file can't describe", async () => {
		expect(run([{ frame: 23, how: "error" }], { describe: (n) => n })).rejects.toThrow("changed its video encoder");
	});
});

describe("choosing how to encode", () => {
	const shape = { width: 1080, height: 1920, bitrate: 8e6, framerate: 30 };
	test("the chip comes before the processor, H.264 before anything else", () => {
		const list = encoderChoices("mp4", shape);
		expect(list.map(({ codec }) => codec)).toEqual([...Array(8).fill("avc"), "vp9", "vp9"]);
		expect(list[0].config).toMatchObject({ codec: "avc1.640028", hardwareAcceleration: "prefer-hardware", avc: { format: "avc" } });
		expect(encoderChoices("webm", shape).map(({ config }) => config.codec)).toEqual(["vp09.00.40.08", "vp09.00.40.08"]);
		expect(encoderChoices("hevc", shape)[0].codec).toBe("hevc");
	});

	test("bits follow the size, less than twice for twice the frames", () => {
		const at = (fps: number, format = "mp4") => bitrateFor({ quality: "high", width: 1920, height: 1080, fps, format });
		expect(at(30) / 1e6).toBeCloseTo(8.1, 1);
		expect(at(60) / at(30)).toBe(1.5);
		expect(at(24)).toBeLessThan(at(30));
		expect(at(30, "hevc")).toBeLessThan(at(30));
	});
});

describe("reading no more than is shown", () => {
	const canvas = { width: 1080, height: 1920 };
	const clip = (params: object = {}, more: object = {}) => ({ params, ...more }) as unknown as TimelineElement;
	const side = (element: TimelineElement, source: { width: number; height: number }, more: object = {}) =>
		sourceSideFor({ element, source, canvas, output: canvas, hasCamera: false, ...more });
	const uhd = { width: 2160, height: 3840 };

	test("a 4K video in a Full HD project is read at about Full HD", () => {
		expect(side(clip(), uhd)).toBe(2304);
		expect(side(clip(), uhd, { output: { width: 720, height: 1280 } })).toBe(1536);
	});

	test("closer up it is read larger, never larger than it is", () => {
		expect(side(clip({ "transform.scaleX": 3 }), uhd)).toBe(3840);
		const keys = { "transform.scaleX": { keys: [{ value: 0.2 }, { value: -1.5 }] } };
		expect(side(clip({ "transform.scaleX": 0.2, "transform.scaleY": 0.2 }, { animations: keys }), uhd)).toBe(3456);
		expect(side(clip({}, { crop: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25 } }), uhd)).toBe(3840);
		expect(side(clip(), { width: 640, height: 480 })).toBe(640);
	});

	test("a 200 megapixel photo fits a phone's graphics chip", () => {
		expect(side(clip({ "transform.scaleX": 4 }), { width: 16320, height: 12240 })).toBe(4096);
	});

	test("fewer frames wait ready the larger they are", () => {
		const phone = 56 * 1024 * 1024;
		expect(framesAhead({ width: 960, height: 540, bytes: phone })).toBe(10);
		expect(framesAhead({ width: 1080, height: 1920, bytes: phone })).toBe(4);
		expect(framesAhead({ width: 3840, height: 2160, bytes: phone })).toBe(2);
	});
});
