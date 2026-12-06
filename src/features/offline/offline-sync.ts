import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";
import type { AuditEntry, User } from "@/shared/models";
import { offlineEndpoint } from "@/shared/offline-catalog";
import type {
  CatalogChanges,
  CatalogHead,
  CatalogSnapshot,
} from "@/shared/offline-catalog";
import {
  offlineCopy,
  prepareAdminSnapshot,
  saveAdminPage,
  prepareSnapshot,
  saveChanges,
  saveSnapshotPage,
  withOfflineLock,
} from "@/features/offline/offline-store";
import type { OfflineCopy } from "@/features/offline/offline-store";

export function canDownloadCatalog(user: User | null) {
  return Boolean(user && (user.role === "admin" || user.permissions.read));
}

async function read<T>(api: Api, params: Record<string, string>) {
  return (await api(offlineEndpoint + "?" + new URLSearchParams(params))) as T;
}

async function synchronizeAdministration(
  api: Api,
  current: OfflineCopy | undefined,
  onProgress: (count: number) => void,
) {
  const adminStore = await prepareAdminSnapshot(current);
  let count = 0;
  for (const [path, key] of [
    ["users", "users"],
    ["audit", "entries"],
  ] as const) {
    let cursor: string | null = null;
    do {
      const params = new URLSearchParams({
        limit: "50",
        ...(cursor ? { cursor } : {}),
      });
      const page = (await api(`/${path}?${params}`)) as {
        users?: User[];
        entries?: AuditEntry[];
        nextCursor: string | null;
      };
      const items = page[key] ?? [];
      await saveAdminPage(adminStore, path, items);
      count += items.length;
      onProgress(count);
      cursor = page.nextCursor;
    } while (cursor);
  }
  return { adminStore, adminSyncedAt: new Date().toISOString() };
}

export function syncOffline(
  api: Api,
  userId: string,
  manual: boolean,
  onProgress: (count: number) => void,
) {
  return withOfflineLock(async () => {
    const current = await offlineCopy();
    if (!manual && current?.userId !== userId) return current;
    const { user } = (await api("/session")) as { user: User | null };
    if (user?.id !== userId || !canDownloadCatalog(user)) {
      throw new AppError(
        403,
        "forbidden",
        "Inicia sesión con permiso de lectura para sincronizar.",
      );
    }

    const head = await read<CatalogHead>(api, { mode: "head" });
    const validCopy =
      current?.userId === userId &&
      current.instance === head.instance &&
      BigInt(current.revision) <= BigInt(head.revision);
    const store = validCopy ? current.store : await prepareSnapshot(current);
    const start = validCopy ? current.revision : head.revision;
    let through = head;
    let count = 0;

    if (!validCopy) {
      let after: string | null = null;
      do {
        const page: CatalogSnapshot = await read(api, {
          mode: "snapshot",
          ...(after ? { after } : {}),
        });
        await saveSnapshotPage(store, page.products);
        count += page.products.length;
        onProgress(count);
        after = page.nextCursor;
      } while (after);
      through = await read<CatalogHead>(api, { mode: "head" });
      if (
        through.instance !== head.instance ||
        BigInt(through.revision) < BigInt(start)
      )
        throw new Error("The catalog changed during the download");
    }

    const admin =
      user?.role !== "admin"
        ? {}
        : manual
          ? await synchronizeAdministration(
              api,
              current?.userId === userId ? current : undefined,
              (increment) => onProgress(count + increment),
            )
          : current?.adminStore && current.adminSyncedAt
            ? {
                adminStore: current.adminStore,
                adminSyncedAt: current.adminSyncedAt,
              }
            : {};
    let revision = start;
    for (;;) {
      const batch =
        revision === through.revision
          ? { changes: [], revision, more: false }
          : await read<CatalogChanges>(api, {
              mode: "changes",
              after: revision,
              through: through.revision,
            });
      const copy: OfflineCopy = {
        userId,
        user,
        ...admin,
        instance: head.instance,
        revision: batch.revision,
        store,
        syncedAt:
          batch.more && current ? current.syncedAt : new Date().toISOString(),
      };
      await saveChanges(
        store,
        batch.changes,
        !batch.more || validCopy ? copy : undefined,
      );
      if (!batch.more) return copy;
      revision = batch.revision;
      count += batch.changes.length;
      onProgress(count);
    }
  });
}
