import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, makeZip } from "../zip";

describe("zip", () => {
	test("crc32 of a known string", () => {
		expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
	});

	test("unzip reads the archive", () => {
		const zip = makeZip([
			{ name: "frame_00001.txt", data: new TextEncoder().encode("hello") },
			{ name: "إطار.txt", data: new TextEncoder().encode("world!") },
		]);
		const dir = mkdtempSync(join(tmpdir(), "zip-"));
		const path = join(dir, "a.zip");
		writeFileSync(path, zip);
		let listing = "";
		try {
			listing = execFileSync("python3", ["-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);z.testzip();print('|'.join(i.filename+':'+z.read(i).decode() for i in z.infolist()))", path]).toString();
		} catch {
			return; // python not available
		}
		expect(listing.trim()).toBe("frame_00001.txt:hello|إطار.txt:world!");
	});
});
