export type CanvasBlockCategoryId =
  | 'navigation'
  | 'hero'
  | 'scroll'
  | 'content'
  | 'discovery'
  | 'auth'
  | 'commerce'
  | 'system';

export interface CanvasBlockCategory {
  id: CanvasBlockCategoryId;
  label: string;
  accentHex: string;
  accentSoft: string;
}

export interface CanvasBlockDefinition {
  id: string;
  name: string;
  category: CanvasBlockCategoryId;
  shortDesc: string;
  /** Compact, token-efficient engineering spec injected into final prompt synthesis */
  promptSpec: string;
  icon: string;
  tags: string[];
}

export const CANVAS_BLOCK_CATEGORIES: readonly CanvasBlockCategory[] = [
  { id: 'navigation', label: 'Navigation', accentHex: '#6366f1', accentSoft: 'rgba(99, 102, 241, 0.14)' },
  { id: 'hero', label: 'Hero & Story', accentHex: '#8b5cf6', accentSoft: 'rgba(139, 92, 246, 0.14)' },
  { id: 'scroll', label: 'Scroll & Motion', accentHex: '#ec4899', accentSoft: 'rgba(236, 72, 153, 0.14)' },
  { id: 'content', label: 'Cards & Layouts', accentHex: '#0ea5e9', accentSoft: 'rgba(14, 165, 233, 0.14)' },
  { id: 'discovery', label: 'Search & Filter', accentHex: '#14b8a6', accentSoft: 'rgba(20, 184, 166, 0.14)' },
  { id: 'auth', label: 'Auth & Users', accentHex: '#f59e0b', accentSoft: 'rgba(245, 158, 11, 0.14)' },
  { id: 'commerce', label: 'Commerce & Leads', accentHex: '#10b981', accentSoft: 'rgba(16, 185, 129, 0.14)' },
  { id: 'system', label: 'Theme & System', accentHex: '#64748b', accentSoft: 'rgba(100, 116, 139, 0.16)' },
] as const;

export const CATEGORY_MAP: Record<CanvasBlockCategoryId, CanvasBlockCategory> =
  CANVAS_BLOCK_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat.id] = cat;
      return acc;
    },
    {} as Record<CanvasBlockCategoryId, CanvasBlockCategory>
  );

