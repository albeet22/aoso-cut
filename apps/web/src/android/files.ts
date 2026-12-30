// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Files written on the phone piece by piece, straight into the gallery (or
 * Music, Downloads). A long video never has to fit in memory, and there is
 * nothing left to copy when it is finished.
 */
import { getAndroid } from "./bridge";

export interface PhoneFile {
	name: string;
	/** Bytes the phone still has room for; below 0 when it doesn't say. */
	free: number;
	/** Takes pieces with their place in the file, in any order. */
	writable: WritableStream<FilePiece>;
	/** Where it was saved and how to send it on, once the stream is closed. */
	saved: () => { where: string; share: () => void } | null;
}

export type FilePiece = { type?: string; data: Uint8Array; position?: number };

/** Bytes passed at once. */
const PIECE = 2 * 1024 * 1024;
/** A piece's own header: the file, the piece's number, and its place. */
const HEADER = 16;

/** The app's channel for bytes (AosoMediaPlugin); older phones lack it. */
interface ByteChannel {
	postMessage(message: ArrayBuffer): void;
	onmessage: ((event: { data: string }) => void) | null;
}

export const PHONE_IS_FULL = "The phone is full. Free up some space, then export again.";

function isFull(error: unknown): boolean {
	return /ENOSPC|no space/i.test(error instanceof Error ? error.message : String(error));
}

const waiting = new Map<number, (error: string) => void>();
let lastPiece = 0;

function byteChannel(): ByteChannel | null {
	const channel = (window as unknown as { aosoFiles?: ByteChannel }).aosoFiles;
	if (!channel) return null;
	channel.onmessage ??= ({ data }) => {
		const at = data.indexOf(":");
		const piece = Number(data.slice(0, at));
		waiting.get(piece)?.(data.slice(at + 1));
		waiting.delete(piece);
	};
	return channel;
}

/** The message for one piece. */
export function packPiece({ id, piece, position, data }: { id: number; piece: number; position: number; data: Uint8Array }): ArrayBuffer {
	const message = new ArrayBuffer(HEADER + data.byteLength);
	const view = new DataView(message);
	view.setInt32(0, id);
	view.setInt32(4, piece);
	view.setFloat64(8, position);
	new Uint8Array(message, HEADER).set(data);
	return message;
}

function toBase64(bytes: Uint8Array): string {
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

async function writePiece(id: number, position: number, data: Uint8Array): Promise<void> {
	const channel = byteChannel();
	if (!channel) {
		await getAndroid()?.write({ id, position, data: toBase64(data) });
		return;
	}
	const piece = ++lastPiece;
	const error = await new Promise<string>((resolve) => {
		waiting.set(piece, resolve);
		channel.postMessage(packPiece({ id, piece, position, data }));
	});
	if (error) throw new Error(error);
}

/** Opens a file on the phone. Null outside the Android app. */
export async function openPhoneFile({ name, mime }: { name: string; mime: string }): Promise<PhoneFile | null> {
	const media = getAndroid();
	if (!media) return null;
	const { id, free } = await media.begin({ name, mime });
	let saved: ReturnType<PhoneFile["saved"]> = null;
	let end = 0;
	const writable = new WritableStream<FilePiece>({
		async write({ data, position }) {
			let at = position ?? end;
			try {
				for (let from = 0; from < data.byteLength; from += PIECE) {
					const part = data.subarray(from, from + PIECE);
					await writePiece(id, at, part);
					at += part.byteLength;
				}
			} catch (error) {
				// A stream that failed isn't told to clean up.
				await media.drop({ id }).catch(() => {});
				throw isFull(error) ? new Error(PHONE_IS_FULL) : error;
			}
			end = Math.max(end, at);
		},
		async close() {
			const { where } = await media.finish({ id });
			saved = { where, share: () => void media.share({ id }).catch(() => {}) };
		},
		async abort() {
			await media.drop({ id });
		},
	});
	return { name, free, writable, saved: () => saved };
}
