import { Article, Category } from '@fedsocial/shared-types';
import fallbackArticlesData from './fallback-articles.json';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

const fallbackArticles = fallbackArticlesData as unknown as Article[];

export async function fetchFeedPosts(
  category?: string,
  page = 1,
  limit = 30,
  lang?: string,
  source?: string,
  q?: string
): Promise<{
  posts: Article[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  try {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (category && category !== 'all') {
      params.append('category', category);
    }
    if (lang && lang !== 'all') {
      params.append('language', lang);
    }
    if (source && source !== 'all') {
      params.append('source', source);
    }
    if (q && q.trim().length >= 2) {
      params.append('q', q.trim());
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(`${API_BASE_URL}/posts?${params.toString()}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    if (data.data?.posts) {
      return data.data;
    }
    throw new Error('Invalid backend response');
  } catch {
    let filtered = [...fallbackArticles];
    if (category && category !== 'all') {
      const catLower = category.toLowerCase();
      filtered = filtered.filter(
        (a) =>
          a.category?.toLowerCase() === catLower ||
          (a as any).category_slug?.toLowerCase() === catLower
      );
    }
    if (lang && lang !== 'all') {
      filtered = filtered.filter((a) => (a as any).language === lang);
    }
    if (q && q.trim().length >= 2) {
      const term = q.trim().toLowerCase();
      filtered = filtered.filter((a) => a.title.toLowerCase().includes(term));
    }
    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    return {
      posts: filtered.slice(startIndex, startIndex + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }
}

export async function fetchPostBySlug(slug: string, token?: string | null): Promise<Article | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE_URL}/posts/${slug}`, {
      signal: controller.signal,
      headers,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    if (!res.ok) throw new Error('Post not found');
    const data = await res.json();
    return data.data;
  } catch {
    const found = fallbackArticles.find(
      (a) => a.slug === slug || a.id === slug || (a as any).article_id === slug
    );
    return found || null;
  }
}

export interface PublishPostInput {
  title: string;
  excerpt?: string;
  body: string;
  categorySlug: string;
  language: 'id' | 'en';
  referenceUrls: string[];
  tags?: string[];
  status?: 'PUBLISHED' | 'DRAFT';
}

export interface MyPostsResponse {
  posts: Article[];
  quota: {
    usedLast24h: number;
    dailyLimit: number | null;
    remaining: number | null;
    isAdmin: boolean;
  };
}

export async function fetchMyPosts(token: string): Promise<MyPostsResponse | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/posts/mine`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data || null;
  } catch {
    return null;
  }
}

export async function createCommunityPost(
  token: string,
  payload: PublishPostInput
): Promise<{ success: boolean; data?: Article; error?: string; code?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.message || 'Gagal mempublikasikan artikel.', code: json.error };
    }
    return { success: true, data: json.data };
  } catch {
    return { success: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function updateCommunityPost(
  token: string,
  postId: string,
  payload: PublishPostInput
): Promise<{ success: boolean; data?: Article; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/posts/${postId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.message || 'Gagal memperbarui artikel.' };
    }
    return { success: true, data: json.data };
  } catch {
    return { success: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function deleteCommunityPost(
  token: string,
  postId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/posts/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.message || 'Gagal menghapus artikel.' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function triggerAdminNewsSync(token: string): Promise<{
  success: boolean;
  data?: { inserted: number; skippedDuplicates: number; reachableFeeds: number; totalFeeds: number };
  error?: string;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/news/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.message || 'Sinkronisasi berita gagal.' };
    }
    return { success: true, data: json.data };
  } catch {
    return { success: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function fetchPublicCandidates(limit = 100, lang?: string): Promise<Article[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const params = new URLSearchParams({ limit: String(limit) });
    if (lang && lang !== 'all') params.append('language', lang);

    const res = await fetch(`${API_BASE_URL}/posts/candidates?${params.toString()}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data.data.candidates || [];
  } catch {
    let pool = [...fallbackArticles];
    if (lang && lang !== 'all') pool = pool.filter((a) => (a as any).language === lang);
    return pool.slice(0, limit);
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${API_BASE_URL}/categories`, {
      signal: controller.signal,
      next: { revalidate: 3600 },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : data.data || [];
  } catch {
    return [];
  }
}
