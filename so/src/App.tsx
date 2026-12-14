import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { CinemaPhoto, NavTab, Profile } from './types';
import { Navigation } from './components/Navigation';
import { FeedView } from './components/FeedView';
import { SearchView } from './components/SearchView';
import { AddView } from './components/AddView';
import { GalleryView } from './components/GalleryView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { PostPageView } from './components/PostPageView';
import { CollectionView } from './components/CollectionView';
import { CinemaModal } from './components/CinemaModal';
import { AuthView } from './components/AuthView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AdminView } from './components/AdminView';
import { LandingView } from './components/LandingView';
import { WinterWelcomeModal } from './components/WinterDecorations';
import { OnlineStatusContext } from './components/OnlineStatusAvatar';
import { syncAndNotifyAchievements } from './lib/achievements';
import { fetchUnreadNotificationsCount } from './lib/notifications';
import { formatBanPeriod } from './lib/utils';
import {
  areWinterDecorationsAvailable,
  WINTER_UPDATE_VERSION,
} from './lib/winterDecorations';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('StartOrigin recovered from render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white text-[#0A0A0A] flex flex-col items-center justify-center px-4 text-center space-y-4">
          <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="text-xs text-[#737373] max-w-xs">
            Please tap below to restore the view.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 transition-colors"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface RouteEntry {
  tab: NavTab;
  postId?: string;
  collectionId?: string;
  profileUserId?: string;
}

interface CinemaState {
  items: CinemaPhoto[];
  index: number;
}

const DEFAULT_TAB_STORAGE_PREFIX = 'startorigin:default-tab:';
const DEFAULT_TAB_VALUES: NavTab[] = ['add', 'feed', 'search', 'gallery', 'profile'];
const THEME_STORAGE_PREFIX = 'startorigin:theme:';
const WINTER_WELCOME_STORAGE_PREFIX = 'startorigin:winter-welcome:';
type ThemeMode = 'light' | 'dark';

function isDefaultTab(value: string | null): value is NavTab {
  return DEFAULT_TAB_VALUES.some((tab) => tab === value);
}

function getWinterWelcomeStorageKey(visitorId: string): string {
  return `${WINTER_WELCOME_STORAGE_PREFIX}${WINTER_UPDATE_VERSION}:${visitorId}`;
}

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const adminPath = `${basePath === '/' ? '' : basePath}/admin`;
  const isAppRoot = pathname === basePath;
  const hasAdminParam = new URLSearchParams(window.location.search).has('admin');
  return pathname === adminPath || (isAppRoot && hasAdminParam);
}

function hasDeepLinkParam(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return Boolean(
    params.get('photo') || params.get('collection') || params.get('user')
  );
}

function getInitialRouteStack(): RouteEntry[] {
  if (typeof window === 'undefined') return [{ tab: 'add' }];
  const params = new URLSearchParams(window.location.search);
  const photoParam = params.get('photo');
  if (photoParam) {
    return [{ tab: 'feed' }, { tab: 'feed', postId: photoParam }];
  }
  const colParam = params.get('collection');
  if (colParam) {
    return [{ tab: 'feed' }, { tab: 'feed', collectionId: colParam }];
  }
  const userParam = params.get('user');
  if (userParam) {
    return [{ tab: 'feed' }, { tab: 'feed', profileUserId: userParam }];
  }
  return [{ tab: 'add' }];
}

function syncUrlForRoute(entry: RouteEntry) {
  if (typeof window === 'undefined' || isAdminPath()) return;
  const url = new URL(window.location.href);
  url.searchParams.delete('photo');
  url.searchParams.delete('collection');
  url.searchParams.delete('user');
  if (entry.postId) {
    url.searchParams.set('photo', entry.postId);
  } else if (entry.collectionId) {
    url.searchParams.set('collection', entry.collectionId);
  } else if (entry.profileUserId) {
    url.searchParams.set('user', entry.profileUserId);
  }
  window.history.replaceState({}, '', url.pathname + url.search);
}

function getBanNotice(profile: Profile | null): string | null {
  if (!profile?.banned_until) return null;
  const bannedUntil = new Date(profile.banned_until);
  if (!Number.isFinite(bannedUntil.getTime()) || bannedUntil.getTime() <= Date.now()) {
    return null;
  }

  const period = formatBanPeriod(new Date(), bannedUntil);
  const until = bannedUntil.toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const reason = profile.ban_reason?.trim() || 'No reason provided';
  return `You are banned for ${period} (until ${until}) for the reason: ${reason}.`;
}

