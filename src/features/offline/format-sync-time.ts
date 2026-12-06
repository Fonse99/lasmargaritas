export function formatSyncTime(time: string) {
  return new Date(time).toLocaleString("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Managua",
  });
}
