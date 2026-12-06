export async function uploadToGoogleDrive(
  token: string,
  reservedFileId: string,
  fileName: string,
  fileBuffer: ArrayBuffer,
  mimeType: string,
  folderId?: string,
): Promise<{ fileId: string; webViewLink: string }> {
  const metadata: Record<string, unknown> = { id: reservedFileId, name: fileName };
  if (folderId) metadata.parents = [folderId];

  const boundary = "media_boundary_" + crypto.randomUUID();
  const metadataJson = JSON.stringify(metadata);
  const encoder = new TextEncoder();
  const metaPart = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n`,
  );
  const filePart = encoder.encode(
    `--${boundary}\r\nContent-Type: ${mimeType}\r\nContent-Transfer-Encoding: binary\r\n\r\n`,
  );
  const endPart = encoder.encode(`\r\n--${boundary}--`);

  const body = new Uint8Array(metaPart.length + filePart.length + fileBuffer.byteLength + endPart.length);
  body.set(metaPart, 0);
  body.set(filePart, metaPart.length);
  body.set(new Uint8Array(fileBuffer), metaPart.length + filePart.length);
  body.set(endPart, metaPart.length + filePart.length + fileBuffer.byteLength);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );

  if (res.status === 409) {
    const existing = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(reservedFileId)}?fields=id,webViewLink,trashed`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!existing.ok) throw new Error(`Não foi possível confirmar o arquivo existente no Drive (${existing.status})`);
    const file = await existing.json();
    if (file.id !== reservedFileId || file.trashed) throw new Error("O arquivo reservado no Drive está indisponível");
    return { fileId: file.id, webViewLink: file.webViewLink || "" };
  }
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`Erro no upload para Google Drive: ${json.error?.message || res.status}`);
  }

  return { fileId: json.id, webViewLink: json.webViewLink || "" };
}
