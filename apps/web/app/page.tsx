'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { Article } from '@fedsocial/shared-types';
import { fetchFeedPosts } from '@/lib/api-client';
import { runFeedRecSysPipeline, RankedArticle } from '@/modules/recsys';
import { ArticleCard } from '@/components/ArticleCard';
import { useLanguage } from '@/lib/language-context';
import { useAuth } from '@/lib/auth-context';

const PAGE_SIZE = 24;

function generatePageNumbers(current: number, total: number): number[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: number[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push(-1);
  for (let i = start; i <= end; i++) {
    pages.push(i);
  }
  if (end < total - 1) pages.push(-1);
  pages.push(total);

  return pages;
}

function FeedContent() {
  const searchParams = useSearchParams();
  const categoryParam = searchParams.get('category') || 'all';

  const { lang, t } = useLanguage();
  const { user, token } = useAuth();
  const [activeTab, setActiveTab] = useState<'for-you' | 'latest' | 'news' | 'community'>('for-you');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedQuery, setAppliedQuery] = useState<string>('');
  const [articles, setArticles] = useState<(Article | RankedArticle)[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  useEffect(() => {
    setCurrentPage(1);
  }, [categoryParam, activeTab, langFilter, appliedQuery]);

  useEffect(() => {
    let isCancelled = false;

    async function loadFeed() {
      setLoading(true);
      const targetLang = langFilter === 'all' ? undefined : langFilter;
      const cat = categoryParam === 'all' ? undefined : categoryParam;
      const sourceFilter =
        activeTab === 'news' ? 'news' : activeTab === 'community' ? 'community' : undefined;

      const res = await fetchFeedPosts(
        cat,
        currentPage,
        PAGE_SIZE,
        targetLang,
        sourceFilter,
        appliedQuery || undefined
      );
      if (isCancelled) return;

      if (activeTab === 'for-you' && !appliedQuery && res.posts.length > 0) {
        try {
          const ranked = await runFeedRecSysPipeline({
            candidates: res.posts,
            user: user ? { id: user.id, email: user.email } : null,
            token,
            categoryFilter: cat,
            languageFilter: targetLang,
          });
          if (!isCancelled) {
            setArticles(ranked);
          }
        } catch {
          if (!isCancelled) setArticles(res.posts);
        }
      } else {
        setArticles(res.posts);
      }

      if (!isCancelled) {
        setTotalCount(res.pagination.total);
        setTotalPages(Math.max(1, res.pagination.totalPages));
        setLoading(false);
      }
    }

    loadFeed();

    return () => {
      isCancelled = true;
    };
  }, [activeTab, categoryParam, langFilter, appliedQuery, currentPage, user, token]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
  };

  const goToPage = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      {/* Clean Editorial Header */}
      <div className="pb-4 border-b border-[#E8E5DF]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-4xl font-bold text-charcoal-900 leading-tight">
              {t('hero_title')}
            </h1>
            <p className="text-charcoal-600 text-sm mt-2 max-w-2xl leading-relaxed">
              {t('hero_desc')}
            </p>
          </div>

          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} className="w-full md:w-72 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={lang === 'id' ? 'Cari berita atau topik...' : 'Search articles or topics...'}
                aria-label={lang === 'id' ? 'Cari artikel' : 'Search articles'}
                className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-[#DED9D2] rounded-md text-charcoal-900 placeholder:text-charcoal-400 focus:outline-none focus:border-charcoal-900"
              />
              {(searchInput || appliedQuery) && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-charcoal-400 hover:text-charcoal-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Feed Tabs & Language Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-5 pt-4 border-t border-[#F0ECE6]">
          <div className="flex items-center gap-1 bg-[#ECE8E1] p-1 rounded-md border border-[#DED9D2] overflow-x-auto w-full sm:w-auto">
            {[
              { key: 'for-you' as const, label: t('tab_for_you') },
              { key: 'latest' as const, label: t('tab_latest') },
              { key: 'news' as const, label: t('tab_live_news') },
              { key: 'community' as const, label: t('tab_community') },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 sm:py-1.5 text-xs rounded whitespace-nowrap transition-colors shrink-0 ${
                  activeTab === tab.key
                    ? 'bg-charcoal-900 text-white font-semibold shadow-sm'
                    : 'text-charcoal-600 hover:text-charcoal-900 font-medium hover:bg-[#E2DDD5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 text-xs bg-[#ECE8E1] p-1 rounded-md border border-[#DED9D2] w-full sm:w-auto shrink-0">
            {[
              { key: 'all', label: t('filter_lang_all') },
              { key: 'id', label: t('filter_lang_id') },
              { key: 'en', label: t('filter_lang_en') },
            ].map((lf) => (
              <button
                key={lf.key}
                onClick={() => setLangFilter(lf.key)}
                className={`px-3 py-1.5 sm:py-1 rounded text-xs transition-colors ${
                  langFilter === lf.key
                    ? 'bg-charcoal-900 text-white font-semibold shadow-sm'
                    : 'text-charcoal-600 hover:text-charcoal-900 font-medium hover:bg-[#E2DDD5]'
                }`}
              >
                {lf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Search Indicator */}
      {appliedQuery && (
        <div className="flex items-center justify-between text-xs text-charcoal-600 bg-[#FAF8F5] border border-[#E8E5DF] px-4 py-2.5 rounded-md">
          <span>
            {lang === 'id' ? 'Hasil pencarian untuk' : 'Search results for'}{' '}
            <strong className="text-charcoal-900">&ldquo;{appliedQuery}&rdquo;</strong> ({totalCount})
          </span>
          <button onClick={clearSearch} className="text-accent font-semibold hover:underline">
            {lang === 'id' ? 'Reset' : 'Clear'}
          </button>
        </div>
      )}

      {/* Loading Skeleton or Article Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 pt-1">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="border border-[#E8E5DF] p-5 sm:p-6 rounded-md space-y-3 bg-white animate-pulse">
              <div className="h-3 bg-stone-200 rounded w-1/4"></div>
              <div className="h-6 bg-stone-200 rounded w-3/4"></div>
              <div className="h-16 bg-stone-100 rounded w-full"></div>
              <div className="h-3 bg-stone-100 rounded w-1/3"></div>
            </div>
          ))}
        </div>
      ) : articles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 pt-1">
          {articles.map((article, idx) => (
            <ArticleCard
              key={article.id || `${article.slug}-${idx}`}
              article={article}
              featured={idx === 0 && currentPage === 1 && categoryParam === 'all' && !appliedQuery}
            />
          ))}
        </div>
      ) : (
        <div className="py-16 text-center border border-dashed border-[#DED9D2] rounded-md bg-white p-6">
          <h3 className="font-serif text-xl font-bold text-charcoal-800">
            {t('empty_title')}
          </h3>
          <p className="text-charcoal-500 text-xs mt-2 max-w-sm mx-auto">
            {t('empty_desc')}
          </p>
        </div>
      )}

      {/* Numbered Pagination */}
      {!loading && articles.length > 0 && totalPages > 1 && (
        <div className="pt-6 pb-4 border-t border-[#E8E5DF] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-charcoal-600">
            {lang === 'id' ? 'Menampilkan' : 'Showing'}{' '}
            <strong className="text-charcoal-900">
              {((currentPage - 1) * PAGE_SIZE + 1).toLocaleString()}–
              {Math.min(currentPage * PAGE_SIZE, totalCount).toLocaleString()}
            </strong>{' '}
            {lang === 'id' ? 'dari' : 'of'}{' '}
            <strong className="text-charcoal-900">{totalCount.toLocaleString()}</strong>{' '}
            {lang === 'id' ? 'artikel' : 'articles'}
          </div>

          <div className="flex items-center space-x-1 sm:space-x-1.5 flex-wrap justify-center">
            <button
              onClick={() => goToPage(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 min-h-[36px] border border-[#DED9D2] bg-white rounded text-xs font-medium text-charcoal-700 hover:bg-[#F2EFE9] disabled:opacity-40 disabled:hover:bg-white transition-colors"
              aria-label={lang === 'id' ? 'Halaman sebelumnya' : 'Previous page'}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'id' ? 'Sebelumnya' : 'Previous'}</span>
            </button>

            {generatePageNumbers(currentPage, totalPages).map((p, idx) =>
              p === -1 ? (
                <span key={`ellipsis-${idx}`} className="px-1 text-xs text-charcoal-400">
                  ...
                </span>
              ) : (
                <button
                  key={p}
                  onClick={() => goToPage(p)}
                  className={`min-w-[34px] h-9 px-2 rounded text-xs font-mono transition-colors ${
                    currentPage === p
                      ? 'bg-charcoal-900 text-white font-bold shadow-sm'
                      : 'border border-[#DED9D2] bg-white hover:bg-[#F2EFE9] text-charcoal-700'
                  }`}
                >
                  {p}
                </button>
              )
            )}

            <button
              onClick={() => goToPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 min-h-[36px] border border-[#DED9D2] bg-white rounded text-xs font-medium text-charcoal-700 hover:bg-[#F2EFE9] disabled:opacity-40 disabled:hover:bg-white transition-colors"
              aria-label={lang === 'id' ? 'Halaman selanjutnya' : 'Next page'}
            >
              <span className="hidden sm:inline">{lang === 'id' ? 'Selanjutnya' : 'Next'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 text-center text-charcoal-500 text-xs">
          Memuat katalog artikel...
        </div>
      }
    >
      <FeedContent />
    </Suspense>
  );
}
