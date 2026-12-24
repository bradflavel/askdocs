const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const TOKEN_KEY = "askdocs_token";

export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

/** Whether a token is saved. It may have expired; the API decides that. */
export function isSignedIn(): boolean {
  return window.localStorage.getItem(TOKEN_KEY) !== null;
}

function authHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = window.localStorage.getItem(TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const jsonBody = init.body && !(init.body instanceof FormData);
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...authHeader(),
      ...(jsonBody ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
}

export type LoginResponse = {
  access_token: string;
  token_type: "bearer";
  user: { id: number; email: string };
};

export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export type DocumentOut = {
  id: number;
  filename: string;
  page_count: number | null;
  status: DocumentStatus;
  uploaded_at: string;
  error?: string | null;
};

export type UploadResponse = {
  id: number;
  status: DocumentStatus;
  duplicate: boolean;
};

function notifyUnauthenticated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("askdocs:unauthenticated"));
  }
}

/**
 * Thrown on a 401 (missing, invalid or expired token). AuthBouncer already
 * redirects to /login, so callers should skip their error toast for it.
 */
export class UnauthenticatedError extends Error {}

async function throwIfBad(res: Response, label: string): Promise<void> {
  if (res.ok) return;
  let detail = `${label} failed (${res.status})`;
  try {
    const body = await res.json();
    if (body?.detail) detail = `${label}: ${body.detail}`;
  } catch {
    // ignore
  }
  if (res.status === 401) {
    notifyUnauthenticated();
    throw new UnauthenticatedError(detail);
  }
  throw new Error(detail);
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await throwIfBad(res, "login");
  return res.json();
}

export async function register(email: string, password: string): Promise<void> {
  const res = await apiFetch("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await throwIfBad(res, "register");
}

export async function listDocuments(): Promise<DocumentOut[]> {
  const res = await apiFetch("/documents");
  await throwIfBad(res, "list documents");
  return res.json();
}

export async function deleteDocument(documentId: number): Promise<void> {
  const res = await apiFetch(`/documents/${documentId}`, { method: "DELETE" });
  await throwIfBad(res, "delete document");
  _documentFileCache.delete(documentId);
}

export async function uploadDocument(
  file: File,
  onProgress?: (loaded: number, total: number) => void,
): Promise<UploadResponse> {
  const fd = new FormData();
  fd.append("file", file);
  return new Promise<UploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/documents`);
    const token =
      typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_KEY) : null;
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("upload: invalid response"));
        }
        return;
      }
      let detail = `upload failed (${xhr.status})`;
      try {
        const body = JSON.parse(xhr.responseText);
        if (body?.detail) detail = `upload: ${body.detail}`;
      } catch {
        // keep default
      }
      if (xhr.status === 401) {
        notifyUnauthenticated();
        reject(new UnauthenticatedError(detail));
        return;
      }
      reject(new Error(detail));
    };

    xhr.onerror = () => reject(new Error("upload network error"));
    xhr.send(fd);
  });
}

export type Conversation = {
  id: number;
  document_id: number;
  document_filename: string;
  title: string | null;
  created_at: string;
  updated_at: string;
};

export type RetrievedChunk = {
  chunk_id: number;
  // Null if that search didn't return the chunk.
  vector_rank: number | null;
  bm25_rank: number | null;
  rrf_score: number;
  page_start: number | null;
  page_end: number | null;
  snippet: string;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  cited_chunk_ids: number[];
  // Null on user messages, and on answers saved before this was recorded.
  retrieved_chunks: RetrievedChunk[] | null;
  created_at: string;
};

export async function createConversation(documentId: number): Promise<Conversation> {
  const res = await apiFetch("/conversations", {
    method: "POST",
    body: JSON.stringify({ document_id: documentId }),
  });
  await throwIfBad(res, "create conversation");
  return res.json();
}

export async function listConversations(): Promise<Conversation[]> {
  const res = await apiFetch("/conversations");
  await throwIfBad(res, "list conversations");
  return res.json();
}

export async function renameConversation(
  conversationId: number,
  title: string,
): Promise<Conversation> {
  const res = await apiFetch(`/conversations/${conversationId}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
  await throwIfBad(res, "rename conversation");
  return res.json();
}

export async function deleteConversation(conversationId: number): Promise<void> {
  const res = await apiFetch(`/conversations/${conversationId}`, {
    method: "DELETE",
  });
  await throwIfBad(res, "delete conversation");
}

export async function getMessages(conversationId: number): Promise<Message[]> {
  const res = await apiFetch(`/conversations/${conversationId}/messages`);
  await throwIfBad(res, "load messages");
  return res.json();
}

export async function sendChat(
  conversationId: number,
  question: string,
  signal?: AbortSignal,
): Promise<Response> {
  const res = await apiFetch("/chat", {
    method: "POST",
    body: JSON.stringify({ conversation_id: conversationId, question }),
    signal,
  });
  if (!res.ok) {
    await throwIfBad(res, "chat");
  }
  return res;
}

export type ChunkContent = {
  id: number;
  document_id: number;
  document_filename: string;
  chunk_index: number;
  content: string;
  page_start: number | null;
  page_end: number | null;
};

export async function getChunk(chunkId: number): Promise<ChunkContent> {
  const res = await apiFetch(`/chunks/${chunkId}`);
  await throwIfBad(res, "load chunk");
  return res.json();
}

async function fetchDocumentFile(documentId: number): Promise<Response> {
  const res = await apiFetch(`/documents/${documentId}/file`);
  await throwIfBad(res, "load document file");
  return res;
}

export async function getDocumentBlob(documentId: number): Promise<Blob> {
  return (await fetchDocumentFile(documentId)).blob();
}

// Cache PDF ArrayBuffers per document so clicking multiple citations on
// the same document doesn't re-download the whole file each time.
// Stores the in-flight Promise rather than the resolved buffer so
// concurrent calls during the first fetch share one network request.
const _documentFileCache = new Map<number, Promise<ArrayBuffer>>();

export function getDocumentFile(documentId: number): Promise<ArrayBuffer> {
  const cached = _documentFileCache.get(documentId);
  if (cached) return cached;
  const promise = fetchDocumentFile(documentId).then((res) => res.arrayBuffer());
  _documentFileCache.set(documentId, promise);
  // Drop the cache entry on failure so a retry can fetch again instead
  // of permanently caching the rejected promise.
  promise.catch(() => _documentFileCache.delete(documentId));
  return promise;
}