export const CANVAS_BLOCK_CATALOG: readonly CanvasBlockDefinition[] = [
  // NAVIGATION & SHELL
  {
    id: 'navbar',
    name: 'Navbar',
    category: 'navigation',
    shortDesc: 'Sticky top header with brand, links, CTA & mobile drawer',
    promptSpec: 'Sticky translucent navbar with logo, primary links, CTA, and <768px slide-out mobile menu',
    icon: 'PanelTop',
    tags: ['header', 'nav', 'top bar', 'menu', 'navigation'],
  },
  {
    id: 'sidebar',
    name: 'Sidebar',
    category: 'navigation',
    shortDesc: 'Collapsible left rail with grouped routes & active indicator',
    promptSpec: 'Collapsible sidebar rail with grouped links, active state indicator, and responsive mobile sheet',
    icon: 'PanelLeft',
    tags: ['rail', 'drawer', 'dashboard', 'navigation', 'menu'],
  },
  {
    id: 'command-palette',
    name: 'Command Palette',
    category: 'navigation',
    shortDesc: '⌘K quick launcher for instant route jumps & actions',
    promptSpec: 'Keyboard-driven Cmd/Ctrl+K command palette with fuzzy route/action search and shortcut hints',
    icon: 'Terminal',
    tags: ['cmdk', 'shortcuts', 'quick jump', 'keyboard'],
  },
  {
    id: 'mega-menu',
    name: 'Mega Menu',
    category: 'navigation',
    shortDesc: 'Multi-column dropdown navigation with featured callouts',
    promptSpec: 'Accessible multi-column mega menu dropdown with category descriptions and featured spotlight',
    icon: 'LayoutGrid',
    tags: ['dropdown', 'navigation', 'categories', 'header'],
  },
  {
    id: 'breadcrumbs',
    name: 'Breadcrumbs',
    category: 'navigation',
    shortDesc: 'Hierarchical trail for deep pages & nested views',
    promptSpec: 'Dynamic hierarchical breadcrumb trail with truncation on mobile and semantic nav aria labels',
    icon: 'GitCommitHorizontal',
    tags: ['trail', 'path', 'hierarchy', 'navigation'],
  },
  {
    id: 'bottom-nav',
    name: 'Mobile Tab Bar',
    category: 'navigation',
    shortDesc: 'Thumb-friendly fixed bottom navigation for mobile views',
    promptSpec: 'Fixed bottom tab bar on mobile viewports with safe-area padding and active tab badge',
    icon: 'Smartphone',
    tags: ['mobile', 'tabs', 'bottom bar', 'pwa'],
  },
  {
    id: 'footer',
    name: 'Footer',
    category: 'navigation',
    shortDesc: 'Structured multi-column sitemap, newsletter & legal links',
    promptSpec: 'Multi-column footer with sitemap links, newsletter signup, social links, and legal notices',
    icon: 'PanelBottom',
    tags: ['bottom', 'links', 'newsletter', 'sitemap'],
  },

  // HERO & STORYTELLING
  {
    id: 'hero-section',
    name: 'Hero Section',
    category: 'hero',
    shortDesc: 'Full-impact opening stage with display headline & primary CTA',
    promptSpec: 'Above-the-fold editorial hero with display headline, concise subcopy, primary/secondary CTA, and hero visual',
    icon: 'Sparkles',
    tags: ['landing', 'banner', 'above the fold', 'headline', 'cta'],
  },
  {
    id: 'split-hero',
    name: 'Split Media Hero',
    category: 'hero',
    shortDesc: 'Asymmetric two-column narrative paired with interactive preview',
    promptSpec: 'Asymmetric split hero pairing concise value copy on left with interactive product showcase on right',
    icon: 'Columns2',
    tags: ['hero', 'two column', 'preview', 'saas'],
  },
  {
    id: 'video-hero',
    name: 'Ambient Video Hero',
    category: 'hero',
    shortDesc: 'Cinematic background reel with contrast scrim & play control',
    promptSpec: 'Full-bleed ambient hero visual/video backdrop with gradient readability scrim and reduced-motion poster fallback',
    icon: 'Film',
    tags: ['video', 'cinematic', 'reel', 'full bleed'],
  },
  {
    id: 'bento-grid',
    name: 'Bento Feature Grid',
    category: 'hero',
    shortDesc: 'Asymmetric showcase tiles highlighting key product strengths',
    promptSpec: 'Responsive asymmetric bento grid spotlighting core capabilities with micro-visuals and scannable titles',
    icon: 'LayoutDashboard',
    tags: ['bento', 'features', 'grid', 'showcase'],
  },
  {
    id: 'marquee-strip',
    name: 'Logo Marquee',
    category: 'hero',
    shortDesc: 'Seamless infinite partner, press, or client trust strip',
    promptSpec: 'Smooth infinite horizontal trust marquee with edge fade masks and pause-on-hover/reduced-motion support',
    icon: 'GalleryHorizontal',
    tags: ['logos', 'social proof', 'trust', 'ticker'],
  },
  {
    id: 'testimonials',
    name: 'Testimonials Wall',
    category: 'hero',
    shortDesc: 'Curated customer stories, ratings & verified quotes',
    promptSpec: 'Editorial testimonials section with verified author metadata, ratings, and balanced multi-column grid',
    icon: 'MessageSquareQuote',
    tags: ['reviews', 'quotes', 'social proof', 'trust'],
  },
  {
    id: 'faq-accordion',
    name: 'FAQ Accordion',
    category: 'hero',
    shortDesc: 'Expandable Q&A items with smooth disclosure animation',
    promptSpec: 'Accessible FAQ accordion with smooth height transitions, keyboard navigation, and clear answers',
    icon: 'ListCollapse',
    tags: ['questions', 'accordion', 'help', 'disclosure'],
  },

  // SCROLL & MOTION
  {
    id: 'horizontal-scroll',
    name: 'Horizontal Scroll',
    category: 'scroll',
    shortDesc: 'Scroll-driven sideways showcase track for galleries or stories',
    promptSpec: 'Sticky vertical-to-horizontal scroll track with smooth snap points, touch drag, and keyboard arrow support',
    icon: 'MoveHorizontal',
    tags: ['horizontal', 'sideways', 'track', 'showcase', 'scroll'],
  },
  {
    id: 'layering-scroll',
    name: 'Layering Scroll',
    category: 'scroll',
    shortDesc: 'Sticky overlapping card stack that reveals depth as you scroll',
    promptSpec: 'Sticky layered stacking sections where each card pins and scales subtly beneath the incoming section on scroll',
    icon: 'Layers',
    tags: ['sticky stack', 'layering', 'overlapping', 'scroll', 'cards'],
  },
  {
    id: 'parallax-depth',
    name: 'Parallax Depth',
    category: 'scroll',
    shortDesc: 'Multi-speed foreground & backdrop layers tied to scroll',
    promptSpec: 'GPU-composited transform-only parallax depth layers with automatic disable under prefers-reduced-motion',
    icon: 'Orbit',
    tags: ['parallax', 'depth', '3d', 'motion', 'scroll'],
  },
  {
    id: 'scroll-reveal',
    name: 'Scroll Reveal',
    category: 'scroll',
    shortDesc: 'Staggered viewport-triggered entrances for sections & cards',
    promptSpec: 'Intersection-based staggered fade/translate entrance choreography with once-trigger and reduced-motion safety',
    icon: 'Wand2',
    tags: ['animation', 'reveal', 'stagger', 'entrance', 'motion'],
  },
  {
    id: 'scroll-progress',
    name: 'Scroll Progress Rail',
    category: 'scroll',
    shortDesc: 'Thin live indicator tracking reading or journey completion',
    promptSpec: 'Live scroll-linked progress rail with section anchor jump links and subtle active state',
    icon: 'SlidersHorizontal',
    tags: ['progress', 'reading', 'indicator', 'scroll'],
  },
  {
    id: 'page-transitions',
    name: 'Fluid Transitions',
    category: 'scroll',
    shortDesc: 'Shared-layout view morphs & seamless route crossfades',
    promptSpec: 'Choreographed AnimatePresence route/view transitions with shared layout tabs and spring tactile feedback',
    icon: 'Sparkle',
    tags: ['transitions', 'morph', 'route', 'motion'],
  },

  // CONTENT & UI CARDS
  {
    id: 'cards',
    name: 'Feature Cards',
    category: 'content',
    shortDesc: 'Tactile responsive cards with clear hierarchy & hover lift',
    promptSpec: 'Responsive card grid with crisp typographic hierarchy, subtle hover elevation, and consistent aspect ratios',
    icon: 'SquareStack',
    tags: ['cards', 'grid', 'tiles', 'items'],
  },
  {
    id: 'pricing-cards',
    name: 'Pricing Matrix',
    category: 'content',
    shortDesc: 'Tier comparison cards with monthly/annual billing switch',
    promptSpec: 'Pricing section with monthly/annual toggle, highlighted recommended tier, clear feature rows, and CTA buttons',
    icon: 'CreditCard',
    tags: ['pricing', 'plans', 'tiers', 'billing', 'saas'],
  },
  {
    id: 'data-table',
    name: 'Data Table',
    category: 'content',
    shortDesc: 'Sortable, searchable table with row actions & pagination',
    promptSpec: 'Responsive data table with column sorting, sticky headers, empty state, pagination, and row action menus',
    icon: 'Table2',
    tags: ['table', 'grid', 'rows', 'admin', 'crud'],
  },
  {
    id: 'kanban-board',
    name: 'Kanban Board',
    category: 'content',
    shortDesc: 'Draggable columns & task cards for visual workflow tracking',
    promptSpec: 'Interactive Kanban board with status columns, drag-and-drop card reordering, quick add, and filter bar',
    icon: 'Kanban',
    tags: ['board', 'drag', 'tasks', 'workflow', 'columns'],
  },
  {
    id: 'carousel-slider',
    name: 'Snap Carousel',
    category: 'content',
    shortDesc: 'Touch-friendly media or product slider with dot/arrow controls',
    promptSpec: 'Scroll-snap media carousel with prev/next buttons, active indicator, keyboard arrows, and swipe support',
    icon: 'GalleryHorizontalEnd',
    tags: ['slider', 'carousel', 'gallery', 'swipe'],
  },
  {
    id: 'masonry-gallery',
    name: 'Masonry Gallery',
    category: 'content',
    shortDesc: 'Staggered visual portfolio grid with full-screen lightbox',
    promptSpec: 'Variable-height masonry gallery with lazy-loaded imagery, category filter, and keyboard-accessible lightbox',
    icon: 'Images',
    tags: ['gallery', 'portfolio', 'photos', 'lightbox'],
  },
  {
    id: 'modal-drawer',
    name: 'Modal & Drawer',
    category: 'content',
    shortDesc: 'Accessible slide-over sheet or centered dialog for details',
    promptSpec: 'Focus-trapped modal dialog and slide-over detail drawer with backdrop blur, Escape close, and ARIA roles',
    icon: 'PanelRight',
    tags: ['modal', 'drawer', 'sheet', 'dialog', 'overlay'],
  },

  // SEARCH, FILTER & DISCOVERY
  {
    id: 'search',
    name: 'Search Bar',
    category: 'discovery',
    shortDesc: 'Instant live search with debouncing, highlights & clear state',
    promptSpec: 'Debounced instant search input with live result filtering, match highlights, clear button, and zero-results fallback',
    icon: 'Search',
    tags: ['search', 'find', 'query', 'lookup'],
  },
  {
    id: 'facet-filters',
    name: 'Faceted Filters',
    category: 'discovery',
    shortDesc: 'Multi-attribute sidebar or toolbar filters with active reset',
    promptSpec: 'Composable multi-facet filter controls (category, range, sort) with active filter summary and one-click reset',
    icon: 'Filter',
    tags: ['filter', 'facets', 'sort', 'catalog'],
  },
  {
    id: 'category-tabs',
    name: 'Category Tabs',
    category: 'discovery',
    shortDesc: 'Animated horizontal tab switcher for segmenting content',
    promptSpec: 'Accessible tab bar with animated active indicator and instant view switching without layout shift',
    icon: 'FolderKanban',
    tags: ['tabs', 'categories', 'segments', 'filter'],
  },
  {
    id: 'autocomplete',
    name: 'Smart Autocomplete',
    category: 'discovery',
    shortDesc: 'Predictive dropdown suggestions with keyboard navigation',
    promptSpec: 'Predictive combobox autocomplete with keyboard arrow selection, recent queries, and grouped suggestions',
    icon: 'TextSearch',
    tags: ['autocomplete', 'typeahead', 'suggestions', 'search'],
  },
  {
    id: 'map-locator',
    name: 'Interactive Map',
    category: 'discovery',
    shortDesc: 'Location explorer with interactive pins & venue cards',
    promptSpec: 'Interactive location explorer pairing filterable venue list with synchronized pin selection and detail drawer',
    icon: 'MapPin',
    tags: ['map', 'locations', 'store locator', 'geo'],
  },

  // AUTH, ACCOUNTS & SECURITY
  {
    id: 'authentication',
    name: 'Authentication',
    category: 'auth',
    shortDesc: 'Sign in, sign up, OAuth providers & session persistence',
    promptSpec: 'Complete authentication flow (sign in, sign up, password reset, OAuth) with inline validation and protected routes',
    icon: 'ShieldCheck',
    tags: ['auth', 'login', 'signup', 'oauth', 'security'],
  },
  {
    id: 'rbac-roles',
    name: 'Roles & Permissions',
    category: 'auth',
    shortDesc: 'Admin, member & viewer access guards across routes and UI',
    promptSpec: 'Role-based access control (RBAC) enforcing server-side permission checks and role-aware UI actions',
    icon: 'KeyRound',
    tags: ['rbac', 'admin', 'roles', 'permissions', 'security'],
  },
  {
    id: 'user-profile',
    name: 'User Profile & Settings',
    category: 'auth',
    shortDesc: 'Account settings, avatar, security & notification preferences',
    promptSpec: 'Account settings hub with profile editing, preference toggles, session management, and saved confirmation feedback',
    icon: 'UserCog',
    tags: ['profile', 'account', 'settings', 'preferences'],
  },
  {
    id: 'onboarding-wizard',
    name: 'Onboarding Flow',
    category: 'auth',
    shortDesc: 'Guided multi-step setup checklist for new users',
    promptSpec: 'Progressive multi-step onboarding wizard with step indicator, validation, skip option, and persisted completion state',
    icon: 'Compass',
    tags: ['onboarding', 'wizard', 'setup', 'welcome'],
  },
  {
    id: 'team-workspaces',
    name: 'Team Workspaces',
    category: 'auth',
    shortDesc: 'Organization switcher, member roster & role invites',
    promptSpec: 'Multi-tenant workspace switcher with team directory, invite flow, and scoped data isolation per workspace',
    icon: 'Users',
    tags: ['teams', 'workspaces', 'orgs', 'invites', 'saas'],
  },

  // COMMERCE & CONVERSION
  {
    id: 'product-catalog',
    name: 'Product Catalog',
    category: 'commerce',
    shortDesc: 'Filterable items with variant swatches, pricing & quick view',
    promptSpec: 'Filterable product catalog with variant selectors (size/color/grind), stock badges, and quick-view modal',
    icon: 'ShoppingBag',
    tags: ['shop', 'store', 'products', 'catalog', 'ecommerce'],
  },
  {
    id: 'cart-drawer',
    name: 'Slide-Over Cart',
    category: 'commerce',
    shortDesc: 'Live cart drawer with quantity controls, promos & subtotal',
    promptSpec: 'Persistent slide-over shopping cart with quantity steppers, item removal, promo code input, and live subtotal',
    icon: 'ShoppingCart',
    tags: ['cart', 'bag', 'ecommerce', 'checkout'],
  },
  {
    id: 'checkout-flow',
    name: 'Checkout Flow',
    category: 'commerce',
    shortDesc: 'Validated shipping, payment summary & confirmation receipt',
    promptSpec: 'Streamlined multi-step checkout with form validation, order summary sidebar, and confirmation receipt view',
    icon: 'Receipt',
    tags: ['checkout', 'payment', 'order', 'ecommerce'],
  },
  {
    id: 'booking-calendar',
    name: 'Booking Scheduler',
    category: 'commerce',
    shortDesc: 'Interactive date & time slot picker with confirmation',
    promptSpec: 'Interactive date and time-slot reservation picker with availability states, guest details, and booking summary',
    icon: 'CalendarCheck',
    tags: ['booking', 'calendar', 'reservations', 'appointments'],
  },
  {
    id: 'lead-capture',
    name: 'Lead & Inquiry Form',
    category: 'commerce',
    shortDesc: 'High-conversion contact or waitlist form with validation',
    promptSpec: 'Validated contact/lead capture form with inline error states, anti-double-submit loading, and confirmation state',
    icon: 'MailCheck',
    tags: ['contact', 'form', 'waitlist', 'leads', 'inquiry'],
  },
  {
    id: 'wishlist-saved',
    name: 'Wishlist & Bookmarks',
    category: 'commerce',
    shortDesc: 'One-click save to favorites with persistent library view',
    promptSpec: 'Persistent bookmark/wishlist toggle with optimistic feedback and dedicated saved items drawer or view',
    icon: 'Bookmark',
    tags: ['wishlist', 'favorites', 'save', 'bookmarks'],
  },

  // THEME, DATA & SYSTEM
  {
    id: 'dark-mode',
    name: 'Dark Mode',
    category: 'system',
    shortDesc: 'Seamless dark/light theme toggle synced with OS preference',
    promptSpec: 'Accessible dark/light theme system synced to prefers-color-scheme with persisted toggle and zero FOUC',
    icon: 'MoonStar',
    tags: ['dark mode', 'light mode', 'theme', 'toggle'],
  },
  {
    id: 'analytics-charts',
    name: 'Analytics & Charts',
    category: 'system',
    shortDesc: 'KPI stat cards, interactive graphs & date-range selectors',
    promptSpec: 'Executive KPI strip and responsive interactive charts with hover tooltips, timeframe switcher, and skeleton loading',
    icon: 'BarChart3',
    tags: ['charts', 'analytics', 'kpi', 'metrics', 'dashboard'],
  },
  {
    id: 'notifications',
    name: 'Notifications & Toasts',
    category: 'system',
    shortDesc: 'Non-blocking toast feedback & unread activity center',
    promptSpec: 'Accessible live-region toast notifications and unread activity popover with mark-all-read action',
    icon: 'Bell',
    tags: ['notifications', 'toast', 'alerts', 'inbox'],
  },
  {
    id: 'realtime-sync',
    name: 'Live Sync & Presence',
    category: 'system',
    shortDesc: 'Optimistic updates & real-time collaborative state cues',
    promptSpec: 'Optimistic UI mutations with real-time state sync indicators and graceful offline/reconnect recovery',
    icon: 'Radio',
    tags: ['realtime', 'live', 'sync', 'collaborative'],
  },
  {
    id: 'file-upload',
    name: 'File & Media Uploader',
    category: 'system',
    shortDesc: 'Drag-and-drop upload zone with previews & type validation',
    promptSpec: 'Drag-and-drop file uploader with MIME/size validation, thumbnail previews, progress state, and remove controls',
    icon: 'UploadCloud',
    tags: ['upload', 'files', 'images', 'dropzone'],
  },
  {
    id: 'export-share',
    name: 'Export & Share',
    category: 'system',
    shortDesc: 'Download CSV/PDF/Markdown or copy shareable links',
    promptSpec: 'One-click export utilities (CSV/JSON/PDF or Markdown) and clipboard copy/share actions with toast confirmation',
    icon: 'Share2',
    tags: ['export', 'download', 'csv', 'share', 'copy'],
  },
  {
    id: 'i18n-locale',
    name: 'Multi-Language (i18n)',
    category: 'system',
    shortDesc: 'Language selector with localized formatting & RTL readiness',
    promptSpec: 'Internationalization switcher supporting locale formatting, clean copy dictionaries, and logical CSS for RTL',
    icon: 'Globe',
    tags: ['i18n', 'languages', 'translation', 'locale'],
  },
  {
    id: 'accessibility',
    name: 'Accessibility (WCAG AA)',
    category: 'system',
    shortDesc: 'Full keyboard nav, focus rings, ARIA & reduced motion',
    promptSpec: 'WCAG AA color contrast, semantic landmarks, visible keyboard focus rings, ARIA labels, and reduced-motion parity',
    icon: 'Accessibility',
    tags: ['a11y', 'accessibility', 'wcag', 'keyboard', 'aria'],
  },
] as const;

export const CANVAS_BLOCK_BY_ID: Record<string, CanvasBlockDefinition> =
  CANVAS_BLOCK_CATALOG.reduce(
    (acc, block) => {
      acc[block.id] = block;
      return acc;
    },
    {} as Record<string, CanvasBlockDefinition>
  );

export const CONNECTION_LABELS = [
  'navigates to',
  'triggers',
  'filters',
  'opens',
  'authenticates',
  'syncs with',
  'flows into',
] as const;

export type ConnectionLabel = (typeof CONNECTION_LABELS)[number];
