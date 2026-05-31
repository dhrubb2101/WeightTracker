// Tiny API client wrapping fetch + EXPO_PUBLIC_BACKEND_URL.

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;

if (!BASE) {
  // eslint-disable-next-line no-console
  console.warn("EXPO_PUBLIC_BACKEND_URL is not set");
}

async function handle(res: Response) {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} :: ${text}`);
  }
  return res.json();
}

export const api = {
  base: BASE,
  async get(path: string) {
    const res = await fetch(`${BASE}/api${path}`);
    return handle(res);
  },
  async post(path: string, body: any) {
    const res = await fetch(`${BASE}/api${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return handle(res);
  },
  async put(path: string, body: any) {
    const res = await fetch(`${BASE}/api${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return handle(res);
  },
  async del(path: string) {
    const res = await fetch(`${BASE}/api${path}`, { method: "DELETE" });
    return handle(res);
  },
  async postForm(path: string, form: FormData) {
    const res = await fetch(`${BASE}/api${path}`, {
      method: "POST",
      body: form,
    });
    return handle(res);
  },
};
