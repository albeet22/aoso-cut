// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/// <reference lib="webworker" />
/**
 * Text to speech with Supertonic 3 (Supertone Inc., OpenRAIL-M), away from
 * the screen thread. The model is downloaded once and kept in the browser
 * cache; after that it works offline.
 */
import * as ort from "onnxruntime-web/webgpu";
import { type PackManifest, joinChunks, readVoice, sha256, soundsRight, unpackWeights } from "./pack";
import { prepareText, textToIds } from "./text";
import { TTS_CACHE, TTS_PACK_BASE, TTS_UPSTREAM_BASE, type TtsDevice } from "./source";

export type TtsRequest =
	| {
			type: "speak";
			sentences: string[];
			lang: string;
			voice: string;
			speed: number;
			steps: number;
			device: TtsDevice;
	  }
	| { type: "cancel" };

export type TtsMessage =
	| { type: "download"; loaded: number; total: number }
	| { type: "loading"; device: TtsDevice }
	| { type: "fallback"; reason: string }
	| { type: "working"; done: number; total: number }
	| { type: "sentence"; index: number; audio: Float32Array }
	| { type: "done"; sampleRate: number }
	| { type: "error"; message: string };

const post = (message: TtsMessage, transfer: Transferable[] = []) =>
	(self as unknown as Worker).postMessage(message, transfer);

