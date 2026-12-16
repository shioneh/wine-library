const API_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, "");

export type NewWine = {
  name: string;
  description?: string;
  winery?: string;
  region?: string;
  purchaseLocation?: string;
  purchaseUrl?: string;
  imageKey?: string;
};

export type Wine = NewWine & { id: string; createdAt: string; imageUrl?: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_URL) throw new Error("VITE_API_URL is not set. Create frontend/.env.local (see README) and restart `npm run dev`.");
  const res = await fetch(API_URL + path, { ...init, headers: { "content-type": "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? data.message ?? `Request failed (${res.status})`);
  return data as T;
}

export const listWines = () => request<Wine[]>("/wines");

export const createWine = (wine: NewWine) =>
  request<Wine>("/wines", { method: "POST", body: JSON.stringify(wine) });

// Step 1: ask our API for a presigned URL. Step 2: PUT the file straight to S3 with it.
export async function uploadImage(file: File): Promise<string> {
  const { uploadUrl, imageKey } = await request<{ uploadUrl: string; imageKey: string }>("/uploads", {
    method: "POST",
    body: JSON.stringify({ contentType: file.type }),
  });
  const res = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file });
  if (!res.ok) throw new Error(`Image upload to S3 failed (${res.status})`);
  return imageKey;
}
