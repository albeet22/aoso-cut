"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
	const { theme = "system" } = useTheme();
	// On phones the tools are at the bottom, so messages show at the top.
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const query = window.matchMedia("(max-width: 820px)");
		const update = () => setPhone(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);

	return (
		<Sonner
			theme={theme as ToasterProps["theme"]}
			className="toaster group"
			position={phone ? "top-center" : "bottom-right"}
			// Below the top bar, so a message never covers Export or Back.
			offset={phone ? { top: 64 } : 20}
			mobileOffset={{ top: 64, left: 12, right: 12 }}
			toastOptions={{
				classNames: {
					toast:
						"group toast group-[.toaster]:!bg-popover group-[.toaster]:!text-foreground group-[.toaster]:!border-0 group-[.toaster]:!rounded-lg group-[.toaster]:!shadow-xl group-[.toaster]:ring-1 group-[.toaster]:ring-black/10 dark:group-[.toaster]:ring-white/10",
					description: "group-[.toast]:!text-muted-foreground",
					actionButton:
						"group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
					cancelButton:
						"group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
				},
			}}
			expand={false}
			{...props}
		/>
	);
};

export { Toaster };
