export type BaseNodeParams = object | undefined;
export type AnyBaseNode = BaseNode<BaseNodeParams, unknown>;

/** A layer that decides where another one shows. */
export interface Matte {
	/** That layer, or every piece it was cut into. */
	nodes: AnyBaseNode[];
	/** By where it is, or by how bright it is. */
	by: "shape" | "light";
	inverted: boolean;
}

export class BaseNode<
	Params extends BaseNodeParams = BaseNodeParams,
	Resolved = unknown,
> {
	params: Params;
	resolved: Resolved | null = null;
	/** Another layer shows only where this one is; it is not drawn itself. */
	cutsWith?: Matte;
	onlyCuts = false;

	constructor(params?: Params) {
		this.params = params ?? ({} as Params);
	}

	children: AnyBaseNode[] = [];

	add(child: AnyBaseNode) {
		this.children.push(child);
		return this;
	}

	remove(child: AnyBaseNode) {
		this.children = this.children.filter((c) => c !== child);
		return this;
	}
}
