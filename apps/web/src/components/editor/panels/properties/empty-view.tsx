/** Nothing selected: say what this panel is for, quietly. */
export function EmptyView() {
	return (
		<div className="flex flex-col gap-1 p-4">
			<p className="text-sm font-semibold">Properties</p>
			<p className="text-muted-foreground max-w-[34ch] text-sm">
				Select a clip on the timeline to change it here.
			</p>
		</div>
	);
}
