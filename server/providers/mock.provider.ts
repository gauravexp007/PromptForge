import { classifyPromptBlueprint } from '../engine/complexity.ts';
import { getTargetPreset } from '../engine/targets.ts';
import type { LLMGenerateRequest, LLMProvider } from './llm.provider.ts';

function cleanSubject(raw: string): string {
  return raw
    .trim()
    .replace(
      /^(?:i want to |please |can you |help me |let'?s )?(?:write|create|generate|make|build|design)\s+(?:a |an )?(?:prompt\s+(?:to|for)\s+)?(?:create |build |make |design )?(?:a |an )?/i,
      ''
    )
    .replace(/\.+$/, '')
    .trim();
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function buildShortenedOutput(sourcePrompt: string, reductionPercent: number): string {
  const lines = sourcePrompt
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 4) {
    return lines
      .map((line) =>
        line
          .replace(/\b(?:please|ensure that|make sure to|in order to|as well as)\b/gi, '')
          .replace(/\s{2,}/g, ' ')
          .trim()
      )
      .join('\n');
  }

  const keepRatio = Math.max(0.35, Math.min(0.85, 1 - reductionPercent / 100));
  const kept: string[] = [];
  let bulletIdx = 0;

  for (const line of lines) {
    const isHeader = /^[A-Z][A-Z0-9 &/-]{1,28}:/.test(line);
    if (isHeader) {
      kept.push(
        line
          .replace(/\b(?:production-ready|comprehensive|full-featured)\b/gi, 'complete')
          .replace(/\s{2,}/g, ' ')
          .trim()
      );
      continue;
    }

    bulletIdx += 1;
    const shouldKeep = bulletIdx === 1 || bulletIdx / lines.length <= keepRatio;
    if (shouldKeep) {
      const compact = line
        .replace(/\([^)]*\)/g, '')
        .replace(/\b(?:gracefully|seamlessly|cleanly|properly|appropriately)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (compact && compact !== '-') {
        kept.push(compact);
      }
    }
  }

  return kept.join('\n');
}

function buildRefinedOutput(sourcePrompt: string, instruction: string): string {
  const cleanAddon = instruction.trim().replace(/\.+$/, '');
  const lines = sourcePrompt
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return [
      'PROJECT BRIEF: Deliver updated scope integrating the requested add-on.',
      'REQUIREMENTS:',
      `- Add-on: ${cleanAddon}.`,
      'DELIVERABLES:',
      '- Updated runnable modules verified with typecheck and build.',
    ].join('\n');
  }

  const out: string[] = [];
  let inserted = false;
  for (const line of lines) {
    out.push(line);
    if (
      !inserted &&
      /^(?:REQUIREMENTS|WORKFLOWS & DATA|PAGE SECTIONS|CATALOG & FILTERING|CORE WORKFLOWS|CORE LOOP & CONTROLS|TOOLS & SCHEMAS):/i.test(
        line
      )
    ) {
      out.push(`- Add-on: ${cleanAddon}.`);
      inserted = true;
    }
  }
  if (!inserted) {
    out.push(`- Add-on: ${cleanAddon}.`);
  }
  return out.join('\n');
}

