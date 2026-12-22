import type { StorageAdapter } from "./types";

export class IndexedDBAdapter<T> implements StorageAdapter<T> {
	private dbName: string;
	private storeName: string;
	private version: number;

	constructor({
		dbName,
		storeName,
		version = 1,
	}: {
		dbName: string;
		storeName: string;
		version?: number;
	}) {
		this.dbName = dbName;
		this.storeName = storeName;
		this.version = version;
	}

	private async getDB(): Promise<IDBDatabase> {
		return new Promise((resolve, reject) => {
			const request = indexedDB.open(this.dbName, this.version);

			request.onerror = () => reject(request.error);
			request.onsuccess = () => resolve(request.result);

			request.onupgradeneeded = (event) => {
				const db = (event.target as IDBOpenDBRequest).result;
				if (!db.objectStoreNames.contains(this.storeName)) {
					db.createObjectStore(this.storeName, { keyPath: "id" });
				}
			};
		});
	}

	/**
	 * Runs one request in its own transaction. A write counts only once the
	 * transaction is committed: a full disk fails there, after the request
	 * itself succeeded. The connection is closed so the database can be deleted.
	 */
	private async run<R>(
		mode: IDBTransactionMode,
		start: (store: IDBObjectStore) => IDBRequest<R>,
	): Promise<R> {
		const db = await this.getDB();
		try {
			return await new Promise<R>((resolve, reject) => {
				const transaction = db.transaction([this.storeName], mode);
				const request = start(transaction.objectStore(this.storeName));
				transaction.oncomplete = () => resolve(request.result);
				transaction.onabort = () => reject(transaction.error ?? request.error);
				transaction.onerror = () => reject(transaction.error ?? request.error);
			});
		} finally {
			db.close();
		}
	}

	async get(key: string): Promise<T | null> {
		return (await this.run<T | undefined>("readonly", (store) => store.get(key))) ?? null;
	}

	async set({ key, value }: { key: string; value: T }): Promise<void> {
		await this.run("readwrite", (store) => store.put({ id: key, ...value }));
	}

	async remove(key: string): Promise<void> {
		await this.run("readwrite", (store) => store.delete(key));
	}

	async list(): Promise<string[]> {
		return (await this.run("readonly", (store) => store.getAllKeys())) as string[];
	}

	async getAll(): Promise<T[]> {
		return ((await this.run("readonly", (store) => store.getAll())) as T[]) ?? [];
	}

	async clear(): Promise<void> {
		await this.run("readwrite", (store) => store.clear());
	}
}

export async function deleteDatabase({
	dbName,
}: {
	dbName: string;
}): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase(dbName);
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}
