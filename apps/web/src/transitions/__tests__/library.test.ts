import { expect, test } from "bun:test";
import { TRANSITIONS } from "../definitions";

/** A canvas context that only records whether something was drawn. */
function fakeCtx() {
	const state = { drawn: 0 };
	const gradient = { addColorStop() {} };
	const ctx = new Proxy(
		{},
		{
			get(_, key) {
				if (key === "state") return state;
				if (key === "createLinearGradient" || key === "createRadialGradient") return () => gradient;
				return (...args: unknown[]) => {
					if (key === "fill" || key === "fillRect") state.drawn++;
					return args.length;
				};
			},
			set() {
				return true;
			},
		},
	);
	return ctx as unknown as CanvasRenderingContext2D & { state: { drawn: number } };
}

test("every transition gives finite frames and a full last frame", () => {
	expect(TRANSITIONS.length).toBeGreaterThan(140);
	for (const t of TRANSITIONS) {
		for (const p of [0, 0.25, 0.5, 0.75, 1]) {
			for (const side of [t.outgoing(p), t.incoming(p)]) {
				for (const key of ["dx", "dy", "scale", "scaleX", "scaleY", "rotate", "turnX", "turnY", "away", "awayDown", "opacity", "blurX", "blurY"] as const) {
					const v = side[key];
					if (v !== undefined) expect(Number.isFinite(v)).toBe(true);
				}
				if (side.mask) {
					const ctx = fakeCtx();
					side.mask.draw(ctx, 1920, 1080);
					if (p === 1) expect(ctx.state.drawn).toBeGreaterThan(0);
				}
			}
		}
	}
});
