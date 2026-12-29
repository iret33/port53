import type { Result } from "./core";
export function storage() {
  const all = (): Result[] => JSON.parse(localStorage.getItem("runs") ?? "[]");
  return {
    all,
    save: (r: Result) =>
      localStorage.setItem("runs", JSON.stringify([r, ...all()])),
    remove: (t?: number) =>
      localStorage.setItem(
        "runs",
        JSON.stringify(all().filter((r) => t != null && r.time !== t)),
      ),
    settings: () => JSON.parse(localStorage.getItem("settings") ?? "{}"),
    set: (v: unknown) => localStorage.setItem("settings", JSON.stringify(v)),
  };
}
export async function report(data: string, pdf: boolean) {
  if (pdf) throw Error("PDF requires iOS");
  const a = document.createElement("a");
  a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(data);
  a.download = "port53.csv";
  a.click();
}
