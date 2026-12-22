'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Plus, Trash2, Eye, Edit3, Check, AlertCircle, Link2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useLanguage } from '@/lib/language-context';
import { CATEGORY_LIST, CategorySlug, normalizeCategorySlug } from '@/lib/categories';
import {
  createCommunityPost,
  fetchMyPosts,
  fetchPostBySlug,
  updateCommunityPost,
} from '@/lib/api-client';

function WriteComposerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editSlug = searchParams.get('edit');

  const { user, token, loading: authLoading } = useAuth();
  const { lang } = useLanguage();

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [body, setBody] = useState('');
  const [categorySlug, setCategorySlug] = useState<CategorySlug>('ai');
  const [articleLang, setArticleLang] = useState<'id' | 'en'>(lang);
  const [tagsInput, setTagsInput] = useState('');
  const [references, setReferences] = useState<string[]>(['']);
  const [previewMode, setPreviewMode] = useState(false);

  const [quotaInfo, setQuotaInfo] = useState<{
    usedLast24h: number;
    dailyLimit: number | null;
    remaining: number | null;
    isAdmin: boolean;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [loadingPost, setLoadingPost] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!token || !user) return;
    fetchMyPosts(token).then((res) => {
      if (res?.quota) setQuotaInfo(res.quota);
    });
  }, [token, user]);

  useEffect(() => {
    if (!editSlug || !token) return;
    let cancelled = false;
    setLoadingPost(true);
    fetchPostBySlug(editSlug, token).then((post) => {
      if (cancelled || !post) {
        setLoadingPost(false);
        return;
      }
      setEditingPostId(post.id || post.article_id);
      setTitle(post.title || '');
      setExcerpt(post.excerpt || '');
      setBody(post.body || post.content || '');
      setCategorySlug(normalizeCategorySlug(post.category, post.category_slug));
      setArticleLang(post.language === 'en' ? 'en' : 'id');
      setTagsInput((post.tags || []).join(', '));
      const refs = post.reference_urls || (post as any).references || [];
      setReferences(refs.length > 0 ? refs : ['']);
      setLoadingPost(false);
    });
    return () => {
      cancelled = true;
    };
  }, [editSlug, token]);

  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const estMinutes = Math.max(1, Math.ceil(wordCount / 185));

  const updateReference = (index: number, value: string) => {
    setReferences((prev) => prev.map((r, i) => (i === index ? value : r)));
  };

  const addReference = () => {
    if (references.length < 10) {
      setReferences((prev) => [...prev, '']);
    }
  };

  const removeReference = (index: number) => {
    if (references.length > 1) {
      setReferences((prev) => prev.filter((_, i) => i !== index));
    }
  };

  const handleSave = async (status: 'PUBLISHED' | 'DRAFT') => {
    if (!token) return;
    setFeedback(null);

    const cleanedRefs = references.map((r) => r.trim()).filter(Boolean);
    if (title.trim().length < 12) {
      setFeedback({
        type: 'error',
        text: lang === 'id' ? 'Judul minimal 12 karakter.' : 'Title must be at least 12 characters.',
      });
      return;
    }
    if (body.trim().length < 300) {
      setFeedback({
        type: 'error',
        text:
          lang === 'id'
            ? `Isi artikel minimal 300 karakter (saat ini ${body.trim().length} karakter).`
            : `Article body must be at least 300 characters (currently ${body.trim().length}).`,
      });
      return;
    }
    if (cleanedRefs.length === 0 || !cleanedRefs.every((r) => /https?:\/\/[^\s]+/i.test(r))) {
      setFeedback({
        type: 'error',
        text:
          lang === 'id'
            ? 'Wajib menyertakan minimal 1 tautan sumber asli berawalan https:// untuk menjaga akurasi fakta.'
            : 'At least 1 verified https:// source URL is required to publish factual content.',
      });
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSubmitting(true);
    const payload = {
      title: title.trim(),
      excerpt: excerpt.trim() || undefined,
      body: body.trim(),
      categorySlug,
      language: articleLang,
      referenceUrls: cleanedRefs,
      tags,
      status,
    };

    const res = editingPostId
      ? await updateCommunityPost(token, editingPostId, payload)
      : await createCommunityPost(token, payload);

    setSubmitting(false);

    if (!res.success || !res.data) {
      setFeedback({
        type: 'error',
        text: res.error || (lang === 'id' ? 'Gagal menyimpan artikel.' : 'Failed to save article.'),
      });
      return;
    }

    setFeedback({
      type: 'success',
      text:
        status === 'PUBLISHED'
          ? lang === 'id'
            ? 'Artikel fakta Anda berhasil dipublikasikan!'
            : 'Your factual article has been published!'
          : lang === 'id'
          ? 'Draft artikel tersimpan di halaman Profil Anda.'
          : 'Draft saved to your Profile.',
    });

    if (status === 'PUBLISHED') {
      router.push(`/posts/${res.data.slug}`);
    } else {
      router.push('/profile');
    }
  };

  if (authLoading || loadingPost) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center text-xs text-charcoal-500">
        {lang === 'id' ? 'Memuat ruang tulis...' : 'Loading editorial studio...'}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-14 text-center space-y-4">
        <h1 className="font-serif text-2xl font-bold text-charcoal-900">
          {lang === 'id' ? 'Masuk untuk Menulis Artikel' : 'Sign In to Write Articles'}
        </h1>
        <p className="text-xs sm:text-sm text-charcoal-600 leading-relaxed">
          {lang === 'id'
            ? 'Setiap kontributor di Y News wajib masuk akun dan menyertakan sumber referensi asli (https://) demi menjaga kualitas berita fakta.'
            : 'Contributors must sign in and cite at least one verified https:// source URL to keep Y News factual.'}
        </p>
        <Link
          href="/login?redirect=/write"
          className="inline-block px-5 py-2.5 bg-charcoal-900 hover:bg-accent text-white rounded text-xs font-semibold transition-colors"
        >
          {lang === 'id' ? 'Masuk / Daftar Akun' : 'Sign In / Register'}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-2 sm:py-4 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal-600 hover:text-charcoal-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Kembali ke Beranda' : 'Back to Feed'}</span>
        </Link>

        <div className="inline-flex items-center bg-[#ECE8E1] p-0.5 rounded border border-[#DED9D2] text-xs">
          <button
            type="button"
            onClick={() => setPreviewMode(false)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded transition-colors ${
              !previewMode ? 'bg-charcoal-900 text-white font-semibold' : 'text-charcoal-600 hover:text-charcoal-900'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Tulis' : 'Write'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded transition-colors ${
              previewMode ? 'bg-charcoal-900 text-white font-semibold' : 'text-charcoal-600 hover:text-charcoal-900'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Pratinjau' : 'Preview'}</span>
          </button>
        </div>
      </div>

      {/* Header */}
      <div className="border-b border-[#E8E5DF] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-charcoal-900">
            {editingPostId
              ? lang === 'id'
                ? 'Edit Artikel'
                : 'Edit Article'
              : lang === 'id'
              ? 'Tulis Artikel Fakta Baru'
              : 'Write a Factual Article'}
          </h1>
          <p className="text-xs sm:text-sm text-charcoal-600 mt-1">
            {lang === 'id'
              ? 'Semua artikel komunitas wajib menyertakan minimal 1 tautan sumber terverifikasi (https://).'
              : 'Every community dispatch requires at least 1 verified https:// source URL.'}
          </p>
        </div>

        {quotaInfo && (
          <div className="text-xs font-mono px-3 py-1.5 bg-[#FAF8F5] border border-[#E8E5DF] rounded text-charcoal-700 shrink-0">
            {quotaInfo.isAdmin
              ? lang === 'id'
                ? 'Peran: Admin (Tanpa Batas)'
                : 'Role: Admin (Unlimited)'
              : lang === 'id'
              ? `Kuota publikasi 24 jam: ${quotaInfo.remaining}/${quotaInfo.dailyLimit} tersisa`
              : `24h publish quota: ${quotaInfo.remaining}/${quotaInfo.dailyLimit} left`}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-md text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {previewMode ? (
        <article className="border border-[#E8E5DF] bg-white p-6 sm:p-10 rounded-md shadow-sm space-y-5">
          <span className="text-xs font-semibold text-accent uppercase tracking-wide">
            {CATEGORY_LIST.find((c) => c.slug === categorySlug)?.[articleLang === 'id' ? 'idLabel' : 'enLabel']}
          </span>
          <h2 className="font-serif text-2xl sm:text-4xl font-bold text-charcoal-900 leading-tight">
            {title || (lang === 'id' ? '(Judul belum diisi)' : '(Untitled article)')}
          </h2>
          {excerpt && <p className="text-charcoal-600 italic text-base leading-relaxed">{excerpt}</p>}
          <div className="text-xs text-charcoal-500 pb-4 border-b border-[#F0ECE6]">
            {user.displayName || user.username} • {estMinutes} {lang === 'id' ? 'menit baca' : 'min read'} •{' '}
            {wordCount} {lang === 'id' ? 'kata' : 'words'}
          </div>
          <div className="space-y-4 font-serif text-[17px] leading-[1.85] text-charcoal-800">
            {(body || '').split(/\n\n+/).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
          {references.some((r) => r.trim()) && (
            <div className="pt-4 border-t border-[#E8E5DF] text-xs space-y-1.5">
              <p className="font-bold text-charcoal-900">
                {lang === 'id' ? 'Sumber & Referensi:' : 'Sources & References:'}
              </p>
              {references
                .filter((r) => r.trim())
                .map((r, i) => (
                  <p key={i} className="text-charcoal-700 break-all">
                    [{i + 1}] {r}
                  </p>
                ))}
            </div>
          )}
        </article>
      ) : (
        <div className="border border-[#E8E5DF] bg-white p-5 sm:p-7 rounded-md shadow-sm space-y-5">
          {/* Topic & Language Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="post-category" className="block text-xs font-semibold text-charcoal-700 mb-1.5">
                {lang === 'id' ? 'Topik (8 Kategori)' : 'Topic (8 Categories)'}
              </label>
              <select
                id="post-category"
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value as CategorySlug)}
                className="w-full px-3 py-2.5 border border-[#DED9D2] rounded text-sm text-charcoal-900 bg-white focus:outline-none focus:border-charcoal-900"
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {lang === 'id' ? cat.idLabel : cat.enLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="post-language" className="block text-xs font-semibold text-charcoal-700 mb-1.5">
                {lang === 'id' ? 'Bahasa Artikel' : 'Article Language'}
              </label>
              <select
                id="post-language"
                value={articleLang}
                onChange={(e) => setArticleLang(e.target.value as 'id' | 'en')}
                className="w-full px-3 py-2.5 border border-[#DED9D2] rounded text-sm text-charcoal-900 bg-white focus:outline-none focus:border-charcoal-900"
              >
                <option value="id">Bahasa Indonesia (ID)</option>
                <option value="en">English (EN)</option>
              </select>
            </div>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="post-title" className="block text-xs font-semibold text-charcoal-700 mb-1.5">
              {lang === 'id' ? 'Judul Artikel' : 'Article Title'} *
            </label>
            <input
              id="post-title"
              type="text"
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Contoh: Kemajuan Baterai Solid-State untuk Kendaraan Listrik di 2026'
                  : 'Example: Solid-State Battery Milestones for Electric Vehicles in 2026'
              }
              className="w-full px-3.5 py-2.5 border border-[#DED9D2] rounded text-base font-serif font-semibold text-charcoal-900 focus:outline-none focus:border-charcoal-900"
            />
            <p className="text-[11px] text-charcoal-500 mt-1">{title.length}/180</p>
          </div>

          {/* Excerpt */}
          <div>
            <label htmlFor="post-excerpt" className="block text-xs font-semibold text-charcoal-700 mb-1.5">
              {lang === 'id' ? 'Ringkasan Singkat (Opsional)' : 'Short Summary (Optional)'}
            </label>
            <input
              id="post-excerpt"
              type="text"
              maxLength={320}
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Otomatis diambil dari paragraf pertama jika dikosongkan...'
                  : 'Automatically extracted from the opening paragraph if left blank...'
              }
              className="w-full px-3.5 py-2 border border-[#DED9D2] rounded text-sm text-charcoal-900 focus:outline-none focus:border-charcoal-900"
            />
          </div>

          {/* Body */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="post-body" className="text-xs font-semibold text-charcoal-700">
                {lang === 'id' ? 'Isi Artikel Fakta (Pisahkan paragraf dengan baris kosong)' : 'Article Body (Separate paragraphs with blank lines)'} *
              </label>
              <span className="text-[11px] font-mono text-charcoal-500">
                {body.trim().length} {lang === 'id' ? 'karakter' : 'chars'} • {wordCount}{' '}
                {lang === 'id' ? 'kata' : 'words'} (~{estMinutes}m)
              </span>
            </div>
            <textarea
              id="post-body"
              rows={12}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Tulis laporan atau ulasan faktual secara lengkap dan jelas (minimal 300 karakter)...'
                  : 'Write a clear, well-sourced factual article (minimum 300 characters)...'
              }
              className="w-full px-3.5 py-3 border border-[#DED9D2] rounded text-sm leading-relaxed text-charcoal-900 focus:outline-none focus:border-charcoal-900"
            />
          </div>

          {/* Verified Sources Repeater */}
          <div className="p-4 rounded-md bg-[#FAF8F5] border border-[#E8E5DF] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-charcoal-900 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-accent" />
                <span>
                  {lang === 'id' ? 'Sumber & Referensi Asli (Wajib min. 1 URL https://)' : 'Verified Sources & References (Min. 1 https:// URL)'} *
                </span>
              </label>
              {references.length < 10 && (
                <button
                  type="button"
                  onClick={addReference}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#DED9D2] hover:bg-[#F2EFE9] rounded text-charcoal-800 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{lang === 'id' ? 'Tambah Sumber' : 'Add Source'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {references.map((refVal, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={refVal}
                    onChange={(e) => updateReference(idx, e.target.value)}
                    placeholder="Contoh: Nature (2026) — Judul Studi. https://www.nature.com/..."
                    className="flex-1 px-3 py-2 bg-white border border-[#DED9D2] rounded text-xs font-mono text-charcoal-900 focus:outline-none focus:border-charcoal-900"
                  />
                  {references.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeReference(idx)}
                      aria-label="Remove source"
                      className="p-2 text-charcoal-500 hover:text-red-700 border border-[#DED9D2] bg-white rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Tags */}
          <div>
            <label htmlFor="post-tags" className="block text-xs font-semibold text-charcoal-700 mb-1.5">
              {lang === 'id' ? 'Tag (pisahkan dengan koma, maks. 6)' : 'Tags (comma-separated, max 6)'}
            </label>
            <input
              id="post-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="energi-terbarukan, baterai, teknologi"
              className="w-full px-3.5 py-2 border border-[#DED9D2] rounded text-xs font-mono text-charcoal-900 focus:outline-none focus:border-charcoal-900"
            />
          </div>

          {/* Submit Bar */}
          <div className="pt-4 border-t border-[#F0ECE6] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave('DRAFT')}
              className="px-4 py-2.5 min-h-[42px] border border-[#DED9D2] bg-white hover:bg-[#F5F3EF] text-charcoal-800 rounded text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {lang === 'id' ? 'Simpan sebagai Draft' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave('PUBLISHED')}
              className="px-6 py-2.5 min-h-[42px] bg-charcoal-900 hover:bg-accent text-white rounded text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submitting
                ? lang === 'id'
                  ? 'Mempublikasikan...'
                  : 'Publishing...'
                : editingPostId
                ? lang === 'id'
                  ? 'Simpan & Publikasikan'
                  : 'Save & Publish'
                : lang === 'id'
                ? 'Publikasikan Artikel'
                : 'Publish Article'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WritePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto py-16 text-center text-xs text-charcoal-500">
          Memuat ruang tulis...
        </div>
      }
    >
      <WriteComposerContent />
    </Suspense>
  );
}
