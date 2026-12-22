import { cn } from "@/utils/ui";

interface PanelViewProps extends React.HTMLAttributes<HTMLDivElement> {
	title?: string;
	actions?: React.ReactNode;
	children: React.ReactNode;
	contentClassName?: string;
	scrollClassName?: string;
	hideHeader?: boolean;
	ref?: React.Ref<HTMLDivElement>;
	onScroll?: React.UIEventHandler<HTMLDivElement>;
	scrollRef?: React.Ref<HTMLDivElement>;
}

/** The panel's name. The phone's sheet already carries it, so there only the actions show. */
export function PanelHeader({ title, actions }: { title?: string; actions?: React.ReactNode }) {
	return (
		<div
			className={cn(
				"@container/head bg-background h-11 shrink-0 ps-4 pe-2.5 flex items-center justify-between gap-2",
				!actions && "[[data-mobile-sheet]_&]:hidden",
			)}
		>
			{title && (
				<span className={cn("text-sm font-semibold [[data-mobile-sheet]_&]:invisible", actions && "@max-[15rem]/head:hidden")}>{title}</span>
			)}
			{actions}
		</div>
	);
}

export function PanelView({
	title,
	actions,
	children,
	className,
	contentClassName,
	scrollClassName,
	hideHeader = false,
	ref,
	onScroll,
	scrollRef,
	...rest
}: PanelViewProps) {
	return (
		<div
			className={cn("relative flex h-full flex-col", className)}
			ref={ref}
			{...rest}
		>
			{!hideHeader && <PanelHeader title={title} actions={actions} />}
			<div
				className={cn(
					"scrollbar-hidden size-full overflow-y-auto",
					hideHeader ? "pt-4" : "pt-1",
					scrollClassName,
				)}
				ref={scrollRef}
				onScroll={onScroll}
			>
				<div className={cn("w-full flex-1 px-3 pt-0 pb-4", contentClassName)}>
					{children}
				</div>
			</div>
		</div>
	);
}
