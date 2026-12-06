import {
  readOfflineAdmin,
  readOfflineCategories,
  readOfflineProducts,
} from "@/features/offline/offline-store";
import type { OfflineCopy } from "@/features/offline/offline-store";
import type { Api } from "@/shared/client";
import { AppError } from "@/shared/errors";
import { pageSizes } from "@/shared/paging";

export function fromOfflineCopy(copy: OfflineCopy): Api {
  return async (path, options) => {
    if (options?.method && options.method !== "GET") {
      throw new AppError(
        503,
        "offline_read_only",
        "Conéctate al servidor para guardar cambios.",
      );
    }
    const { pathname, searchParams } = new URL(path, "https://catalog.local");
    const limit =
      pageSizes.find((size) => size === Number(searchParams.get("limit"))) ??
      10;
    const after = searchParams.get("cursor");
    if (pathname === "/products") {
      return readOfflineProducts(copy, {
        query: searchParams.get("q") ?? "",
        categories: searchParams.getAll("category"),
        statuses: searchParams.getAll("stock"),
        limit,
        after,
      });
    }
    if (pathname === "/products/categories") {
      return readOfflineCategories(
        copy,
        searchParams.get("q") ?? "",
        limit,
        after,
      );
    }
    if (
      copy.user?.role === "admin" &&
      (pathname === "/users" || pathname === "/audit")
    ) {
      if (!copy.adminStore) {
        throw new AppError(
          503,
          "offline_admin_copy_missing",
          "Conéctate y sincroniza el dispositivo para consultar esta sección.",
        );
      }
      const kind = pathname === "/users" ? "users" : "audit";
      const { items, nextCursor } = await readOfflineAdmin(
        copy.adminStore,
        kind,
        limit,
        after,
      );
      return kind === "users"
        ? { users: items, nextCursor }
        : { entries: items, nextCursor };
    }
    throw new AppError(
      403,
      "offline_unavailable",
      "Esta operación requiere conexión al servidor.",
    );
  };
}
