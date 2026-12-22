import { getLanguage } from "@/i18n/language";

export function formatDate({ date }: { date: Date }): string {
	return date.toLocaleDateString(getLanguage() === "ar" ? "ar-u-nu-latn" : "en-US", {
		month: getLanguage() === "ar" ? "long" : "short",
		day: "numeric",
		year: "numeric",
	});
}
