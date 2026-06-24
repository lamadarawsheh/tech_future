'use client';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getFeaturedPost,
  getRecentPosts,
  getTotalPostsCount,
  getPopularTags,
  getTrendingPostsByTime,
  TrendingTimeFilter,
} from '../services/sanity';
import { ArticleCard } from '../components/ArticleCard';
import { HeroSkeleton, ArticleCardSkeleton } from '../components/Skeleton';
import { AuthModal } from '../components/AuthModal';
import Link from 'next/link';
import { BlogPost, getSlug } from '../types';
import { format } from 'date-fns';
import { useStore } from '../store';
import { useAuth } from '../contexts/AuthContext';

const POSTS_PER_PAGE = 6;

export const Home: React.FC = () => {
  const [featuredPost, setFeaturedPost] = useState<BlogPost | null>(null);
  const [recentPosts, setRecentPosts] = useState<BlogPost[]>([]);
  const [popularTags, setPopularTags] = useState<
    { tag: string; count: number }[]
  >([]);
  const [trendingPosts, setTrendingPosts] = useState<BlogPost[]>([]);
  const [trendingFilter, setTrendingFilter] =
    useState<TrendingTimeFilter>('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingTrending, setLoadingTrending] = useState(false);
  const [totalPosts, setTotalPosts] = useState(0);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const { user, subscriber } = useAuth();
  const isAuthenticated = !!user && !!subscriber;
  const { toggleAiModal } = useStore();
  const { t, i18n } = useTranslation();

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      const lang = i18n.language;
      try {
        // Fetch all data in parallel
        const results = await Promise.allSettled([
          getFeaturedPost(lang),
          getRecentPosts(POSTS_PER_PAGE + 1, 0, lang),
          getTotalPostsCount(lang),
          getPopularTags(8, lang),
          getTrendingPostsByTime('all', 4, lang),
        ]);

        // Process results and log specific errors
        const [featured, recent, total, tags, trending] = results.map((res, i) => {
          if (res.status === 'rejected') {
            const names = ['featured', 'recent', 'totalCount', 'popularTags', 'trending'];
            console.warn(`Home: Failed to fetch ${names[i]}.`, res.reason);
            return null;
          }
          return res.value;
        });

        let finalFeatured = featured as BlogPost | null;
        let finalRecent = (recent as BlogPost[]) || [];

        if (finalFeatured) {
          finalRecent = finalRecent.filter(p => p._id !== finalFeatured?._id).slice(0, POSTS_PER_PAGE);
        } else if (finalRecent.length > 0) {
          finalFeatured = finalRecent[0];
          finalRecent = finalRecent.slice(1, POSTS_PER_PAGE + 1);
        }

        setFeaturedPost(finalFeatured);
        setRecentPosts(finalRecent);
        setTrendingPosts((trending as BlogPost[]) || []);
        setTotalPosts((total as number) || 0);
        setPopularTags((tags as { tag: string; count: number }[]) || []);
      } catch (error: any) {
        if (error.message?.includes('Failed to fetch')) {
          console.warn('Home Load Error: Could not reach Sanity API. Check your connection or CORS settings in the Sanity dashboard.');
        } else {
          console.error('Home loadData error:', error);
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [i18n.language]);

  // Fetch trending posts when filter changes
  useEffect(() => {
    const fetchTrending = async () => {
      setLoadingTrending(true);
      const lang = i18n.language;
      try {
        const trending = await getTrendingPostsByTime(trendingFilter, 4, lang);

        setTrendingPosts(trending);
      } catch (error) {
        console.error('fetchTrending error:', error);
      }
      setLoadingTrending(false);
    };
    fetchTrending();
  }, [trendingFilter, i18n.language]);

  const loadMorePosts = async () => {
    setLoadingMore(true);
    const lang = i18n.language;
    try {
      // Offset should account for the featured post plus existing recent posts
      const currentOffset = recentPosts.length + (featuredPost ? 1 : 0);
      const morePosts = await getRecentPosts(POSTS_PER_PAGE, currentOffset, lang);
      setRecentPosts((prev) => [...prev, ...morePosts]);
    } catch (error) {
      console.error('loadMorePosts error:', error);
    }
    setLoadingMore(false);
  };

  const hasMorePosts = (recentPosts.length + (featuredPost ? 1 : 0)) < totalPosts;

  if (loading) {
    return (
      <>
        <HeroSkeleton />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
          <div className="lg:col-span-8 flex flex-col gap-12">
            <div className="flex flex-col gap-10">
              {[1, 2, 3].map((i) => (
                <ArticleCardSkeleton key={i} />
              ))}
            </div>
          </div>
          <div className="lg:col-span-4 hidden lg:block">
            <div className="h-64 bg-slate-100 dark:bg-slate-800/50 rounded-3xl animate-pulse mb-8"></div>
            <div className="h-48 bg-slate-100 dark:bg-slate-800/50 rounded-3xl animate-pulse"></div>
          </div>
        </div>
      </>
    );
  }

  // Fallback UI if no data is present yet
  if (!featuredPost && recentPosts.length === 0) {
    return (
      <div className="p-10 text-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-3xl">
        <h2 className="text-2xl font-bold mb-2 text-slate-900 dark:text-white">
          {t('home.connectionEstablished')}
        </h2>
        <p className="text-slate-500">
          {t('home.noContent')}
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Hero Section */}
      {featuredPost && (
        <section className="mb-16 rounded-3xl overflow-hidden relative group shadow-lg dark:shadow-none ring-1 ring-slate-200/50 dark:ring-white/5">
          {/* Main Clickable Area */}
          <Link
            href={`/article/${getSlug(featuredPost.slug)}`}
            className="absolute inset-0 z-30"
            aria-label={featuredPost.title}
          />
          {/* Image */}
          <div
            className="w-full aspect-[16/9] sm:aspect-[2/1] lg:aspect-[21/9] bg-cover bg-center transition-transform duration-1000 ease-out group-hover:scale-105"
            style={{ backgroundImage: `url('${featuredPost.image}')` }}
          ></div>
          {/* Overlay */}
          <div className="absolute inset-0 z-10 bg-gradient-to-t from-black/95 via-black/60 to-black/10 backdrop-blur-[2px]"></div>
          {/* Extra blur layer at the bottom for text legibility */}
          <div className="absolute bottom-0 left-0 right-0 h-2/3 z-[11] bg-gradient-to-t from-black/80 to-transparent backdrop-blur-sm"></div>

          {/* Content — well padded so never clips rounded corners */}
          <div className="absolute inset-0 z-20 flex flex-col justify-end p-6 sm:p-10 lg:p-12">
            <div className="max-w-3xl space-y-3 sm:space-y-4">
              {/* Tags row */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white bg-primary rounded">
                  {t('home.featuredStory')}
                </span>
                <div className="flex items-center gap-1.5 text-slate-200 text-[11px] sm:text-xs bg-black/30 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
                  <span className="material-symbols-outlined text-[13px]">schedule</span>
                  <span>{featuredPost.readingTime || 5} {t('home.minRead')}</span>
                </div>
              </div>

              {/* Title — strictly capped at 2 lines */}
              <h1 className="text-lg sm:text-2xl lg:text-3xl font-bold text-white leading-tight tracking-tight font-display line-clamp-2">
                {featuredPost.title}
              </h1>

              {/* Excerpt — 1 line on tablet+, hidden on mobile */}
              <p className="hidden sm:block text-slate-200/90 text-xs sm:text-sm font-medium max-w-xl leading-relaxed line-clamp-1">
                {featuredPost.excerpt}
              </p>

              {/* CTA Button */}
              <div className="pt-1">
                <div
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-slate-900 rounded-full font-bold text-xs sm:text-sm group-hover:bg-primary group-hover:text-white transition-all shadow-lg pointer-events-none"
                >
                  {t('home.readFullArticle')}
                  <span className={`material-symbols-outlined text-[16px] ${i18n.language === 'ar' ? 'rotate-180' : ''}`}>
                    arrow_forward
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
        <div className="lg:col-span-8 flex flex-col gap-12">
          <div className="flex items-end justify-between border-b border-border-light dark:border-border-dark pb-6">
            <div className="space-y-1">
              <h2 className="text-3xl font-bold text-slate-900 dark:text-white font-display">
                {t('home.latestThoughts')}
              </h2>
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                {t('home.insights')}
              </p>
            </div>
            <div className="flex gap-2 bg-slate-100 dark:bg-surface-dark p-1 rounded-lg">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-md transition-colors ${viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-700 text-primary shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  grid_view
                </span>
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-md transition-colors ${viewMode === 'list'
                  ? 'bg-white dark:bg-slate-700 text-primary shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  view_list
                </span>
              </button>
            </div>
          </div>

          {/* AI Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-indigo-100 dark:border-slate-700 bg-indigo-50/50 dark:bg-slate-800/30 p-5 shadow-sm">
            <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-primary/10 to-secondary/10 blur-2xl"></div>
            <div className="relative flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex items-center gap-4 text-center sm:text-left">
                <div className="relative flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-white dark:bg-slate-700 text-primary shadow-sm ring-1 ring-slate-200 dark:ring-slate-600">
                  <span className="material-symbols-outlined">smart_toy</span>
                  <span className="absolute -right-1 -top-1 flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-500 opacity-75"></span>
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-indigo-500 ring-2 ring-white dark:ring-slate-900"></span>
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {t('home.aiContentGuide')}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('home.aiDescription')}
                  </p>
                </div>
              </div>
              <button
                onClick={toggleAiModal}
                className="group flex items-center gap-2 rounded-full bg-white dark:bg-slate-700 px-5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 shadow-sm ring-1 ring-slate-200 dark:ring-slate-600 transition-all hover:text-primary dark:hover:text-primary hover:shadow-md active:scale-95"
              >
                <span>{t('home.askAssistant')}</span>
                <span className="material-symbols-outlined text-[18px] transition-transform group-hover:translate-x-1">
                  chat
                </span>
              </button>
            </div>
          </div>

          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-6'
                : 'flex flex-col gap-10'
            }
          >
            {recentPosts.map((post) => (
              <ArticleCard key={post._id} post={post} variant={viewMode} />
            ))}
          </div>

          {hasMorePosts && (
            <div className="flex justify-center mt-6">
              <button
                onClick={loadMorePosts}
                disabled={loadingMore}
                className="flex items-center gap-3 px-10 py-4 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark hover:border-primary dark:hover:border-primary text-slate-900 dark:text-white hover:text-primary dark:hover:text-primary font-bold shadow-sm hover:shadow-lg transition-all active:scale-95 group disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loadingMore ? (
                  <>
                    <span className="animate-spin">⏳</span>
                    {t('home.loading')}
                  </>
                ) : (
                  <>
                    {t('home.loadMore')}
                    <span className="material-symbols-outlined group-hover:rotate-180 transition-transform duration-500">
                      refresh
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {!hasMorePosts && recentPosts.length > 0 && (
            <p className="text-center text-slate-500 dark:text-slate-400 mt-6">
              {t('home.endOfContent')}
            </p>
          )}
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-4 flex flex-col gap-10">
          {/* Newsletter Widget */}
          <div className="bg-gradient-to-br from-indigo-50 to-white dark:from-slate-800 dark:to-surface-dark p-8 rounded-3xl border border-indigo-100 dark:border-slate-700 shadow-soft">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 rounded-lg text-primary">
                <span className="material-symbols-outlined">mail</span>
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white font-display">
                {t('home.newsletter')}
              </h3>
            </div>
            {isAuthenticated ? (
              <div className="text-center py-4">
                <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                  <span className="material-symbols-outlined text-green-500 text-2xl">
                    check_circle
                  </span>
                </div>
                <p className="text-sm font-medium text-green-700 dark:text-green-400 mb-2">
                  {t('home.subscribed')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('home.signedInAs', { email: user?.email })}
                </p>
              </div>
            ) : (
              <>
                <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
                  {t('home.newsletterDescription')}
                </p>
                <button
                  onClick={() => setShowAuthModal(true)}
                  className="w-full rounded-xl bg-primary py-3.5 text-sm font-bold text-white hover:bg-primary-dark transition-colors shadow-lg shadow-primary/30 flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    magic_button
                  </span>
                  {t('home.joinReaders')}
                </button>
              </>
            )}
          </div>

          {/* Popular Tags */}
          <div className="bg-white dark:bg-transparent p-6 rounded-3xl border border-slate-100 dark:border-none shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2 mb-6 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="material-symbols-outlined text-primary">
                label
              </span>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                {t('home.popularTags')}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {popularTags.length > 0 ? (
                popularTags.map(({ tag, count }) => (
                  <Link
                    key={tag}
                    href={`/search?tag=${tag}`}
                    className="group px-4 py-2 rounded-full bg-slate-50 dark:bg-surface-dark hover:bg-primary hover:text-white text-slate-600 dark:text-slate-300 text-sm font-semibold transition-all border border-slate-200 dark:border-slate-800 hover:border-primary flex items-center gap-2"
                  >
                    {tag}
                    <span className="text-xs text-slate-400 group-hover:text-white/70">
                      {count}
                    </span>
                  </Link>
                ))
              ) : (
                <p className="text-sm text-slate-400">{t('home.noTags')}</p>
              )}
            </div>
          </div>

          {/* Trending */}
          <div>
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-border-light dark:border-border-dark">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">
                  trending_up
                </span>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                  {t('home.trendingNow')}
                </h3>
              </div>
            </div>

            {/* Time Filter Tabs */}
            <div className="flex flex-wrap gap-1 mb-6 p-1 bg-slate-100 dark:bg-slate-800/50 rounded-lg">
              {[
                { key: 'today', label: t('home.timeFilter.today') },
                { key: 'week', label: t('home.timeFilter.week') },
                { key: 'month', label: t('home.timeFilter.month') },
                { key: 'all', label: t('home.timeFilter.all') },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setTrendingFilter(key as TrendingTimeFilter)}
                  className={`flex-1 px-2 py-1.5 text-xs font-semibold rounded-md transition-all ${trendingFilter === key
                    ? 'bg-white dark:bg-slate-700 text-primary shadow-sm'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-5">
              {loadingTrending ? (
                // Loading skeleton
                [...Array(4)].map((_, i) => (
                  <div key={i} className="flex gap-4 items-start animate-pulse">
                    <div className="w-8 h-8 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-full" />
                      <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-2/3" />
                    </div>
                  </div>
                ))
              ) : trendingPosts.length > 0 ? (
                trendingPosts.map((post: BlogPost, index: number) => (
                  <Link
                    key={post._id}
                    href={`/article/${getSlug(post.slug)}`}
                    className="group flex gap-4 items-start"
                  >
                    <span className="text-2xl font-black text-slate-200 dark:text-slate-700 group-hover:text-primary transition-colors font-display w-8 flex-shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors leading-snug line-clamp-2">
                        {post.title}
                      </h4>
                      <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-500">
                        <span>
                          {post.publishedDate
                            ? format(new Date(post.publishedDate), 'MMM d')
                            : ''}
                        </span>
                        <span>•</span>
                        <span>{post.readingTime || 5} {t('home.minRead')}</span>
                        <span>•</span>
                        <span className="flex items-center gap-0.5">
                          <span className="material-symbols-outlined text-[12px]">
                            visibility
                          </span>
                          {post.viewCount || 0}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))
              ) : (
                <p className="text-sm text-slate-400 text-center py-4">
                  {t('home.noTrending')}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Auth Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
      />
    </>
  );
};
