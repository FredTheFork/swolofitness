# SWOLO design system

**Status**: living document · **Last reviewed**: 2026-12-12 · **Authority**: the visual language of both native applications

This document describes how the approved visual language is expressed in the two native clients. It is the pattern reference for anyone who adds or changes a screen. The reference is the owner-approved club profile study in `docs/preview/profile/`: an editorial page built from a handle bar, a ringed portrait, counts, a serif name, paper print tiles and a mixed square grid. ADR-071 records the decision and the token values; ADR-069 and ADR-070 record the earlier direction.

The functional authority stays with `PRODUCT_SPECIFICATION.md`. The token implementations are:

- iOS: `apps/ios/Packages/SwoloUI/Sources/SwoloUI/SwoloDesignSystem.swift`, components in `SwoloComponents.swift`
- Android: `apps/android/core/ui/src/main/kotlin/com/swolo/core/ui/theme/SwoloTheme.kt`, components in `components/`

## 1. Principles

1. **Flat warm-black canvas.** Screens sit on `ink` with no decorative light, pattern or gradient. Photography and paper tiles carry the contrast.
2. **Serif display, sans reading, mono metadata.** Three voices, each with one job. No screen mixes them beyond this rule.
3. **One warm accent.** Tan marks state, verification and focus. Wine is the only saturated colour and appears only on live marks and print tiles.
4. **Hairlines, not shadows.** Surfaces separate with a 1 px stroke at 9–16 % white. There is no elevation, blur, glow or glass.
5. **Print, not chrome.** Paper tones (`paper`, `tan`, `wine`, `ink`) are used for numbered tiles and count statements, the way the reference grid does.
6. **Five primary destinations.** A fixed bottom bar with icon-only targets and one outlined centre control. Everything else lives one level inside them.
7. **Restraint.** If an element does not communicate or act, it goes.

## 2. Tokens

Colour (identical values on both platforms):

| Token | Value | Use |
|---|---|---|
| `ink` | `#0A0A0B` | Canvas |
| `inkElevated` | `#111112` | Panels, fixed bar |
| `inkRaised` | `#17171A` | Inputs, pressed rows |
| `paper` | `#ECE8DF` | Primary action, print tile |
| `paperMuted` | `#DED9CF` | Pressed paper |
| `tan` | `#C2B39A` | Accent, verified mark, live-adjacent state |
| `tanInk` | `#191610` | Text on tan |
| `wine` | `#4B1B1E` | The one saturated print tone |
| `textPrimary` | `#F2F0EA` | Headings, values |
| `textSecondary` | `#B9B8BD` | Body support |
| `textTertiary` | `#85848A` | Metadata, inactive icons, captions |
| `textInverse` | `#17150F` | Text on paper |
| `warning` | `#D8A15C` | Needs attention |
| `danger` | `#B4473F` | Destructive, error, live dot |
| `hairline` | white 9 % | Borders and dividers |
| `hairlineStrong` | white 16 % | Control borders, avatar rings |
| `glass` | white 4 % | Pressed surface |
| `glassStrong` | white 10 % | Low-emphasis fill |

Radii: card `14`, control `9`, chip `6`, sheet `24`. Circles are reserved for portraits, live dots and index rings.

Spacing: `4 / 8 / 12 / 16 / 18 / 24 / 40`. Screen gutter is `18`; card padding is `16`; control height is `44`; the fixed bar reserves `96` (iOS, where the safe-area inset is automatic) and `116` (Android, to clear 3-button navigation) of bottom inset.

Type (Android `sp`, iOS `pt`; both scale with the system setting):

| Role | Face | Size / weight | Use |
|---|---|---|---|
| Display | Serif | 28–38 / regular, tracking −0.5 | Page title, poster line, one per screen |
| Serif title | Serif | 20–23 / regular | Detail headings, empty state, print tile |
| Section | Mono | 10 / medium, uppercase, tracking 1.1 | Section labels and eyebrows |
| Numeral | Sans | 19 / semibold, tabular | Counts and big values |
| Headline | Sans | 16 / semibold | Card titles, row emphasis |
| Body | Sans | 15 / regular | Paragraphs, row labels, bio |
| Callout | Sans | 15 / medium | Secondary actions |
| Caption | Sans | 12 / regular | Support text, notices |
| Meta | Mono | 9–10 / medium, uppercase | Stat labels, colophons, chip text |

Never use a point size outside this scale in a screen. Compose uses `MaterialTheme.typography`; SwiftUI uses `SwoloType` or `.swoloFont`. Display text is serif on both platforms; the system serif keeps the apps free of a bundled font file.

## 3. Navigation

Five primary destinations, in this order, on both platforms:

| # | Destination | Contains |
|---|---|---|
| 1 | Feed | Posts, composer, alerts (header bell on Android) |
| 2 | Explore | People, places, clubs and crews, activities, coaching |
| 3 | Moments | Camera, capture and Moment feed |
| 4 | Messages | Conversations, realtime, group creation |
| 5 | Profile | Own profile, account menu, check-ins, safety, account and sessions; the same alert list on iOS |

