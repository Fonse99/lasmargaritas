import { readSheet, type SheetData } from "read-excel-file/node";
import { fromBuffer } from "yauzl";
import type { Entry, ZipFile } from "yauzl";
import { AppError } from "@/shared/errors";
import { readProducts } from "@/shared/import-rows";

const maxExpandedBytes = 16 * 1024 * 1024;
const maxZipEntries = 100;

function invalidWorkbook() {
  return new AppError(
    422,
    "excel_invalid",
    "El archivo no se pudo leer. Selecciona un Excel .xlsx válido y sin contraseña.",
  );
}

// XLSX parsers can allocate sparse grids from cell coordinates. Keep workbook coordinates bounded.
function checkSheetSize(xml: string) {
  for (const match of xml.matchAll(
    /<(?:[\w.-]+:)?c\b[^>]*\br=["']([A-Z]+)([0-9]+)["']/g,
  )) {
    const column = match[1] ?? "";
    if (column.length > 1 || Number(match[2]) > 1100) throw invalidWorkbook();
  }
}

async function checkEntry(zip: ZipFile, entry: Entry) {
  const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => {
    zip.openReadStream(entry, (error, opened) => {
      if (error || !opened) reject(invalidWorkbook());
      else resolve(opened);
    });
  });
  const isSheet = /^xl\/worksheets\/[^/]+\.xml$/.test(entry.fileName);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    if (isSheet) chunks.push(Buffer.from(chunk));
  }
  if (isSheet) checkSheetSize(Buffer.concat(chunks).toString("utf8"));
}

function checkZip(zip: ZipFile): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let expanded = 0;
    zip.once("error", reject);
    zip.once("end", resolve);
    zip.on("entry", (entry: Entry) => {
      expanded += entry.uncompressedSize;
      if (
        expanded > maxExpandedBytes ||
        zip.entryCount > maxZipEntries ||
        entry.isEncrypted()
      ) {
        reject(invalidWorkbook());
        return;
      }
      checkEntry(zip, entry).then(() => zip.readEntry(), reject);
    });
    zip.readEntry();
  }).finally(() => zip.close());
}

export async function readWorkbook(bytes: Buffer) {
  let rows: SheetData;
  try {
    const zip = await new Promise<ZipFile>((resolve, reject) => {
      fromBuffer(
        bytes,
        { lazyEntries: true, validateEntrySizes: true },
        (error, value) => {
          if (error || !value) reject(invalidWorkbook());
          else resolve(value);
        },
      );
    });
    await checkZip(zip);
    rows = await readSheet(bytes, "Productos");
  } catch {
    throw invalidWorkbook();
  }
  return readProducts(rows);
}
