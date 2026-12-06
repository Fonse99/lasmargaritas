import type {
  AuditEntry,
  Catalog,
  Product,
  StockFilter,
  User,
} from "@/shared/models";
import { AppError } from "@/shared/errors";
import type { CatalogChanges } from "@/shared/offline-catalog";

type ProductsStore = "products-a" | "products-b";
type AdminStore = "admin-a" | "admin-b";
type AdminList = "users" | "audit";
type AdminItem = User | AuditEntry;
export type OfflineCopy = Readonly<{
  userId: string;
  user?: User;
  adminStore?: AdminStore;
  adminSyncedAt?: string;
  instance: string;
  revision: string;
  syncedAt: string;
  store: ProductsStore;
}>;

const storeNames = ["products-a", "products-b"] as const;
const adminStores = ["admin-a", "admin-b"] as const;
const statusStore = "status";
const activeKey = "active";
let connection: Promise<IDBDatabase> | undefined;

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("las-margaritas-offline", 2);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion === 0) {
        db.createObjectStore(statusStore);
        for (const name of storeNames) {
          const products = db.createObjectStore(name, { keyPath: "id" });
          products.createIndex("name", ["sortName", "id"]);
        }
      }
      for (const name of adminStores) db.createObjectStore(name);
      for (const name of storeNames) {
        request.transaction
          ?.objectStore(name)
          .createIndex("category", "category");
      }
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      reject(
        new AppError(
          409,
          "offline_storage",
          "Cierra las otras ventanas de Las Margaritas y vuelve a intentar la descarga.",
        ),
      );
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function complete(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export function withOfflineLock<T>(work: () => Promise<T>) {
  return navigator.locks.request("las-margaritas-offline", work);
}

export async function offlineCopy() {
  const db = await database();
  const request = db
    .transaction(statusStore)
    .objectStore(statusStore)
    .get(activeKey);
  return new Promise<OfflineCopy | undefined>((resolve, reject) => {
    request.onsuccess = () =>
      resolve(request.result as OfflineCopy | undefined);
    request.onerror = () => reject(request.error);
  });
}

export async function clearOfflineCopy(userId?: string) {
  if (!("indexedDB" in window) || !navigator.locks) return;
  await withOfflineLock(async () => {
    const current = await offlineCopy();
    if (userId && current?.userId === userId) return;
    const db = await database();
    const transaction = db.transaction(
      [statusStore, ...storeNames, ...adminStores],
      "readwrite",
    );
    for (const name of [statusStore, ...storeNames, ...adminStores])
      transaction.objectStore(name).clear();
    await complete(transaction);
  });
}

export async function prepareSnapshot(current: OfflineCopy | undefined) {
  const db = await database();
  const name = current?.store === "products-a" ? "products-b" : "products-a";
  const transaction = db.transaction(name, "readwrite");
  transaction.objectStore(name).clear();
  await complete(transaction);
  return name;
}

function storeProduct(store: IDBObjectStore, product: Product) {
  store.put({ ...product, sortName: product.name.toLocaleLowerCase("es") });
}

export async function saveSnapshotPage(
  name: ProductsStore,
  products: readonly Product[],
) {
  const db = await database();
  const transaction = db.transaction(name, "readwrite");
  const store = transaction.objectStore(name);
  for (const product of products) storeProduct(store, product);
  await complete(transaction);
}

export async function saveChanges(
  name: ProductsStore,
  changes: CatalogChanges["changes"],
  copy?: OfflineCopy,
) {
  const db = await database();
  const transaction = db.transaction([statusStore, name], "readwrite");
  const store = transaction.objectStore(name);
  for (const { id, product } of changes) {
    if (product) storeProduct(store, product);
    else store.delete(id);
  }
  if (copy) transaction.objectStore(statusStore).put(copy, activeKey);
  await complete(transaction);
}

function searchable(value: string) {
  return value
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

type Filter = Readonly<{
  query: string;
  categories: string[];
  statuses: string[];
  limit: number;
  after: string | null;
}>;

export async function readOfflineProducts(
  copy: OfflineCopy,
  filters: Filter,
): Promise<Catalog> {
  const db = await database();
  const index = db
    .transaction(copy.store)
    .objectStore(copy.store)
    .index("name");
  const request = index.openCursor();
  const after = filters.after
    ? (JSON.parse(filters.after) as IDBValidKey)
    : null;
  const needle = searchable(filters.query.trim());
  const summary = { total: 0, available: 0, soldOut: 0, untracked: 0 };
  const products: Product[] = [];
  let matches = 0;
  let last: IDBValidKey | null = null;
  let more = false;

  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve({
          products,
          matches,
          summary,
          nextCursor: more ? JSON.stringify(last) : null,
        });
        return;
      }
      const product = cursor.value as Product;
      const status: StockFilter =
        product.stock === null
          ? "untracked"
          : product.stock === 0
            ? "soldOut"
            : "available";
      summary.total += 1;
      summary[status] += 1;
      const eligible =
        (!filters.categories.length ||
          filters.categories.includes(product.category)) &&
        (!filters.statuses.length || filters.statuses.includes(status)) &&
        searchable(
          product.name + " " + product.sku + " " + product.category,
        ).includes(needle);
      if (eligible) {
        matches += 1;
        if (!after || indexedDB.cmp(cursor.key, after) > 0) {
          if (products.length < filters.limit) {
            products.push(product);
            last = cursor.key;
          } else {
            more = true;
          }
        }
      }
      cursor.continue();
    };
  });
}

