import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const origin = process.env.APP_ORIGIN || "http://localhost:10000";
const password = process.env.ADMIN_PASSWORD;
const username = process.env.ADMIN_USERNAME || "admin";
const testSuffix = randomUUID().slice(0, 8);
const staffName = `lector-${testSuffix}`;
const staffPassword = "ephemeral-staff-password";
const sample = {
  sku: `PRUEBA-${testSuffix.toUpperCase()}`,
  name: "Producto de prueba",
  category: "Pruebas",
  description: "Prueba de integración",
  price: 39.5,
  stock: 0,
};

async function api(path, options = {}) {
  const {
    method = "GET",
    body,
    file,
    fileName,
    session,
    key,
    requestOrigin = origin,
  } = options;
  const headers = { Origin: requestOrigin };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (fileName) headers["X-Import-Filename"] = encodeURIComponent(fileName);
  if (session) headers.Cookie = session;
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch(`${origin}/api/v1${path}`, {
    method,
    headers,
    body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  return {
    status: response.status,
    body: await response.json(),
    cookies: response.headers.getSetCookie(),
  };
}

function cookie(response) {
  const value = response.cookies[0];
  assert.match(value, /HttpOnly/i);
  assert.match(value, /SameSite=Strict/i);
  return value.split(";")[0];
}

test("API de catálogo, PostgreSQL, autorización, idempotencia, Excel y bitácora", async () => {
  assert.ok(password, "ADMIN_PASSWORD must be set for integration tests");
  assert.equal((await api("/health")).status, 200);
  assert.equal((await api("/products")).status, 401);
  assert.equal(
    (
      await api("/session/login", {
        method: "POST",
        body: { username, password },
        requestOrigin: "https://otro.example",
      })
    ).status,
    403,
  );
  const login = await api("/session/login", {
    method: "POST",
    body: { username, password },
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.equal(login.body.user.role, "admin");
  const session = cookie(login);

  const create = { method: "POST", session, key: randomUUID(), body: sample };
  const repeated = await Promise.all([
    api("/products", create),
    api("/products", create),
  ]);
  assert.deepEqual(
    repeated.map((response) => response.status),
    [201, 201],
    JSON.stringify(repeated),
  );
  assert.equal(repeated[0].body.id, repeated[1].body.id);
  const id = repeated[0].body.id;
  assert.equal(
    (await api("/products", { ...create, body: { ...sample, name: "Otro" } }))
      .status,
    409,
  );
  assert.equal(
    (await api("/products", { ...create, key: randomUUID() })).status,
    409,
  );

  const update = (stock) =>
    api(`/products/${id}`, {
      method: "PATCH",
      session,
      key: randomUUID(),
      body: { version: 1, product: { ...sample, stock } },
    });
  const versions = await Promise.all([update(15), update(null)]);
  assert.deepEqual(
    versions
      .map((response) => response.status)
      .sort((first, second) => first - second),
    [200, 409],
  );
  assert.equal(
    versions.find((response) => response.status === 409).body.code,
    "version_conflict",
  );
  const skuChange = await api(`/products/${id}`, {
    method: "PATCH",
    session,
    key: randomUUID(),
    body: { version: 2, product: { ...sample, sku: sample.sku + "-NEW" } },
  });
  assert.equal(skuChange.status, 409);
  assert.equal(skuChange.body.code, "sku_immutable");

  const query = await api(`/products?q=${sample.sku}`, { session });
  assert.equal(query.body.matches, 1);
  assert.equal(query.body.products[0].sku, sample.sku);
  assert.equal(query.body.products[0].version, 2);

  const account = {
    username: staffName,
    displayName: "Consulta de pruebas",
    password: staffPassword,
    active: true,
    permissions: { read: true, write: false, delete: false },
  };
  const staff = await api("/users", {
    method: "POST",
    session,
    key: randomUUID(),
    body: { account },
  });
  assert.equal(staff.status, 201, JSON.stringify(staff.body));
  const staffLogin = await api("/session/login", {
    method: "POST",
    body: { username: staffName, password: staffPassword },
  });
  const staffSession = cookie(staffLogin);
  assert.equal((await api("/products", { session: staffSession })).status, 200);
  assert.equal(
    (await api("/products", { ...create, session: staffSession })).status,
    403,
  );
  assert.equal(
    (
      await api(`/products/${id}`, {
        method: "DELETE",
        session: staffSession,
        key: randomUUID(),
        body: { version: 2 },
      })
    ).status,
    403,
  );
  assert.equal((await api("/users", { session: staffSession })).status, 403);
  assert.equal((await api("/audit", { session: staffSession })).status, 403);
  const grant = await api(`/users/${staff.body.id}`, {
    method: "PATCH",
    session,
    key: randomUUID(),
    body: {
      version: 1,
      account: {
        ...account,
        password: "",
        permissions: { read: true, write: false, delete: true },
      },
    },
  });
  assert.equal(grant.status, 200);
  assert.equal(
    (await api("/products", { ...create, session: staffSession })).status,
    403,
  );
  const deletion = {
    method: "DELETE",
    session: staffSession,
    key: randomUUID(),
    body: { version: 2 },
  };
  assert.equal((await api(`/products/${id}`, deletion)).status, 200);
  assert.equal((await api(`/products/${id}`, deletion)).status, 200);
  assert.equal(
    (await api(`/products?q=${sample.sku}`, { session })).body.matches,
    0,
  );

  const template = await readFile(
    new URL("../public/plantilla-productos.xlsx", import.meta.url),
  );
  const download = await fetch(`${origin}/plantilla-productos.xlsx`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), template);
  const fixture = await readFile(
    new URL("./fixtures/import-products.xlsx", import.meta.url),
  );
  const file = {
    method: "POST",
    session,
    file: fixture,
    fileName: "Catálogo diciembre.xlsx",
    key: randomUUID(),
  };
  const conflictFixture = await api("/products", {
    method: "POST",
    session,
    key: randomUUID(),
    body: { ...sample, sku: "DEMO-EXC-03", name: "SKU ocupado" },
  });
  assert.equal(conflictFixture.status, 201);
  const empty = await api("/products/import", {
    ...file,
    key: randomUUID(),
    file: template,
    fileName: undefined,
  });
  assert.equal(empty.status, 202);
  assert.equal(empty.body.total, 0);
  assert.equal(empty.body.imported, 0);
  assert.equal(empty.body.failed, 0);

  const started = await api("/products/import", file);
  assert.equal(started.status, 202, JSON.stringify(started.body));
  assert.equal(started.body.total, 21);
  assert.equal(started.body.processed, 0);
  assert.deepEqual((await api("/products/import", file)).body, started.body);
  const jobPath = "/products/import/" + started.body.id;
  assert.equal((await api(jobPath, { session: staffSession })).status, 403);
  assert.equal(
    (await api("/products?q=00081234", { session })).body.matches,
    0,
  );

  const process = (processed) =>
    api(jobPath + "/process", { method: "POST", session, body: { processed } });
  const attempts = await Promise.all([process(0), process(0)]);
  assert.ok(attempts.every(({ status }) => status === 200));
  assert.equal(Math.max(...attempts.map(({ body }) => body.processed)), 20);
  assert.equal((await process(0)).body.processed, 20);
  const partialAudit = await api("/audit?limit=50", { session });
  assert.deepEqual(
    partialAudit.body.entries
      .filter((entry) => entry.action === "IMPORT")
      .map((entry) => entry.entityId),
    [empty.body.id],
  );
  const [finished, concurrent] = await Promise.all([process(20), process(20)]);
  assert.equal(finished.status, 200);
  assert.deepEqual(finished.body, {
    id: started.body.id,
    total: 21,
    processed: 21,
    imported: 5,
    failed: 16,
  });
  assert.equal(concurrent.status, 200);
  assert.deepEqual(concurrent.body, finished.body);
  assert.deepEqual((await api(jobPath, { session })).body, finished.body);
  assert.deepEqual((await process(20)).body, finished.body);

  const failures = await api(jobPath + "/errors?limit=10", { session });
  assert.equal(failures.status, 200);
  assert.equal(failures.body.items.length, 10);
  assert.match(failures.body.items[0].reason, /SKU está vacío.*GENERAR/);
  assert.equal(failures.body.items[0].name, "Yuca sin código");
  assert.match(failures.body.items[1].reason, /SKU/);
  assert.match(failures.body.items[3].reason, /dos letras/);
  const tail = await api(
    jobPath + "/errors?limit=10&cursor=" + failures.body.nextCursor,
    { session },
  );
  assert.equal(tail.body.nextCursor, null);
  assert.deepEqual(
    [...failures.body.items, ...tail.body.items].map(({ row }) => row),
    [4, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
  );
  assert.equal(
    (
      await api("/products/import", {
        ...file,
        key: randomUUID(),
        file: Buffer.from("invalid"),
      })
    ).status,
    422,
  );
  for (const code of ["00081234", "MA-0", "MA-1", "FIN-VALIDO"]) {
    assert.equal(
      (await api("/products?q=" + code, { session })).body.matches,
      1,
    );
  }
  assert.equal((await api("/products?q=GENERAR", { session })).body.matches, 0);
  assert.equal(
    (await api("/products?q=DEMO-EXC-02&stock=soldOut", { session })).body
      .matches,
    1,
  );

  const audit = await api("/audit?limit=50", { session });
  const history = audit.body.entries.filter((entry) => entry.entityId === id);
  assert.deepEqual(
    history.map((entry) => entry.action),
    ["DELETE", "UPDATE", "CREATE"],
  );
  assert.equal(history[0].actor, staffName);
  assert.ok(
    history.every((entry) => !Number.isNaN(Date.parse(entry.occurredAt))),
  );
  assert.ok(!JSON.stringify(audit.body).includes(staffPassword));
  assert.deepEqual(
    audit.body.entries
      .filter((entry) => entry.action === "IMPORT")
      .map(({ actor, entity, entityId, before, after }) => ({
        actor,
        entity,
        entityId,
        before,
        after,
      })),
    [
      {
        actor: login.body.user.username,
        entity: "product_import",
        entityId: started.body.id,
        before: null,
        after: { fileName: file.fileName, total: 21, imported: 5, failed: 16 },
      },
      {
        actor: login.body.user.username,
        entity: "product_import",
        entityId: empty.body.id,
        before: null,
        after: { fileName: null, total: 0, imported: 0, failed: 0 },
      },
    ],
  );
  assert.equal(
    (await api("/session/logout", { method: "POST", session: staffSession }))
      .status,
    200,
  );
  assert.equal((await api("/products", { session: staffSession })).status, 401);
});

test("cursores, filtros múltiples, medidas y eliminación en lote", async () => {
  const login = await api("/session/login", {
    method: "POST",
    body: { username, password },
  });
  const session = cookie(login);
  const prefix = `Cursores-${testSuffix}`;
  const samples = [];
  for (let index = 0; index < 53; index += 1) {
    const sequence = String(index).padStart(2, "0");
    const category = `${prefix} ${sequence}`;
    const body = {
      ...sample,
      sku: `PAGE-${testSuffix.toUpperCase()}-${sequence}`,
      name: `${prefix} ${sequence}`,
      category,
      unit: "kilogram",
      stock: [1.125, 0, null][index % 3],
    };
    const created = await api("/products", {
      method: "POST",
      session,
      key: randomUUID(),
      body,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    samples.push(created.body);
  }

  for (const limit of [10, 20, 50]) {
    const first = await api(`/products?q=${prefix}&limit=${limit}`, {
      session,
    });
    assert.equal(first.body.matches, samples.length);
    assert.equal(first.body.products.length, limit);
    assert.ok(first.body.nextCursor);
    const second = await api(
      `/products?q=${prefix}&limit=${limit}&cursor=${encodeURIComponent(first.body.nextCursor)}`,
      { session },
    );
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(
      second.body.products.length,
      Math.min(limit, samples.length - limit),
    );
    const ids = [...first.body.products, ...second.body.products].map(
      ({ id }) => id,
    );
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids[limit], samples[limit].id);
  }
  assert.equal((await api("/products?limit=12", { session })).status, 422);
  assert.equal(
    (await api("/products?cursor=invalid", { session })).status,
    400,
  );

  const filters = new URLSearchParams({ q: prefix });
  for (const { category } of samples.slice(0, 3))
    filters.append("category", category);
  filters.append("stock", "available");
  filters.append("stock", "untracked");
  const filtered = await api(`/products?${filters}`, { session });
  assert.deepEqual(
    filtered.body.products.map(({ id }) => id),
    [samples[0].id, samples[2].id],
  );
  assert.equal(filtered.body.products[0].stock, 1.125);
  assert.equal(filtered.body.products[0].unit, "kilogram");
  const invalidUnitStock = await api("/products", {
    method: "POST",
    session,
    key: randomUUID(),
    body: { ...sample, sku: "FRACTION-INVALID", unit: "unit", stock: 1.125 },
  });
  assert.equal(invalidUnitStock.status, 422);
  const categories = await api(`/products/categories?q=${prefix}&limit=10`, {
    session,
  });
  assert.equal(categories.body.items.length, 10);
  const nextCategories = await api(
    `/products/categories?q=${prefix}&limit=10&cursor=${categories.body.nextCursor}`,
    { session },
  );
  assert.equal(nextCategories.body.items[0], samples[10].category);

  const batch = samples.slice(0, 2).map(({ id, version }) => ({ id, version }));
  const staleItems = [
    { ...batch[0] },
    { ...batch[1], version: batch[1].version + 1 },
  ];
  const failed = await api("/products/bulk", {
    method: "DELETE",
    session,
    key: randomUUID(),
    body: { items: staleItems },
  });
  assert.equal(failed.status, 409);
  assert.equal(
    (await api(`/products?q=${samples[0].sku}`, { session })).body.matches,
    1,
  );
  const deleteRequest = {
    method: "DELETE",
    session,
    key: randomUUID(),
    body: { items: batch },
  };
  const deleted = await api("/products/bulk", deleteRequest);
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body, { deleted: 2 });
  assert.deepEqual((await api("/products/bulk", deleteRequest)).body, {
    deleted: 2,
  });

  const history = await api("/audit?limit=10", { session });
  assert.equal(history.body.entries.length, 10);
  assert.equal(
    history.body.entries.filter(
      (entry) =>
        entry.action === "DELETE" &&
        batch.some(({ id }) => id === entry.entityId),
    ).length,
    2,
  );
  const older = await api(`/audit?limit=20&cursor=${history.body.nextCursor}`, {
    session,
  });
  assert.equal(older.status, 200, JSON.stringify(older.body));
  assert.equal(older.body.entries.length, 20);
  assert.ok(
    older.body.entries.every(
      ({ id }) => !history.body.entries.some((entry) => entry.id === id),
    ),
  );

  for (let index = 0; index < 10; index += 1) {
    const account = {
      username: `page-${testSuffix}-${index}`,
      displayName: `Prueba de usuario ${index}`,
      active: true,
      password: staffPassword,
      permissions: { read: true, write: false, delete: false },
    };
    assert.equal(
      (
        await api("/users", {
          method: "POST",
          session,
          key: randomUUID(),
          body: { account },
        })
      ).status,
      201,
    );
  }
  const users = await api("/users?limit=10", { session });
  assert.equal(users.body.users.length, 10);
  assert.ok(users.body.nextCursor);
  const nextUsers = await api(
    `/users?limit=10&cursor=${users.body.nextCursor}`,
    { session },
  );
  assert.equal(nextUsers.body.users.length, 2);
  assert.ok(
    nextUsers.body.users.every(
      ({ id }) => !users.body.users.some((user) => user.id === id),
    ),
  );
});

test("reserva simultánea por prefijo, reintentos y códigos irrepetibles", async () => {
  const login = await api("/session/login", {
    method: "POST",
    body: { username, password },
  });
  const session = cookie(login);
  const reserve = (name, key = randomUUID(), token = session) =>
    api("/products/generate-code", {
      method: "POST",
      session: token,
      key,
      body: { name },
    });
  const create = (product, key = randomUUID(), token = session) =>
    api("/products", { method: "POST", session: token, key, body: product });

  const initialKey = randomUUID();
  const first = await reserve("Arándanos", initialKey);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.sku, "AR-0");
  assert.deepEqual((await reserve("Arándanos", initialKey)).body, first.body);
  assert.equal(
    (await reserve("Arena", initialKey)).body.code,
    "request_conflict",
  );
  const manual = await create({
    ...sample,
    sku: "AR-1",
    name: "SKU manual de prueba",
  });
  assert.equal(manual.status, 201);

  const reserved = await Promise.all(
    Array.from({ length: 6 }, () => reserve("Arándanos")),
  );
  assert.ok(
    reserved.every(({ status }) => status === 201),
    JSON.stringify(reserved),
  );
  assert.deepEqual(
    reserved
      .map(({ body }) => body.sku)
      .sort((left, right) => left.localeCompare(right)),
    ["AR-2", "AR-3", "AR-4", "AR-5", "AR-6", "AR-7"],
  );
  assert.equal(new Set(reserved.map(({ body }) => body.reservationId)).size, 6);
  assert.equal((await reserve(" 123 Ázucar")).body.sku, "AZ-0");
  assert.equal((await reserve("2 A")).status, 422);
  assert.equal(
    (await reserve("Arándanos", randomUUID(), "no-session")).status,
    401,
  );

  const skuProduct = { ...sample, name: "Arándanos", sku: first.body.sku };
  assert.equal((await create(skuProduct)).body.code, "sku_reserved");
  const skuUpdate = await api(`/products/${manual.body.id}`, {
    method: "PATCH",
    session,
    key: randomUUID(),
    body: { version: 1, product: { ...skuProduct, sku: reserved[0].body.sku } },
  });
  assert.equal(skuUpdate.status, 409);
  assert.equal(skuUpdate.body.code, "sku_immutable");
  assert.equal(
    (
      await create({
        ...skuProduct,
        name: "Uvas",
        reservationId: first.body.reservationId,
      })
    ).status,
    422,
  );

  const writer = `sku-${testSuffix}`;
  const account = {
    username: writer,
    displayName: "Operador de código",
    password: staffPassword,
    active: true,
    permissions: { read: true, write: true, delete: false },
  };
  assert.equal(
    (
      await api("/users", {
        method: "POST",
        session,
        key: randomUUID(),
        body: { account },
      })
    ).status,
    201,
  );
  const staffSession = cookie(
    await api("/session/login", {
      method: "POST",
      body: { username: writer, password: staffPassword },
    }),
  );
  const claim = { ...skuProduct, reservationId: first.body.reservationId };
  assert.equal(
    (await create(claim, randomUUID(), staffSession)).body.code,
    "sku_reservation_invalid",
  );

  const createKey = randomUUID();
  const saved = await create(claim, createKey);
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(saved.body.sku, "AR-0");
  assert.deepEqual((await create(claim, createKey)).body, saved.body);
  assert.equal((await create(claim)).body.code, "sku_reservation_invalid");
  const edited = await api(`/products/${saved.body.id}`, {
    method: "PATCH",
    session,
    key: randomUUID(),
    body: {
      version: saved.body.version,
      product: { ...skuProduct, name: "Arándanos orgánicos" },
    },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.sku, "AR-0");
  assert.equal(
    (
      await api(`/products/${saved.body.id}`, {
        method: "DELETE",
        session,
        key: randomUUID(),
        body: { version: edited.body.version },
      })
    ).status,
    200,
  );
  assert.equal((await create(skuProduct)).body.code, "sku_reserved");
  assert.equal((await reserve("Arándanos")).body.sku, "AR-8");
});

test("cancelar devuelve el código y guardar consume el consecutivo", async () => {
  const session = cookie(
    await api("/session/login", {
      method: "POST",
      body: { username, password },
    }),
  );
  const reserve = (name) =>
    api("/products/generate-code", {
      method: "POST",
      session,
      key: randomUUID(),
      body: { name },
    });
  const release = (reservationId) =>
    api("/products/release-code", {
      method: "POST",
      session,
      key: randomUUID(),
      body: { reservationId },
    });
  const save = (name, code) =>
    api("/products", {
      method: "POST",
      session,
      key: randomUUID(),
      body: {
        ...sample,
        name,
        sku: code.sku,
        reservationId: code.reservationId,
      },
    });

  const discarded = (await reserve("Peras")).body;
  assert.equal(discarded.sku, "PE-0");
  const parallelDraft = (await reserve("Pepinos")).body;
  assert.equal(parallelDraft.sku, "PE-1");
  assert.equal((await save("Pepinos", parallelDraft)).status, 201);

  const canceled = await release(discarded.reservationId);
  assert.equal(canceled.status, 200);
  assert.deepEqual(canceled.body, { released: true });
  assert.deepEqual((await release(discarded.reservationId)).body, {
    released: false,
  });

  const changed = (await reserve("Perejil")).body;
  assert.equal(changed.sku, "PE-0");
  assert.notEqual(changed.reservationId, discarded.reservationId);
  assert.equal(
    (await save("Peras", discarded)).body.code,
    "sku_reservation_invalid",
  );
  assert.deepEqual((await release(parallelDraft.reservationId)).body, {
    released: false,
  });
  assert.equal((await save("Perejil", changed)).status, 201);
  assert.equal((await reserve("Peras")).body.sku, "PE-2");
});

test("la copia sin conexión incluye altas, cambios y eliminaciones", async () => {
  const login = await api("/session/login", {
    method: "POST",
    body: { username, password },
  });
  const session = cookie(login);
  const headPath = "/products/offline?mode=head";
  assert.equal((await api(headPath)).status, 401);
  const initial = await api(headPath, { session });
  assert.equal(initial.status, 200);
  assert.match(initial.body.revision, /^\d+$/);

  const input = { ...sample, sku: "OFFLINE-" + testSuffix };
  const created = await api("/products", {
    method: "POST",
    session,
    key: randomUUID(),
    body: input,
  });
  assert.equal(created.status, 201);
  const id = created.body.id;
  const changes = async (after) => {
    const current = await api(headPath, { session });
    assert.equal(current.body.instance, initial.body.instance);
    const result = await api(
      `/products/offline?mode=changes&after=${after}&through=${current.body.revision}`,
      { session },
    );
    assert.equal(result.status, 200);
    return result.body;
  };
  const newProduct = await changes(initial.body.revision);
  assert.equal(
    newProduct.changes.find((change) => change.id === id)?.product.sku,
    created.body.sku,
  );
  const page = await api("/products/offline?mode=snapshot", { session });
  assert.ok(page.body.products.some((product) => product.id === id));

  const updated = await api(`/products/${id}`, {
    method: "PATCH",
    session,
    key: randomUUID(),
    body: { version: 1, product: { ...input, price: 42 } },
  });
  assert.equal(updated.status, 200);
  const newPrice = await changes(newProduct.revision);
  assert.equal(
    newPrice.changes.find((change) => change.id === id)?.product.price,
    42,
  );

  const removed = await api(`/products/${id}`, {
    method: "DELETE",
    session,
    key: randomUUID(),
    body: { version: 2 },
  });
  assert.equal(removed.status, 200);
  const deletion = await changes(newPrice.revision);
  assert.deepEqual(
    deletion.changes.find((change) => change.id === id),
    { id, product: null },
  );
});
