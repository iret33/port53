import type { Result } from "./core";
interface DB {
  execSync(sql: string): void;
  runSync(sql: string, ...args: (string | number)[]): unknown;
  getAllSync<T>(sql: string): T[];
}
export function repository(db: DB) {
  db.execSync(
    "CREATE TABLE IF NOT EXISTS history (time INTEGER PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS preferences(id INTEGER PRIMARY KEY,data TEXT NOT NULL)",
  );
  return {
    all: () =>
      db
        .getAllSync<{ data: string }>(
          "SELECT data FROM history ORDER BY time DESC",
        )
        .map((row) => JSON.parse(row.data) as Result),
    save: (r: Result) =>
      db.runSync("INSERT INTO history VALUES(?,?)", r.time, JSON.stringify(r)),
    remove: (t?: number) =>
      t === undefined
        ? db.runSync("DELETE FROM history")
        : db.runSync("DELETE FROM history WHERE time=?", t),
    settings: () =>
      JSON.parse(
        db.getAllSync<{ data: string }>("SELECT data FROM preferences")[0]
          ?.data ?? "{}",
      ),
    set: (v: unknown) =>
      db.runSync(
        "INSERT OR REPLACE INTO preferences VALUES(1,?)",
        JSON.stringify(v),
      ),
  };
}