export async function readOfflineCategories(
  copy: OfflineCopy,
  q: string,
  limit: number,
  after: string | null,
) {
  const db = await database();
  const index = db
    .transaction(copy.store)
    .objectStore(copy.store)
    .index("category");
  const request = index.openKeyCursor(
    after ? IDBKeyRange.lowerBound(after, true) : undefined,
    "nextunique",
  );
  const needle = searchable(q.trim());
  return new Promise<{ items: string[]; nextCursor: string | null }>(
    (resolve, reject) => {
      const items: string[] = [];
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve({ items, nextCursor: null });
          return;
        }
        const category = String(cursor.key);
        if (searchable(category).includes(needle)) {
          if (items.length === limit) {
            resolve({ items, nextCursor: items.at(-1) ?? null });
            return;
          }
          items.push(category);
        }
        cursor.continue();
      };
    },
  );
}

export async function prepareAdminSnapshot(current: OfflineCopy | undefined) {
  const db = await database();
  const name: AdminStore =
    current?.adminStore === "admin-a" ? "admin-b" : "admin-a";
  const transaction = db.transaction(name, "readwrite");
  transaction.objectStore(name).clear();
  await complete(transaction);
  return name;
}

export async function saveAdminPage(
  name: AdminStore,
  kind: AdminList,
  items: readonly AdminItem[],
) {
  const db = await database();
  const transaction = db.transaction(name, "readwrite");
  const store = transaction.objectStore(name);
  for (const item of items) {
    const key =
      "username" in item
        ? [kind, item.username]
        : [kind, item.occurredAt, item.id.padStart(24, "0")];
    store.put(item, key);
  }
  await complete(transaction);
}

export async function readOfflineAdmin(
  name: AdminStore,
  kind: AdminList,
  limit: number,
  after: string | null,
) {
  const db = await database();
  const store = db.transaction(name).objectStore(name);
  const marker = after ? (JSON.parse(after) as IDBValidKey) : null;
  const start: IDBValidKey = [kind];
  const end: IDBValidKey = [kind, []];
  const ascending = kind === "users";
  const range = IDBKeyRange.bound(
    ascending && marker ? marker : start,
    !ascending && marker ? marker : end,
    true,
    true,
  );
  const request = store.openCursor(range, ascending ? "next" : "prev");
  return new Promise<{ items: AdminItem[]; nextCursor: string | null }>(
    (resolve, reject) => {
      const items: AdminItem[] = [];
      let last: IDBValidKey | null = null;
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve({ items, nextCursor: null });
        } else if (items.length === limit) {
          resolve({ items, nextCursor: JSON.stringify(last) });
        } else {
          items.push(cursor.value as AdminItem);
          last = cursor.key;
          cursor.continue();
        }
      };
    },
  );
}
