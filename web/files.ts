import { t } from "./client.ts";
export type LocalFile = { name: string; size: string; text: string };
export async function readFile(
  files: FileList | null,
  json = false,
): Promise<LocalFile> {
  const file = files?.[0];
  if (!file || files.length !== 1)
    throw Error(t("Choose one file at a time.", "请每次选择一个文件。"));
  if (!(json ? /\.json$/i : /\.(txt|md|markdown)$/i).test(file.name))
    throw Error(
      json
        ? t("Choose a .json file.", "请选择 JSON 文件。")
        : t("Choose a Markdown or TXT file.", "请选择 Markdown 或 TXT 文件。"),
    );
  if (file.size > (json ? 1000000 : 48000))
    throw Error(
      json
        ? t("Maximum file size is 1 MB.", "文件不能超过 1 MB。")
        : t("Maximum file size is 48 KB.", "文件不能超过 48 KB。"),
    );
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw Error(t("Use a UTF-8 text file.", "请使用 UTF-8 文本文件。"));
  }
  if (!text.trim() || text.includes("\0"))
    throw Error(t("Choose a non-empty text file.", "请选择非空的纯文本文件。"));
  if (!json && text.length > 12000)
    throw Error(
      t(
        "Keep the file under 12,000 characters.",
        "文件内容不能超过 12,000 字。",
      ),
    );
  return {
    name: file.name,
    size:
      file.size < 1000
        ? file.size + " B"
        : (file.size / 1000).toFixed(1) + " KB",
    text,
  };
}