function AppContent() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(isAdminPath);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [browseAsGuest, setBrowseAsGuest] = useState<boolean>(hasDeepLinkParam);
  const [currentUserProfile, setCurrentUserProfile] = useState<Profile | null>(null);
  const [routeStack, setRouteStack] = useState<RouteEntry[]>(getInitialRouteStack);
  const [defaultTab, setDefaultTab] = useState<NavTab>('add');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [cinemaState, setCinemaState] = useState<CinemaState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'signup'>('signin');
  const [winterWelcomeOpen, setWinterWelcomeOpen] = useState(false);
  const [winterWelcomePending, setWinterWelcomePending] = useState(false);
  const [winterDecorationsRequest, setWinterDecorationsRequest] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const prevUserIdRef = useRef<string | null>(null);
  const currentRoute = routeStack[routeStack.length - 1] || { tab: 'add' };
  const banNotice = getBanNotice(currentUserProfile);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    syncUrlForRoute(currentRoute);
  }, [currentRoute]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadCurrentProfile = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setCurrentUserProfile(null);
      return;
    }

    try {
      const user = activeSession.user;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (data) {
        setCurrentUserProfile(data as Profile);
        return;
      }

      const meta = user.user_metadata || {};
      const fallbackUsername =
        (meta.username as string) ||
        `user_${user.id.replace(/-/g, '').slice(0, 8)}`;
      const fallbackName =
        (meta.name as string) || (user.email ? user.email.split('@')[0] : 'Creator');

      const { data: inserted } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            name: fallbackName,
            username: fallbackUsername,
            email: user.email || '',
          },
          { onConflict: 'id' }
        )
        .select()
        .maybeSingle();

      if (inserted) {
        setCurrentUserProfile(inserted as Profile);
      }
    } catch {
      // Non-fatal; keep session intact even if profile fetch momentarily fails
    }
  }, []);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        prevUserIdRef.current = data.session?.user?.id || null;
        setSession(data.session);
        loadCurrentProfile(data.session);
        setAuthReady(true);
      })
      .catch(() => {
        setAuthReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const nextUserId = nextSession?.user?.id || null;
      const wasSignedOut = !prevUserIdRef.current;
      prevUserIdRef.current = nextUserId;

      setSession(nextSession);
      if (nextUserId) {
        setAuthModalOpen(false);
        if (event === 'SIGNED_IN' && wasSignedOut && !hasDeepLinkParam()) {
          setRouteStack([{ tab: 'add' }]);
        }
      }
      loadCurrentProfile(nextSession);
      setAuthReady(true);
    });

    return () => subscription.unsubscribe();
  }, [loadCurrentProfile]);

  useEffect(() => {
    if (!authReady) return;
    const userId = session?.user?.id;
    if (!userId) {
      setDefaultTab('add');
      return;
    }

    try {
      const savedTab = window.localStorage.getItem(
        `${DEFAULT_TAB_STORAGE_PREFIX}${userId}`
      );
      if (!isDefaultTab(savedTab)) {
        setDefaultTab('add');
        return;
      }

      setDefaultTab(savedTab);
      if (!hasDeepLinkParam()) {
        setRouteStack((current) =>
          current.length === 1 && current[0].tab === 'add'
            ? [{ tab: savedTab }]
            : current
        );
      }
    } catch {
      showToast('Could not load your default tab setting.');
    }
  }, [authReady, session?.user?.id, showToast]);

  useEffect(() => {
    if (!authReady) return;
    if (isAdminRoute || !areWinterDecorationsAvailable()) {
      setWinterWelcomeOpen(false);
      return;
    }
    if (session?.user?.id && winterWelcomePending) {
      setWinterWelcomeOpen(false);
      return;
    }

    const visitorId = session?.user?.id || 'guest';
    try {
      setWinterWelcomeOpen(
        !window.localStorage.getItem(getWinterWelcomeStorageKey(visitorId))
      );
    } catch {
      setWinterWelcomeOpen(true);
      showToast('Could not read the winter welcome setting.');
    }
  }, [
    authReady,
    isAdminRoute,
    session?.user?.id,
    showToast,
    winterWelcomePending,
  ]);

  useEffect(() => {
    if (!winterWelcomeOpen) return;
    const intervalId = window.setInterval(() => {
      if (!areWinterDecorationsAvailable()) {
        setWinterWelcomeOpen(false);
      }
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [winterWelcomeOpen]);

  useEffect(() => {
    if (!authReady) return;
    const userId = session?.user?.id;
    if (!userId) {
      setTheme('light');
      return;
    }

    try {
      const savedTheme = window.localStorage.getItem(
        `${THEME_STORAGE_PREFIX}${userId}`
      );
      setTheme(savedTheme === 'dark' ? 'dark' : 'light');
    } catch {
      showToast('Could not load your interface setting.');
    }
  }, [authReady, session?.user?.id, showToast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark-theme', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (!authReady) return;

    const userId = session?.user?.id;
    const channel = supabase.channel(
      'startorigin:online-users',
      userId ? { config: { presence: { key: userId } } } : undefined
    );
    let active = true;

    channel.on('presence', { event: 'sync' }, () => {
      if (!active) return;
      setOnlineUserIds(new Set(Object.keys(channel.presenceState())));
    });

    channel.subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED' && userId) {
        void channel
          .track({ userId })
          .then(({ error }) => {
            if (error) {
              console.error('Could not publish online presence:', error.message);
            }
          })
          .catch((error: unknown) => {
            console.error('Could not publish online presence:', error);
          });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error(`Online presence channel failed: ${status}`);
      }
    });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [authReady, session?.user?.id]);

  const refreshUnreadCount = useCallback(async (uid?: string | null) => {
    if (!uid) {
      setUnreadNotificationsCount(0);
      return;
    }
    const count = await fetchUnreadNotificationsCount(uid);
    setUnreadNotificationsCount(count);
  }, []);

  useEffect(() => {
    const uid = session?.user?.id;
    refreshUnreadCount(uid);
    if (!uid) return;

    const channel = supabase
      .channel(`notifications:${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${uid}`,
        },
        (payload) => {
          refreshUnreadCount(uid);
          if (payload.eventType === 'INSERT') {
            setRefreshKey((key) => key + 1);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, refreshKey, refreshUnreadCount]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`profile:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        () => {
          loadCurrentProfile(session);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, loadCurrentProfile]);

  useEffect(() => {
    if (!session?.user?.id) return;
    syncAndNotifyAchievements(session.user.id, currentUserProfile, showToast).catch(
      () => {}
    );
  }, [
    session?.user?.id,
    currentUserProfile?.username,
    currentUserProfile?.is_verified,
    refreshKey,
    showToast,
  ]);

  const openCinema = useCallback(
    (photo: CinemaPhoto, collectionItems?: CinemaPhoto[]) => {
      if (collectionItems && collectionItems.length > 0) {
        const idx = collectionItems.findIndex((it) => it.id === photo.id);
        setCinemaState({
          items: collectionItems,
          index: idx >= 0 ? idx : 0,
        });
      } else {
        setCinemaState({ items: [photo], index: 0 });
      }
    },
    []
  );

  const openAuth = useCallback((initialMode: 'signin' | 'signup' = 'signin') => {
    setAuthInitialMode(initialMode);
    setAuthModalOpen(true);
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setRouteStack([{ tab }]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const dismissWinterWelcome = () => {
    const visitorId = session?.user?.id || 'guest';
    try {
      window.localStorage.setItem(getWinterWelcomeStorageKey(visitorId), 'seen');
    } catch {
      showToast('Could not save the winter welcome setting.');
    }
    setWinterWelcomeOpen(false);
  };

  const handleWinterWelcomeWhere = () => {
    dismissWinterWelcome();
    if (session?.user?.id) {
      setWinterDecorationsRequest(true);
      handleSelectTab('profile');
      return;
    }
    setWinterWelcomePending(true);
    openAuth('signin');
  };

  const handleWinterDecorationsRequestHandled = useCallback(() => {
    setWinterDecorationsRequest(false);
  }, []);

  const handleDefaultTabChange = (tab: NavTab) => {
    const userId = session?.user?.id;
    if (!userId) return;
    try {
      window.localStorage.setItem(`${DEFAULT_TAB_STORAGE_PREFIX}${userId}`, tab);
      setDefaultTab(tab);
      showToast('Default tab updated.');
    } catch {
      showToast('Could not save your default tab setting.');
    }
  };

  const handleThemeChange = (nextTheme: ThemeMode) => {
    const userId = session?.user?.id;
    if (!userId) return;
    try {
      window.localStorage.setItem(`${THEME_STORAGE_PREFIX}${userId}`, nextTheme);
      setTheme(nextTheme);
      showToast(`Interface set to ${nextTheme} mode.`);
    } catch {
      showToast('Could not save your interface setting.');
    }
  };

  const handleOpenPost = (photoId: string) => {
    setRouteStack((prev) => [...prev, { tab: currentRoute.tab, postId: photoId }]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCollection = (collectionId: string) => {
    setRouteStack((prev) => [
      ...prev,
      { tab: currentRoute.tab, collectionId },
    ]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProfile = (userId: string) => {
    if (session?.user?.id === userId) {
      setRouteStack([{ tab: 'profile' }]);
    } else {
      setRouteStack((prev) => [
        ...prev,
        { tab: currentRoute.tab, profileUserId: userId },
      ]);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProfileByUsername = async (username: string) => {
    const clean = username.trim();
    if (!clean) return;
    const { data } = await supabase
      .from('profiles')
      .select('id')
      .ilike('username', clean)
      .maybeSingle();

    if (!data?.id) {
      showToast(`No user found with @${clean}`);
      return;
    }
    handleOpenProfile(data.id);
  };

  const handleBack = () => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ensure local session clears cleanly even if signOut request fails
    } finally {
      setSession(null);
      setCurrentUserProfile(null);
      setAuthModalOpen(false);
      setBrowseAsGuest(false);
      setRouteStack([{ tab: 'feed' }]);
      setRefreshKey((k) => k + 1);
    }
  };

  const handleExitAdmin = () => {
    window.history.pushState({}, '', import.meta.env.BASE_URL);
    setIsAdminRoute(false);
    setRefreshKey((k) => k + 1);
  };

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  if (isAdminRoute) {
    return (
      <OnlineStatusContext.Provider value={onlineUserIds}>
        <>
          <AdminView onExitAdmin={handleExitAdmin} onOpenCinema={openCinema} />
          {cinemaState && (
            <CinemaModal
              items={cinemaState.items}
              initialIndex={cinemaState.index}
              currentUserId={session?.user?.id || null}
              onRequireAuth={() => openAuth('signin')}
              onShowToast={showToast}
              onClose={() => setCinemaState(null)}
            />
          )}
          {authModalOpen && (
            <AuthView
              initialMode={authInitialMode}
              onSuccess={handleAuthSuccess}
              onClose={() => setAuthModalOpen(false)}
            />
          )}
          <OfflineIndicator />
        </>
      </OnlineStatusContext.Provider>
    );
  }

  if (!authReady) {
    return <div className="min-h-screen bg-white" />;
  }

  const showLanding =
    !session?.user &&
    !browseAsGuest &&
    !currentRoute.postId &&
    !currentRoute.collectionId &&
    !currentRoute.profileUserId;

  const handleAuthSuccess = async () => {
    setAuthModalOpen(false);
    if (winterWelcomePending) {
      let userId: string | undefined;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw new Error(error.message);
        userId = data.session?.user?.id;
        if (!userId) throw new Error('No signed-in account was found.');
      } catch (sessionError) {
        const message =
          sessionError instanceof Error
            ? sessionError.message
            : 'Could not verify the signed-in account.';
        showToast(`Could not open winter decorations: ${message}`);
        setWinterWelcomePending(false);
        return;
      }
      try {
        window.localStorage.setItem(
          getWinterWelcomeStorageKey(userId),
          'seen'
        );
      } catch {
        showToast('Could not save the winter welcome setting.');
      }
      setWinterWelcomePending(false);
      setWinterDecorationsRequest(true);
      setRouteStack([{ tab: 'profile' }]);
    } else if (!hasDeepLinkParam()) {
      setRouteStack([{ tab: 'add' }]);
    }
    bumpRefresh();
  };

  const handleCloseAuth = () => {
    setAuthModalOpen(false);
    setWinterWelcomePending(false);
  };

  if (showLanding) {
    return (
      <OnlineStatusContext.Provider value={onlineUserIds}>
        <>
          <LandingView
            onGetStarted={() => openAuth('signup')}
            onSignIn={() => openAuth('signin')}
            onExploreFeed={() => {
              setBrowseAsGuest(true);
              handleSelectTab('feed');
            }}
          />
          {authModalOpen && (
            <AuthView
              initialMode={authInitialMode}
              onSuccess={handleAuthSuccess}
              onClose={handleCloseAuth}
            />
          )}
          <WinterWelcomeModal
            isOpen={winterWelcomeOpen}
            onClose={dismissWinterWelcome}
            onWhere={handleWinterWelcomeWhere}
          />
          <OfflineIndicator />
          {toastMessage && (
            <div
              role="status"
              className="fixed bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-2xl bg-[#0A0A0A] text-white text-xs font-medium shadow-xl"
            >
              {toastMessage}
            </div>
          )}
        </>
      </OnlineStatusContext.Provider>
    );
  }

  const renderMainContent = () => {
    if (currentRoute.postId) {
      return (
        <PostPageView
          photoId={currentRoute.postId}
          currentUserId={session?.user?.id || null}
          onBack={handleBack}
          onOpenCinema={openCinema}
          onOpenPost={handleOpenPost}
          onOpenCollection={handleOpenCollection}
          onOpenProfile={handleOpenProfile}
          onOpenProfileByUsername={handleOpenProfileByUsername}
          onRequireAuth={() => openAuth('signin')}
          onShowToast={showToast}
        />
      );
    }

    if (currentRoute.collectionId) {
      return (
        <CollectionView
          collectionId={currentRoute.collectionId}
          currentUserId={session?.user?.id || null}
          onBack={handleBack}
          onOpenPost={handleOpenPost}
          onOpenCinema={openCinema}
          onOpenProfile={handleOpenProfile}
          onRequireAuth={() => openAuth('signin')}
          banNotice={banNotice}
          onShowToast={showToast}
        />
      );
    }

    if (currentRoute.profileUserId) {
      return (
        <ProfileView
          targetUserId={currentRoute.profileUserId}
          currentUserId={session?.user?.id || null}
          showBackButton={routeStack.length > 1}
          onBack={handleBack}
          onAuthSuccess={() => {
            setAuthModalOpen(false);
            bumpRefresh();
          }}
          onOpenCinema={openCinema}
          onOpenPost={handleOpenPost}
          onOpenCollection={handleOpenCollection}
          onOpenProfile={handleOpenProfile}
          defaultTab={defaultTab}
          onDefaultTabChange={handleDefaultTabChange}
          theme={theme}
          onThemeChange={handleThemeChange}
          onNavigateTab={handleSelectTab}
          onProfileUpdated={() => {
            loadCurrentProfile(session);
            bumpRefresh();
          }}
          onRequireAuth={() => openAuth('signin')}
          onSignOut={handleSignOut}
          onShowToast={showToast}
          refreshKey={refreshKey}
          openWinterDecorationsRequest={winterDecorationsRequest}
          onWinterDecorationsRequestHandled={handleWinterDecorationsRequestHandled}
        />
      );
    }

    switch (currentRoute.tab) {
      case 'feed':
        return (
          <FeedView
            currentUserId={session?.user?.id || null}
            unreadNotificationsCount={unreadNotificationsCount}
            onMarkedNotificationsRead={() =>
              refreshUnreadCount(session?.user?.id)
            }
            onOpenCinema={openCinema}
            onOpenPost={handleOpenPost}
            onOpenProfile={handleOpenProfile}
            onOpenProfileByUsername={handleOpenProfileByUsername}
            onRequireAuth={() => openAuth('signin')}
            onShowToast={showToast}
            refreshKey={refreshKey}
          />
        );
      case 'search':
        return (
          <SearchView
            currentUserId={session?.user?.id || null}
            onOpenCinema={openCinema}
            onOpenPost={handleOpenPost}
            onOpenProfile={handleOpenProfile}
            onRequireAuth={() => openAuth('signin')}
          />
        );
      case 'add':
        return (
          <AddView
            currentUserId={session?.user?.id || null}
            onAuthSuccess={handleAuthSuccess}
            onNavigateGallery={() => handleSelectTab('gallery')}
            onDataChanged={bumpRefresh}
            banNotice={banNotice}
            onShowToast={showToast}
          />
        );
      case 'gallery':
        return (
          <GalleryView
            currentUserId={session?.user?.id || null}
            onAuthSuccess={handleAuthSuccess}
            onOpenCinema={openCinema}
            onOpenPost={handleOpenPost}
            onDataChanged={bumpRefresh}
            banNotice={banNotice}
            onShowToast={showToast}
            refreshKey={refreshKey}
          />
        );
      case 'notifications':
        return (
          <NotificationsView
            currentUserId={session?.user?.id || null}
            onAuthSuccess={handleAuthSuccess}
            onOpenProfile={handleOpenProfile}
            onOpenPost={handleOpenPost}
            onShowToast={showToast}
            onMarkedRead={() => refreshUnreadCount(session?.user?.id)}
            refreshKey={refreshKey}
          />
        );
      case 'profile':
        return (
          <ProfileView
            targetUserId={session?.user?.id || null}
            currentUserId={session?.user?.id || null}
            onAuthSuccess={handleAuthSuccess}
            onOpenCinema={openCinema}
            onOpenPost={handleOpenPost}
            onOpenCollection={handleOpenCollection}
            onOpenProfile={handleOpenProfile}
            defaultTab={defaultTab}
            onDefaultTabChange={handleDefaultTabChange}
            theme={theme}
            onThemeChange={handleThemeChange}
            onNavigateTab={handleSelectTab}
            onProfileUpdated={() => {
              loadCurrentProfile(session);
              bumpRefresh();
            }}
            onRequireAuth={() => openAuth('signin')}
            onSignOut={handleSignOut}
            onShowToast={showToast}
            refreshKey={refreshKey}
            openWinterDecorationsRequest={winterDecorationsRequest}
            onWinterDecorationsRequestHandled={handleWinterDecorationsRequestHandled}
          />
        );
    }
  };

  const routeViewKey = `${currentRoute.tab}:${currentRoute.postId || ''}:${
    currentRoute.collectionId || ''
  }:${currentRoute.profileUserId || ''}`;

  return (
    <OnlineStatusContext.Provider value={onlineUserIds}>
      <div className="min-h-screen bg-white text-[#0A0A0A] flex flex-col md:flex-row">
      <Navigation
        activeTab={currentRoute.tab}
        onSelectTab={handleSelectTab}
        onBrandClick={
          !session?.user
            ? () => {
                setBrowseAsGuest(false);
                setRouteStack([{ tab: 'feed' }]);
              }
            : undefined
        }
        currentUserProfile={currentUserProfile}
        isAuthenticated={Boolean(session?.user)}
        unreadNotificationsCount={unreadNotificationsCount}
        onOpenAuth={() => openAuth('signin')}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 min-w-0 pb-24 md:pb-12">
        {banNotice && (
          <div
            role="alert"
            className="max-w-5xl mx-auto mt-4 px-4 sm:px-6"
          >
            <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm leading-relaxed text-red-800">
              {banNotice}
            </p>
          </div>
        )}
        <div key={routeViewKey} className="animate-tab-panel">
          {renderMainContent()}
        </div>
      </main>

      {cinemaState && (
        <CinemaModal
          items={cinemaState.items}
          initialIndex={cinemaState.index}
          currentUserId={session?.user?.id || null}
          onRequireAuth={() => openAuth('signin')}
          onShowToast={showToast}
          onClose={() => setCinemaState(null)}
        />
      )}

      {authModalOpen && (
        <AuthView
          initialMode={authInitialMode}
          onSuccess={handleAuthSuccess}
          onClose={handleCloseAuth}
        />
      )}

      <WinterWelcomeModal
        isOpen={winterWelcomeOpen}
        onClose={dismissWinterWelcome}
        onWhere={handleWinterWelcomeWhere}
      />

      <OfflineIndicator />

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-2xl bg-[#0A0A0A] text-white text-xs font-medium shadow-xl"
        >
          {toastMessage}
        </div>
      )}
      </div>
    </OnlineStatusContext.Provider>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