function buildDeterministicPrompt(req: LLMGenerateRequest): string {
  if (req.operation === 'shorten') {
    return buildShortenedOutput(req.rawIdea ?? req.userPrompt, req.targetReductionPercent ?? 30);
  }
  if (req.operation === 'refine') {
    return buildRefinedOutput(
      req.rawIdea ?? req.userPrompt,
      req.followUpInstruction ?? 'follow-up refinement'
    );
  }

  const preset = getTargetPreset(req.target);
  const rawIdea = req.rawIdea ?? req.userPrompt;
  const subject = cleanSubject(rawIdea) || 'the requested software product';
  const blueprint = classifyPromptBlueprint(rawIdea, req.target);
  const seed = req.variationSeed ?? 0;
  const verb = seed % 2 === 0 ? 'Build a complete' : 'Design and ship a focused';

  if (blueprint.archetype === 'showcase') {
    const detailedExtras =
      req.mode === 'detailed'
        ? [
            `- SEO & Perf: meta/OG tags | JSON-LD | lazy images | responsive srcset | zero CLS.`,
            `- Persistence: localStorage(theme, saved/bookmarked items, contact draft).`,
          ]
        : [];
    return [
      `PROJECT BRIEF & STACK: ${verb} complete website for ${subject}. Stack: ${preset.defaultStack} | semantic HTML | strict TS.`,
      `PAGES & SURFACES:`,
      `- Chrome: sticky nav(logo, links, search/CTA, theme toggle, <768px slide drawer) | skip-link | rich footer(links, socials, newsletter).`,
      `- Sections: Hero(headline, subcopy, primary/secondary CTA, hero visual) | Offerings/Catalog Grid(category tabs, live search, sort, detail modal) | Story/Process | Social Proof(metrics, testimonials) | FAQ accordion | Contact/Booking form.`,
      `ESSENTIAL FEATURES & WORKFLOWS:`,
      `- Discovery: filter/search -> live filtered grid -> item quick-view modal(specs, gallery, CTA).`,
      `- Conversion: validated contact/booking/newsletter form -> inline field errors -> optimistic submit -> confirmation toast/state.`,
      `- Design Tokens: cohesive palette(light/dark) | expressive display + readable sans pairing | 8px spacing scale | reduced-motion compliant micro-interactions.`,
      `DATA, STATES & QUALITY:`,
      `- Models: OfferingItem(id, title, category, summary, media, metadata) | InquiryPayload(name, email, message).`,
      `- States: empty(reset filter CTA) | skeleton loading | error(retry) | form success.`,
      `- A11y: WCAG-AA contrast | full kb-nav | focus-trap modals | ARIA landmarks.`,
      ...detailedExtras,
      `DELIVERABLES:`,
      `- Complete responsive multi-section website, zero stubs/placeholders, verified with tsc --noEmit + production build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'commerce') {
    const detailedExtras =
      req.mode === 'detailed'
        ? [
            `- Account & Orders: wishlist persistence | order history list | status tracker(confirmed->packed->shipped).`,
            `- SEO & Perf: Product JSON-LD | OG tags | lazy gallery images | optimistic cart sync.`,
          ]
        : [];
    return [
      `PROJECT BRIEF & STACK: ${verb} complete e-commerce website for ${subject}. Stack: ${preset.defaultStack} | strict TS | localStorage cart/wishlist.`,
      `PAGES & SURFACES:`,
      `- Chrome: announcement bar | sticky header(logo, mega/category nav, debounced search, wishlist, cart count badge, <768px drawer) | footer(policies, newsletter).`,
      `- Views: Editorial Hero + Featured Drops | Faceted Catalog | Product Detail/Quick-View Modal | Slide-Over Cart Drawer | Multi-Step Checkout -> Order Confirmation.`,
      `ESSENTIAL FEATURES & WORKFLOWS:`,
      `- Catalog: category/size/color/price-range filters + sort(featured|price|newest) + instant search -> active filter chips + clear-all.`,
      `- Product: multi-image gallery | variant/size selector(live stock badges, OOS disabled) | specs/reviews | add-to-bag + wishlist toggle.`,
      `- Cart -> Checkout: qty +/- | remove | promo code validation | live subtotal/shipping/tax -> shipping/payment validation -> order receipt.`,
      `DATA, STATES & QUALITY:`,
      `- Models: Product(id, slug, title, price, variants[], stock, media[], rating) | CartItem(productId, variantId, qty) | Order(id, items[], totals, status).`,
      `- States: empty-bag(browse CTA) | no-results | out-of-stock | skeleton | checkout field errors | order-confirmed.`,
      `- A11y & Responsive: WCAG-AA | kb focus-trap drawers | >=44px mobile controls.`,
      ...detailedExtras,
      `DELIVERABLES:`,
      `- Complete runnable storefront with working filters, variants, cart math, checkout validation, and clean tsc + build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'paas') {
    return [
      `CONTEXT & STACK: ${verb} complete PaaS platform for ${subject}. Stack: ${preset.defaultStack}.`,
      `ROUTES & LAYOUT:`,
      `- Shell: org/project/env(preview|staging|prod) switcher | sidebar | Cmd+K search | <768px drawer.`,
      `- Views: Overview(services/health) | Deployments(timeline, build logs, rollback) | Env & Secrets | Domains/TLS | Metrics & Logs | Billing/Quotas | Team/RBAC & API Tokens.`,
      `CORE MODULES & FLOWS:`,
      `- Control/Data Plane: multi-tenant isolation | Git/image push -> idempotent build -> immutable artifact -> health-gated zero-downtime cutover -> 1-click rollback.`,
      `- Runtime & Secrets: per-env encrypted secrets vault | CPU/mem/egress quotas | min/max autoscaling | custom domain TLS provisioning.`,
      `- Observability: live SSE/WS build+runtime log stream | health probes | usage metering | audit trail.`,
      `DATA & API CONTRACTS:`,
      `- Entities: Org | Project | Environment | Deployment(status, commitSha, artifactRef) | Secret(key, encryptedVal) | Quota | AuditEvent.`,
      `DESIGN, STATES & CONSTRAINTS:`,
      `- States: queued|building|healthy|degraded|rolled-back | empty | error-retry | zero plaintext secret leaks.`,
      `ACCEPTANCE:`,
      `- Typed control-plane API, provisioning state machine, operator console, and passing typecheck + integration build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'platform') {
    return [
      `CONTEXT & STACK: ${verb} complete full-stack web platform for ${subject}. Stack: ${preset.defaultStack} | modular UI/hooks/API seams.`,
      `ROUTES & LAYOUT:`,
      `- Shell: auth/onboarding -> workspace switcher | collapsible sidebar | Cmd+K quick search | notifications | profile/settings | <768px drawer.`,
      `- Views: Overview(KPIs + activity) | Main Workspace(filterable/sortable/paginated grid + slide-over detail inspector) | Create/Edit flows | Team/RBAC | Billing/Usage | Settings.`,
      `CORE MODULES & FLOWS:`,
      `- CRUD & Search: debounced search + faceted filters + bulk actions -> optimistic create/update/archive -> undo/toast.`,
      `- Permissions & Audit: RBAC(owner|admin|member) route/action guards | immutable audit timestamps.`,
      `DATA & API CONTRACTS:`,
      `- Typed domain entities + Zod mutation validation + idempotent API calls + persistence layer.`,
      `DESIGN, STATES & CONSTRAINTS:`,
      `- Tokens: light/dark palette | tabular KPI numerals | states(empty|skeleton|error-retry|offline) | a11y(WCAG-AA, kb-nav) | zero hardcoded secrets.`,
      `ACCEPTANCE:`,
      `- Complete runnable multi-view platform verified with strict TS typecheck and production build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'game') {
    return [
      `GAME CONCEPT: ${verb} playable 2D game delivering ${subject}.`,
      `CORE LOOP & CONTROLS:`,
      `- Fixed-timestep 60fps update loop decoupled from rendering with crisp keyboard and pointer controls.`,
      `VISUALS & AUDIO:`,
      `- Procedural Canvas 2D sprites, hit particles, screen shake, and synthesized Web Audio sound effects.`,
      `PROGRESSION & SCORING:`,
      `- Escalating waves/difficulty, HUD score/lives display, pause overlay, game-over restart, and localStorage high score.`,
      `STACK: ${preset.defaultStack}.`,
      `DELIVERABLES:`,
      `- Playable zero-asset browser game verified with strict TypeScript and clean build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'mobile') {
    return [
      `APP BRIEF: ${verb} touch-first mobile app for ${subject}.`,
      `SCREENS & NAVIGATION:`,
      `- Bottom-tab navigation with primary feed, search/discovery, detail sheets, and profile/settings.`,
      `CORE FEATURES:`,
      `- Complete end-to-end mobile workflows with instant optimistic updates and swipe actions.`,
      `TOUCH & OFFLINE UX:`,
      `- Enforce >=44px touch targets, safe-area insets, haptic/visual feedback, and offline-safe local cache queue.`,
      `MOBILE STACK: ${preset.defaultStack}.`,
      `DELIVERABLES:`,
      `- Runnable mobile app screens, typed local storage layer, and verified build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'desktop') {
    return [
      `DESKTOP BRIEF: ${verb} desktop app for ${subject}.`,
      `WINDOW & MENUS:`,
      `- Multi-pane native workspace with resizable sidebar, command palette (Cmd/Ctrl+K), and keyboard menu accelerators.`,
      `CORE WORKFLOWS:`,
      `- Instant local editing, drag-and-drop file import/export, and undo/redo history.`,
      `LOCAL STORAGE & SHORTCUTS:`,
      `- Persist workspace state locally via typed IPC bridge with crash-safe autosave and global shortcut bindings.`,
      `DESKTOP STACK: ${preset.defaultStack}.`,
      `DELIVERABLES:`,
      `- Packaged desktop UI + typed IPC handlers verified with strict TypeScript and clean build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'extension') {
    return [
      `EXTENSION BRIEF: ${verb} Chrome Manifest V3 browser extension for ${subject}.`,
      `MANIFEST & PERMISSIONS:`,
      `- Declare strict MV3 manifest with minimal host permissions, activeTab scope, and keyboard shortcut commands.`,
      `POPUP & CONTENT SCRIPTS:`,
      `- Compact 380px popup with instant search, quick actions, and isolated content-script DOM injection.`,
      `STORAGE & MESSAGING:`,
      `- Typed chrome.storage.local/sync persistence and validated message passing with background service worker.`,
      `STACK: ${preset.defaultStack}.`,
      `DELIVERABLES:`,
      `- Loadable unpacked MV3 build directory verified with strict TypeScript and zero console errors.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'cli') {
    return [
      `CLI MISSION: ${verb} command-line tool for ${subject}.`,
      `COMMANDS & FLAGS:`,
      `- Clear subcommands, short/long flags, --help usage output, and --json machine-readable mode.`,
      `INPUT & OUTPUT CONTRACT:`,
      `- Support positional args, stdin piping, streaming progress feedback, and clean tabular formatting.`,
      `ERRORS & EXIT CODES:`,
      `- Actionable stderr diagnostics with deterministic POSIX exit codes (0 success, 1 runtime, 2 usage).`,
      `STACK: ${preset.defaultStack}.`,
      `DELIVERABLES:`,
      `- Executable Node CLI entry point, unit tests, and verified TypeScript build.`,
    ].join('\n');
  }

  if (blueprint.archetype === 'agent') {
    return [
      `AGENT MISSION: ${verb} AI agent workflow for ${subject}.`,
      `STACK: ${preset.defaultStack}.`,
      `TOOLS & SCHEMAS:`,
      `- Define strict Zod input/output schemas for every tool call and final structured report.`,
      `EXECUTION LOOP:`,
      `- Bounded multi-step planner/executor loop with deterministic step logging and streaming progress.`,
      `GUARDRAILS:`,
      `- Enforce max-step caps, request timeouts, abort propagation, and actionable failure envelopes.`,
      `DELIVERABLES:`,
      `- Typed agent orchestrator, validated tool contracts, and end-to-end test coverage.`,
    ].join('\n');
  }

  // Interactive application archetype
  return [
    `ROLE: Senior ${preset.label.toLowerCase()} engineer.`,
    `GOAL: ${verb} ${preset.label.toLowerCase()} for ${subject}.`,
    `STACK: ${preset.defaultStack}.`,
    `WORKFLOWS & DATA:`,
    `- Implement typed domain models and complete end-to-end user flows with instant client feedback.`,
    `- Support filtering, sorting, and clean state persistence across views.`,
    `UI STATES & CONSTRAINTS:`,
    `- Cover empty, loading, populated, and inline error recovery states with keyboard accessibility.`,
    `- Strict TypeScript (no any), modular files, and zero placeholder stubs.`,
    `DELIVERABLES:`,
    `- Runnable source modules verified with typecheck and production build.`,
  ].join('\n');
}

export class MockProvider implements LLMProvider {
  public readonly name = 'mock' as const;
  public readonly model = 'promptforge-mock-v1';
  private readonly chunkDelayMs: number;

  constructor(options?: { chunkDelayMs?: number }) {
    this.chunkDelayMs = options?.chunkDelayMs ?? (process.env.NODE_ENV === 'test' ? 0 : 18);
  }

  async generate(req: LLMGenerateRequest, signal: AbortSignal): Promise<string> {
    await delayWithAbort(this.chunkDelayMs * 4, signal);
    if (signal.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    return buildDeterministicPrompt(req);
  }

  async *stream(req: LLMGenerateRequest, signal: AbortSignal): AsyncIterable<string> {
    const fullText = buildDeterministicPrompt(req);
    const lines = fullText.split('\n');

    for (let i = 0; i < lines.length; i += 1) {
      if (signal.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const line = lines[i];
      const suffix = i < lines.length - 1 ? '\n' : '';
      // Emit each line in 2 natural chunks so streaming feels alive and chunk-boundary safe
      if (line.length > 28) {
        const midpoint = line.indexOf(' ', Math.floor(line.length / 2));
        const splitAt = midpoint > 0 ? midpoint + 1 : Math.floor(line.length / 2);
        await delayWithAbort(this.chunkDelayMs, signal);
        yield line.slice(0, splitAt);
        await delayWithAbort(this.chunkDelayMs, signal);
        yield line.slice(splitAt) + suffix;
      } else {
        await delayWithAbort(this.chunkDelayMs, signal);
        yield line + suffix;
      }
    }
  }
}
