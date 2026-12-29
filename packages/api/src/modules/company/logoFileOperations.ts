import { z } from "zod";

import { fileDownload, type FileOperation, fileUpload, imageDownloadOf } from "../../core/files";
import { type CompanyService, MAX_LOGO_BYTES } from "./app";
import { logoUrl } from "./http";

/** Setting and downloading the company's logo, as an agent runs it. */
export function logoFileOperations(company: CompanyService): FileOperation[] {
  return [
    fileUpload({
      name: "company.setLogo",
      kind: "write",
      description: "Replaces the company's logo with an image.",
      values: z.strictObject({}),
      returns: "logoUrl",
      maxBytes: MAX_LOGO_BYTES,
      run: async (ctx, _values, { bytes }) => {
        const { logoFileId } = await company.saveLogo(ctx, bytes);
        return { logoUrl: logoFileId && logoUrl(logoFileId) };
      },
    }),
    fileDownload({
      name: "company.downloadLogo",
      description: "Downloads the company's logo. fileId is the last part of its logoUrl.",
      values: z.strictObject({ fileId: z.uuid() }),
      run: async (ctx, { fileId }) => imageDownloadOf("logo", await company.readLogo(ctx, fileId)),
    }),
  ];
}
