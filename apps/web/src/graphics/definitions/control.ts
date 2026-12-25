// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
import type { GraphicDefinition } from "../types";

export const CONTROL_GRAPHIC = "control";

/** A layer that shows nothing and carries others: move it, and they all move. */
export const controlGraphic: GraphicDefinition = {
	id: CONTROL_GRAPHIC,
	name: "Control layer",
	keywords: ["control", "null", "group", "parent"],
	params: [],
	hidden: true,
	render() {},
};
