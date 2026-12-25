import { toast } from "sonner";

export interface MediaUploadToastResult {
	uploadedCount: number;
	assetNames?: string[];
}

function waitForNextPaint(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			requestAnimationFrame(() => resolve());
		});
	});
}

export async function showMediaUploadToast<T extends MediaUploadToastResult>({
	filesCount,
	promise,
}: {
	filesCount: number;
	promise: Promise<T> | (() => Promise<T>);
}) {
	const run = typeof promise === "function" ? promise : () => promise;
	const toastPromise = toast.promise(async () => {
		await waitForNextPaint();
		return run();
	}, {
		loading: filesCount === 1 ? "Adding the file…" : `Adding ${filesCount} files…`,
		success: ({ uploadedCount, assetNames }) => {
			if (uploadedCount === 1) {
				const assetName = assetNames?.[0];
				return assetName ? `${assetName} added` : "File added";
			}

			if (uploadedCount > 1) {
				return `${uploadedCount} files added`;
			}

			return "No files were added";
		},
		error: filesCount === 1 ? "Couldn't add the file" : "Couldn't add the files",
	});

	return toastPromise.unwrap();
}