// The runtime's code is bundled in this worker; its .wasm file is downloaded
// once and kept with the model, so speech works offline afterwards.
const RUNTIME_WASM = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/ort-wasm-simd-threaded.asyncify.wasm`;
const RUNTIME_BYTES = 26_861_777;
let runtimeReady = false;
async function prepareRuntime(count: (n: number) => void): Promise<void> {
	if (runtimeReady) return;
	const bytes = await fetchCached(RUNTIME_WASM, count);
	ort.env.wasm.wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
	runtimeReady = true;
}

/** The packed model's host (or the runtime's) couldn't be reached. */
class Unreachable extends Error {}

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

interface Config {
	ae: { sample_rate: number; base_chunk_size: number };
	ttl: { chunk_compress_factor: number; latent_dim: number };
}

interface Engine {
	device: TtsDevice;
	cfg: Config;
	indexer: ArrayLike<number>;
	voices: Map<string, { ttl: Float32Array; dp: Float32Array; ttlDims: number[]; dpDims: number[] }>;
	dp: ort.InferenceSession;
	enc: ort.InferenceSession;
	est: ort.InferenceSession;
	voc: ort.InferenceSession;
}

let engine: Engine | null = null;
let cancelled = false;

/** Fetches a file through the cache, counting the bytes as they arrive. */
async function fetchCached(url: string, onBytes: (n: number) => void): Promise<Uint8Array> {
	let cache: Cache | null = null;
	try {
		cache = await caches.open(TTS_CACHE);
		const hit = await cache.match(url);
		if (hit) {
			const body = new Uint8Array(await hit.arrayBuffer());
			onBytes(body.byteLength);
			return body;
		}
	} catch {
		cache = null;
	}
	for (let attempt = 0; ; attempt++) {
		try {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
			const reader = response.body?.getReader();
			let body: Uint8Array;
			if (!reader) {
				body = new Uint8Array(await response.arrayBuffer());
				onBytes(body.byteLength);
			} else {
				const parts: Uint8Array[] = [];
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					parts.push(value);
					onBytes(value.byteLength);
				}
				body = joinChunks(parts);
			}
			if (cache) {
				try {
					await cache.put(url, new Response(body as unknown as BodyInit, { headers: { "content-length": String(body.byteLength) } }));
				} catch {
					// Not kept (no space): downloaded again next time.
				}
			}
			return body;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (attempt >= 2 || /HTTP 4(0[0-4]|1\d)/.test(message)) throw error;
			await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
		}
	}
}

function sessionOptions(device: TtsDevice): ort.InferenceSession.SessionOptions {
	return { executionProviders: [device], graphOptimizationLevel: "all" };
}

/** The packed model (about 130 MB) from the AOSO CUT models branch. */
async function loadPacked(device: TtsDevice): Promise<Engine> {
	const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
	let manifest: PackManifest;
	try {
		manifest = JSON.parse(text(await fetchCached(`${TTS_PACK_BASE}/manifest.json`, () => {}))) as PackManifest;
	} catch (error) {
		throw new Unreachable(error instanceof Error ? error.message : String(error));
	}
	const parts = Object.values(manifest.models);
	const total =
		parts.reduce((sum, m) => sum + m.graphBytes + m.chunks.reduce((s, c) => s + c.bytes, 0), 0) +
		manifest.voices.bytes +
		290_000 +
		(runtimeReady ? 0 : RUNTIME_BYTES);
	let loaded = 0;
	const count = (n: number) => {
		loaded += n;
		post({ type: "download", loaded: Math.min(loaded, total), total });
	};
	const cfg = JSON.parse(text(await fetchCached(`${TTS_PACK_BASE}/tts.json`, count))) as Config;
	const indexer = Int32Array.from(JSON.parse(text(await fetchCached(`${TTS_PACK_BASE}/unicode_indexer.json`, count))) as number[]);
	const voiceData = await fetchCached(`${TTS_PACK_BASE}/${manifest.voices.file}`, count);
	if ((await sha256(voiceData)) !== manifest.voices.sha256) throw new Error("The voice file is damaged. Try again.");
	const voices = new Map<string, Engine["voices"] extends Map<string, infer V> ? V : never>();
	for (const entry of manifest.voices.voices) {
		voices.set(entry.id, { ...readVoice(entry, voiceData), ttlDims: entry.style_ttl.dims, dpDims: entry.style_dp.dims });
	}
	// Download everything first, then start each model one by one, so only
	// one model's rebuilt weights are in memory at a time.
	const downloaded = new Map<string, { graph: Uint8Array; chunks: Uint8Array[] }>();
	for (const [name, model] of Object.entries(manifest.models)) {
		const graph = await fetchCached(`${TTS_PACK_BASE}/${model.graph}`, count);
		const chunks: Uint8Array[] = [];
		for (const chunk of model.chunks) {
			const body = await fetchCached(`${TTS_PACK_BASE}/${chunk.file}`, count);
			if ((await sha256(body)) !== chunk.sha256) {
				try {
					await (await caches.open(TTS_CACHE)).delete(`${TTS_PACK_BASE}/${chunk.file}`);
				} catch {
					// Nothing kept.
				}
				throw new Error("A downloaded part of the voice model is damaged. Try again.");
			}
			chunks.push(body);
		}
		downloaded.set(name, { graph, chunks });
	}
	await prepareRuntime(count);
	post({ type: "loading", device });
	const sessions: Record<string, ort.InferenceSession> = {};
	for (const [name, model] of Object.entries(manifest.models)) {
		const files = downloaded.get(name);
		if (!files) throw new Error(`Missing ${name}`);
		downloaded.delete(name);
		const weights = unpackWeights(model, joinChunks(files.chunks));
		sessions[name] = await ort.InferenceSession.create(files.graph, {
			...sessionOptions(device),
			externalData: [{ path: model.bin, data: weights }],
		});
	}
	return {
		device,
		cfg,
		indexer,
		voices,
		dp: sessions.duration_predictor,
		enc: sessions.text_encoder,
		est: sessions.vector_estimator,
		voc: sessions.vocoder,
	};
}

/** The original files from Supertone (about 400 MB), if the packed ones can't be reached. */
async function loadUpstream(device: TtsDevice): Promise<Engine> {
	const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
	const total = 398_100_000 + 10 * 292_000;
	let loaded = 0;
	const count = (n: number) => {
		loaded += n;
		post({ type: "download", loaded: Math.min(loaded, total), total });
	};
	const cfg = JSON.parse(text(await fetchCached(`${TTS_UPSTREAM_BASE}/onnx/tts.json`, count))) as Config;
	const indexer = Int32Array.from(JSON.parse(text(await fetchCached(`${TTS_UPSTREAM_BASE}/onnx/unicode_indexer.json`, count))) as number[]);
	const voices: Engine["voices"] = new Map();
	for (const id of ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"]) {
		const style = JSON.parse(text(await fetchCached(`${TTS_UPSTREAM_BASE}/voice_styles/${id}.json`, count))) as {
			style_ttl: { dims: number[]; data: unknown[] };
			style_dp: { dims: number[]; data: unknown[] };
		};
		voices.set(id, {
			ttl: Float32Array.from((style.style_ttl.data as number[]).flat(Number.POSITIVE_INFINITY) as number[]),
			dp: Float32Array.from((style.style_dp.data as number[]).flat(Number.POSITIVE_INFINITY) as number[]),
			ttlDims: style.style_ttl.dims,
			dpDims: style.style_dp.dims,
		});
	}
	const names = ["duration_predictor", "text_encoder", "vector_estimator", "vocoder"] as const;
	const graphs: Uint8Array[] = [];
	for (const name of names) graphs.push(await fetchCached(`${TTS_UPSTREAM_BASE}/onnx/${name}.onnx`, count));
	await prepareRuntime(count);
	post({ type: "loading", device });
	const sessions: ort.InferenceSession[] = [];
	for (let i = 0; i < names.length; i++) {
		sessions.push(await ort.InferenceSession.create(graphs[i], sessionOptions(device)));
		graphs[i] = new Uint8Array(0);
	}
	return { device, cfg, indexer, voices, dp: sessions[0], enc: sessions[1], est: sessions[2], voc: sessions[3] };
}

async function load(device: TtsDevice): Promise<Engine> {
	if (engine?.device === device) return engine;
	if (engine) {
		await Promise.all([engine.dp, engine.enc, engine.est, engine.voc].map((s) => s.release().catch(() => {})));
		engine = null;
	}
	try {
		engine = await loadPacked(device);
	} catch (error) {
		// Only when the packed model's own host can't be reached (blocked in
		// some places) do we try the bigger original files.
		if (!(error instanceof Unreachable)) throw error;
		post({ type: "fallback", reason: error.message });
		engine = await loadUpstream(device);
	}
	return engine;
}

/** Normal noise for the first step (Box-Muller). */
function noise(length: number): Float32Array {
	const out = new Float32Array(length);
	for (let i = 0; i < length; i += 2) {
		const u1 = Math.max(1e-4, Math.random());
		const u2 = Math.random();
		const r = Math.sqrt(-2 * Math.log(u1));
		out[i] = r * Math.cos(2 * Math.PI * u2);
		if (i + 1 < length) out[i + 1] = r * Math.sin(2 * Math.PI * u2);
	}
	return out;
}

async function speakOne(e: Engine, sentence: string, lang: string, voiceId: string, speed: number, steps: number, onStep: () => void): Promise<Float32Array> {
	const voice = e.voices.get(voiceId) ?? e.voices.values().next().value;
	if (!voice) throw new Error("No voice");
	const ids = textToIds(prepareText(sentence, lang as Parameters<typeof prepareText>[1]), e.indexer);
	if (ids.length < 11) return new Float32Array(0); // nothing to say
	const n = ids.length;
	const textIds = new ort.Tensor("int64", ids, [1, n]);
	const textMask = new ort.Tensor("float32", new Float32Array(n).fill(1), [1, 1, n]);
	const styleTtl = new ort.Tensor("float32", voice.ttl, voice.ttlDims);
	const styleDp = new ort.Tensor("float32", voice.dp, voice.dpDims);

	const { duration } = await e.dp.run({ text_ids: textIds, style_dp: styleDp, text_mask: textMask });
	const seconds = (duration.data as Float32Array)[0] / speed;
	const { text_emb } = await e.enc.run({ text_ids: textIds, style_ttl: styleTtl, text_mask: textMask });

	const rate = e.cfg.ae.sample_rate;
	const chunk = e.cfg.ae.base_chunk_size * e.cfg.ttl.chunk_compress_factor;
	const samples = Math.floor(seconds * rate);
	const length = Math.max(1, Math.ceil(samples / chunk));
	const dim = e.cfg.ttl.latent_dim * e.cfg.ttl.chunk_compress_factor;
	let latent: ort.Tensor = new ort.Tensor("float32", noise(dim * length), [1, dim, length]);
	const latentMask = new ort.Tensor("float32", new Float32Array(length).fill(1), [1, 1, length]);
	const totalStep = new ort.Tensor("float32", new Float32Array([steps]), [1]);
	for (let step = 0; step < steps; step++) {
		if (cancelled) throw new Error("cancelled");
		const out = await e.est.run({
			noisy_latent: latent,
			text_emb,
			style_ttl: styleTtl,
			latent_mask: latentMask,
			text_mask: textMask,
			current_step: new ort.Tensor("float32", new Float32Array([step]), [1]),
			total_step: totalStep,
		});
		latent = out.denoised_latent as ort.Tensor;
		onStep();
	}
	const { wav_tts } = await e.voc.run({ latent });
	const wav = wav_tts.data as Float32Array;
	return wav.slice(0, Math.min(wav.length, samples));
}

self.onmessage = async (event: MessageEvent<TtsRequest>) => {
	const request = event.data;
	if (request.type === "cancel") {
		cancelled = true;
		return;
	}
	cancelled = false;
	try {
		let e: Engine;
		try {
			e = await load(request.device);
		} catch (error) {
			if (request.device !== "webgpu") throw error;
			post({ type: "fallback", reason: error instanceof Error ? error.message : String(error) });
			e = await load("wasm");
		}
		const total = request.sentences.length * request.steps;
		let done = 0;
		post({ type: "working", done, total });
		for (let i = 0; i < request.sentences.length; i++) {
			const speak = () =>
				speakOne(e, request.sentences[i], request.lang, request.voice, request.speed, request.steps, () => {
					done++;
					post({ type: "working", done, total });
				});
			let audio = await speak();
			if (e.device === "webgpu" && !soundsRight(audio)) {
				post({ type: "fallback", reason: "The graphics card made broken sound: using the processor." });
				e = await load("wasm");
				done = i * request.steps;
				audio = await speak();
			}
			post({ type: "sentence", index: i, audio }, [audio.buffer]);
		}
		post({ type: "done", sampleRate: e.cfg.ae.sample_rate });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		post({ type: "error", message });
	}
};
