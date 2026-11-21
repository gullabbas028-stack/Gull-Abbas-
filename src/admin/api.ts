export async function adminRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`/api/${path.replace(/^\/+/, '')}`, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return result;
}

export async function uploadMedia(file: File): Promise<{ id: string; url: string; publicId: string }> {
  const response = await fetch('/api/admin/upload', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': file.type,
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  });
  const result = (await response.json()) as {
    error?: string;
    media?: { id: string; url: string; publicId: string };
  };
  if (!response.ok || !result.media) {
    throw new Error(result.error || `Upload failed (${response.status}).`);
  }
  return result.media;
}
