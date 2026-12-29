import { FileDoc, FileImage, FilePdf, FileText, FileXls } from "@phosphor-icons/react";

/** A file's type mark in the colour file managers give it. */
export function DocumentFileIcon({ mimeType, size = 18 }: { mimeType: string; size?: number }) {
  const className = "shrink-0";
  if (mimeType === "application/pdf") {
    return <FilePdf aria-hidden size={size} className={`${className} text-red-600`} />;
  }
  if (mimeType.includes("spreadsheet")) {
    return <FileXls aria-hidden size={size} className={`${className} text-emerald-600`} />;
  }
  if (mimeType.includes("wordprocessing")) {
    return <FileDoc aria-hidden size={size} className={`${className} text-blue-600`} />;
  }
  if (mimeType.startsWith("image/")) {
    return <FileImage aria-hidden size={size} className={`${className} text-muted-foreground`} />;
  }
  return <FileText aria-hidden size={size} className={`${className} text-muted-foreground`} />;
}
