export type NavSection =
  | 'overview'
  | 'news'
  | 'rating'
  | 'songs'
  | 'records'
  | 'album'
  | 'events'
  | 'shop'
  | 'circle'
  | 'friends'
  | 'collections'
  | 'options';

export type EventsSubTab = 'maps' | 'missions' | 'stamps' | 'rankings';
export type CircleSubTab = 'overview' | 'festa' | 'members' | 'ranking';

export interface ParsedRoute {
  section: NavSection;
  canonicalPath: string;
  eventsTab?: EventsSubTab;
  circleTab?: CircleSubTab;
}

export const SECTION_DEFAULT_PATH: Record<NavSection, string> = {
  overview: '/maimai-mobile/home/',
  news: '/news/',
  rating: '/maimai-mobile/home/ratingTargetMusic/',
  songs: '/maimai-mobile/record/musicGenre/',
  records: '/maimai-mobile/record/',
  album: '/maimai-mobile/playerData/photo/',
  events: '/maimai-mobile/map/',
  shop: '/maimai-mobile/shop/',
  circle: '/maimai-mobile/circle/',
  friends: '/maimai-mobile/friend/',
  collections: '/maimai-mobile/collection/',
  options: '/maimai-mobile/home/userOption/updateUserOption/',
};

export const EVENTS_SUBTAB_PATH: Record<EventsSubTab, string> = {
  maps: '/maimai-mobile/map/',
  missions: '/maimai-mobile/playerData/',
  stamps: '/maimai-mobile/playerData/stampCard/',
  rankings: '/maimai-mobile/ranking/deluxeRating/',
};

export const CIRCLE_SUBTAB_PATH: Record<CircleSubTab, string> = {
  overview: '/maimai-mobile/circle/',
  festa: '/maimai-mobile/circle/festa/',
  members: '/maimai-mobile/circle/circleMember/',
  ranking: '/maimai-mobile/circle/circleRanking/',
};

export function parseMaimaiPathname(pathname: string): ParsedRoute {
  const clean = pathname.endsWith('/') ? pathname : `${pathname}/`;

  if (clean.startsWith('/news/')) {
    return { section: 'news', canonicalPath: '/news/' };
  }
  if (clean.startsWith('/maimai-mobile/home/ratingTargetMusic/')) {
    return { section: 'rating', canonicalPath: '/maimai-mobile/home/ratingTargetMusic/' };
  }
  if (clean.startsWith('/maimai-mobile/home/userOption/')) {
    return { section: 'options', canonicalPath: '/maimai-mobile/home/userOption/updateUserOption/' };
  }
  if (
    clean.startsWith('/maimai-mobile/playerData/photo/') ||
    clean.startsWith('/maimai-mobile/photo/')
  ) {
    return { section: 'album', canonicalPath: '/maimai-mobile/playerData/photo/' };
  }
  if (
    clean.startsWith('/maimai-mobile/playerData/stampCard/') ||
    clean.startsWith('/maimai-mobile/playerData/stamp/')
  ) {
    return { section: 'events', eventsTab: 'stamps', canonicalPath: '/maimai-mobile/playerData/stampCard/' };
  }
  if (
    clean.startsWith('/maimai-mobile/playerData/') ||
    clean.startsWith('/maimai-mobile/home/mission/') ||
    clean.startsWith('/maimai-mobile/mission/')
  ) {
    return { section: 'events', eventsTab: 'missions', canonicalPath: '/maimai-mobile/playerData/' };
  }
  if (clean.startsWith('/maimai-mobile/ranking/')) {
    return { section: 'events', eventsTab: 'rankings', canonicalPath: '/maimai-mobile/ranking/deluxeRating/' };
  }
  if (clean.startsWith('/maimai-mobile/map/')) {
    return { section: 'events', eventsTab: 'maps', canonicalPath: '/maimai-mobile/map/' };
  }
  if (clean.startsWith('/maimai-mobile/shop/') || clean.startsWith('/maimai-mobile/collection/shop/')) {
    return { section: 'shop', canonicalPath: '/maimai-mobile/shop/' };
  }
  if (clean.startsWith('/maimai-mobile/circle/festa/') || clean.startsWith('/maimai-mobile/festa/')) {
    return { section: 'circle', circleTab: 'festa', canonicalPath: '/maimai-mobile/circle/festa/' };
  }
  if (
    clean.startsWith('/maimai-mobile/circle/circleMember/') ||
    clean.startsWith('/maimai-mobile/circle/member/')
  ) {
    return { section: 'circle', circleTab: 'members', canonicalPath: '/maimai-mobile/circle/circleMember/' };
  }
  if (
    clean.startsWith('/maimai-mobile/circle/circleRanking/') ||
    clean.startsWith('/maimai-mobile/circle/ranking/')
  ) {
    return { section: 'circle', circleTab: 'ranking', canonicalPath: '/maimai-mobile/circle/circleRanking/' };
  }
  if (clean.startsWith('/maimai-mobile/circle/')) {
    return { section: 'circle', circleTab: 'overview', canonicalPath: '/maimai-mobile/circle/' };
  }
  if (
    clean.startsWith('/maimai-mobile/record/musicGenre/') ||
    clean.startsWith('/maimai-mobile/record/musicLevel/') ||
    clean.startsWith('/maimai-mobile/record/musicVersion/') ||
    clean.startsWith('/maimai-mobile/record/musicWord/') ||
    clean.startsWith('/maimai-mobile/record/musicSort/')
  ) {
    return { section: 'songs', canonicalPath: '/maimai-mobile/record/musicGenre/' };
  }
  if (clean.startsWith('/maimai-mobile/record/')) {
    return { section: 'records', canonicalPath: '/maimai-mobile/record/' };
  }
  if (clean.startsWith('/maimai-mobile/friend/')) {
    return { section: 'friends', canonicalPath: '/maimai-mobile/friend/' };
  }
  if (clean.startsWith('/maimai-mobile/collection/')) {
    return { section: 'collections', canonicalPath: '/maimai-mobile/collection/' };
  }

  return { section: 'overview', canonicalPath: '/maimai-mobile/home/' };
}

export function getUpstreamUrl(path: string, origin = 'https://maimaidx-eng.com'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${clean}`;
}