Rules:

- The bar is fixed to the bottom of the canvas, five icon-only targets, one hairline above it. The centre target sits in a 36 pt outlined square. It never scrolls and never gains a sixth item.
- A feature is reachable from its owning destination within one tap (Explore hub) or one tap plus a menu (Profile index).
- Secondary pages keep the bar visible on Android, and Back returns to the destination that opened them. On iOS they present over the current destination and dismiss back to it.
- Deep links map to the owning destination, then to the feature where the platform can address it. A link never lands on an unrelated screen.
- Alerts are one list with one route. Android opens them from the Feed bell; iOS from the profile handle bar. Do not describe them as a second feature.
- No destination appears twice in the primary navigation.

## 4. Components

| Component | Usage | Variants | States | Accessibility |
|---|---|---|---|---|
| `SwoloScreen` / `SwoloHeader` | Every scrolling page | With or without eyebrow and trailing actions | — | Heading is the first element in reading order |
| `SwoloCard` | Grouping related content | Default, padded list | — | Not focusable itself; children are |
| `SwoloSectionHeader` | Mono section label with rule | Optional text action | — | Label is a heading |
| `SwoloPrimaryButton` | The one main action on a screen | Busy | Default, pressed, disabled, loading | 44 pt/dp height, label states the action |
| `SwoloSecondaryButton` | Alternative or destructive-neutral action | With icon | Default, pressed, disabled | Hairline border, matches primary height |
| `SwoloIconButton` | Header and bar action | — | Default, pressed | Required label; 44×44 minimum |
| `SwoloChip` | Filter, tag, selection | Selected inverts to paper | Default, selected, disabled | Exposes selected state |
| `SwoloFieldStyle` / `SwoloField` | Text input | Single and multi-line | Empty, focused, filled, error, disabled | Label is the field name |
| `SwoloListRow` | Destination inside a card | Icon, value | Default, pressed | Whole row is the target, at least 44 pt/dp |
| `SwoloDivider` | Separation inside a card | — | — | Decorative |
| `SwoloStat` | Compact stat | Inverse | — | Value then label |
| `SwoloAvatar` / `SwoloCrestAvatar` | Member image | Initials fallback, tan ring | Loaded, fallback | Described by the adjacent name |
| `SwoloPosterTile` | Print tile | `ink`, `tan`, `paper`, `wine` | — | Real content only; not a button by itself |
| `SwoloEmptyState` | No content | Icon | — | Title and message in one group |
| `SwoloNotice` | Inline status | Error, neutral | — | Announced when it appears |
| `SwoloTabBar` / `SwoloBottomBar` | Primary navigation | Exactly five items, outlined centre | Selected, unselected | A label, the tab role and a selected trait on every target |

Do:

- Compose a screen from these components before writing a new surface.
- Use one serif display title per screen, with mono metadata above it and a hairline below.
- Put real counts and real statements on poster tiles. Never invent a number or a quote.
- Let text wrap rather than shrink below the readable scale.
- Keep 44×44 (iOS) / 48×48 dp (Android) touch targets.

Do not:

- Add gradients, glows, blur, glass, coloured shadows or extra accent colours.
- Use mint, teal or pastel gradients. The earlier mint accent is retired.
- Put a label on the bottom bar; the icon plus its accessibility label is enough.
- Add a card just to fill an empty screen. Use composition, spacing and one clear action.
- Use emoji as icons or decoration.

## 5. Screen coverage

Every existing screen is styled by the token and component layer and keeps its behaviour:

Feed · Explore hub · Discover (people, partner, groups, connections, invites, privacy, search) · Venues and map · Venue detail · Clubs and crews · Club, crew, channel and post detail · Events and activities · Event detail, create, edit, recap, album · Trainers and coaching · Coaching detail and qualification · Messages and conversation · Moments and camera · Check-ins · Profile and member profile · Alerts · Safety centre · Account, sessions, consents, legal, notifications · Onboarding · Auth, verification, recovery.

The profile is the reference composition: handle bar, ringed portrait, a row of counts, a tan print tile with the member's real season counts, serif name, location and bio, two actions, a horizontal index of ringed destinations, interest chips and the account sections below. Sections use `SwoloCard`, mono labels and hairline dividers. A screen without a direct reference borrows the closest pattern: lists use hairline rows, detail pages use the masthead plus panels, forms use `SwoloField` and one paper action.

Platform modal dialogs (post composer, share, topic picker, destructive confirmations) keep Material and UIKit form controls, but their colours come from the shared scheme and their actions use the shared paper and hairline treatment. They are the one documented exception to the component set: system dialogs must remain native, focus-trapped and accessible.

## 6. Verification

The token and component layer, the five-destination shell and the profile composition are implemented on both platforms. Android is compiled in this environment; iOS is source-only here and has not been compiled or rendered. See `PHASE_PROGRESS.md` for the current evidence status.
