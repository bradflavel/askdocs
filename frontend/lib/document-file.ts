import { getDocumentBlob } from "@/lib/api";

// Long enough for the new tab or the download to have read the blob.
const REVOKE_AFTER_MS = 60_000;

// The file route needs the bearer token, so a plain link to it won't work.
// Fetch the file with the token instead and hand the browser a blob URL.
async function createDocumentUrl(documentId: number): Promise<string> {
  const url = URL.createObjectURL(await getDocumentBlob(documentId));
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  return url;
}

export async function openDocument(documentId: number): Promise<void> {
  // Open the tab before fetching: browsers block pop-ups that don't come
  // directly from a click.
  const tab = window.open("", "_blank");
  if (!tab) throw new Error("Allow pop-ups for this site to open documents");
  tab.document.body.textContent = "Opening document...";
  try {
    tab.location.replace(await createDocumentUrl(documentId));
  } catch (err) {
    tab.close();
    throw err;
  }
}

export async function downloadDocument(
  documentId: number,
  filename: string,
): Promise<void> {
  const link = document.createElement("a");
  link.href = await createDocumentUrl(documentId);
  link.download = filename;
  link.click();
}
