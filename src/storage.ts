import { openDatabaseSync } from "expo-sqlite";
import { repository } from "./db";
import { File, Paths } from "expo-file-system";
import { printToFileAsync } from "expo-print";
import { shareAsync } from "expo-sharing";
export const storage = () => repository(openDatabaseSync("port53.db"));
const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export async function report(data: string, pdf: boolean) {
  const name = "port53-" + Date.now() + (pdf ? ".pdf" : ".csv");
  const file = new File(Paths.cache, name);
  if (pdf) {
    const printed = new File(
      (
        await printToFileAsync({
          html:
            '<meta name="viewport" content="width=device-width"><style>body{font:14px Helvetica;margin:40px}td{padding:6px;border-bottom:1px solid #ccc}</style><h1>port53</h1><p>HTTPS measurements · Identifiers omitted</p><table>' +
            data
              .split("\n")
              .map(
                (line) =>
                  "<tr>" +
                  line
                    .split(",")
                    .map((v) => "<td>" + esc(v.replaceAll("_", " ")) + "</td>")
                    .join("") +
                  "</tr>",
              )
              .join("") +
            "</table>",
        })
      ).uri,
    );
    // File.move/write are async in SDK 58: await before sharing or deleting.
    await printed.move(file);
  }
  try {
    if (!pdf) await file.write(data);
    await shareAsync(file.uri);
  } finally {
    if (file.exists) file.delete();
  }
}
