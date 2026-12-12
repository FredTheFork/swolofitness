# SWOLO design system

**Status**: living document · **Last reviewed**: 2026-12-12 · **Authority**: the visual language of both native applications

This document describes how the reference-driven visual language is expressed in the two native clients. It is the pattern reference for anyone who adds or changes a screen. The reference images themselves are owner-supplied and are not vendored; ADR-069 and ADR-070 record what they establish.

The functional authority stays with `PRODUCT_SPECIFICATION.md`. The token implementations are:

- iOS: `apps/ios/Packages/SwoloUI/Sources/SwoloUI/SwoloDesignSystem.swift`, components in `SwoloComponents.swift`
- Android: `apps/android/core/ui/src/main/kotlin/com/swolo/core/ui/theme/SwoloTheme.kt`, components in `components/`

## 1. Principles

1. **Near-black, flat canvas.** Screens sit on `ink` with no decorative light, pattern or gradient. Photography carries the colour.
2. **One accent.** Mint is a state colour (active, live, positive) and never decoration.
3. **Number-led hierarchy.** Large heavy numerals, small uppercase metadata, generous space. A screen is read in one pass.
4. **Hairlines, not shadows.** Surfaces separate with a 1 px 8–10 % white stroke and a small radius step, never with elevation or glow.
5. **Five primary destinations.** Everything else lives one level inside them. No bottom bar with a scrolling list of features.
6. **Restraint.** If an element does not communicate or act, it goes.

## 2. Tokens

Colour (identical values on both platforms):

| Token | Value | Use |
|---|---|---|
| `ink` | `#09090B` | Canvas |
| `inkElevated` | `#121316` | Cards, floating bar |
| `inkRaised` | `#1B1D21` | Inputs, selected tile |
| `paper` | `#F4F4F1` | Primary action, inverse surface |
| `paperMuted` | `#E3E3DF` | Secondary inverse surface |
| `textPrimary` | `#F6F6F4` | Headings, values |
| `textSecondary` | `#9BA0A6` | Body support |
| `textTertiary` | `#686E75` | Metadata, inactive icons, captions |
| `textInverse` | `#0B0B0D` | Text on paper |
| `accent` | `#7BEEE0` | Active state, focus, positive status |
| `warning` | `#F5B942` | Needs attention |
| `danger` | `#FF5F56` | Destructive, error |
| `hairline` | white 10 % | Borders and dividers |
| `glass` | white 5 % | Low-emphasis surface |
| `glassStrong` | white 14 % | Pressed or hover surface |

Radii: card `26`, control `16`, sheet `30`, pill `999`.

Spacing: `4 / 8 / 12 / 16 / 20 / 24 / 40`. Screen gutter is `20`; card padding is `18`; control height is `54`; the floating bar reserves `108` of bottom inset.

Type (Android `sp`, iOS `pt`; both scale with the system setting):

| Role | Size / weight | Use |
|---|---|---|
| Display | 42 / Black, tracking −1.8 | Screen title, one per screen |
| Numeral | 34 / Black, tabular | Metrics, counts, big values |
| Headline | 20–24 / Bold | Section and card titles |
| Body | 15 / Regular | Paragraphs, row labels |
| Callout | 15 / Medium | Controls, secondary actions |
| Label | 12 / Semibold, tracking 1.4, uppercase | Eyebrows, metadata |

Never use a point size outside this scale in a screen. Compose uses `MaterialTheme.typography`; SwiftUI uses `SwoloType` or `.swoloFont`.

## 3. Navigation

Five primary destinations, in this order, on both platforms:

| # | Destination | Contains |
|---|---|---|
| 1 | Feed | Posts, composer, alerts (header bell on Android) |
| 2 | Explore | People, places, clubs and crews, activities, coaching |
| 3 | Moments | Camera, capture and Moment feed |
| 4 | Messages | Conversations, realtime, group creation |
| 5 | Profile | Own profile, account menu, check-ins, safety, account and sessions; the same alert list on iOS, which has no feed bell |

Rules:

- The bar is a floating capsule, five icon-only targets, active destination on a raised tile. It never scrolls and never gains a sixth item.
- A feature is reachable from its owning destination within one tap (Explore hub) or one tap plus a menu (Profile card).
- Secondary pages keep the bar visible on Android, and Back returns to the destination that opened them. On iOS they present over the current destination and dismiss back to it.
- Deep links map to the owning destination, then to the feature where the platform can address it. A link never lands on an unrelated screen.
- Alerts are one list with one route. Android opens them from the Feed bell; iOS opens them from the profile account card. Do not describe them as a second feature.
- No destination appears twice in the primary navigation.

## 4. Components

| Component | Usage | Variants | States | Accessibility |
|---|---|---|---|---|
| `SwoloScreen` / page header | Every scrolling page | With or without eyebrow and trailing actions | — | Heading is the first element in reading order |
| `SwoloHeader` | Page title | Eyebrow, trailing icon buttons | — | Title is a heading; icon buttons carry labels |
| `SwoloCard` | Grouping related content | Default, padded list | — | Not focusable itself; children are |
| `SwoloPrimaryButton` | The one main action on a screen | Busy | Default, pressed, disabled, loading | 54 pt/dp height, label states the action |
| `SwoloSecondaryButton` | Alternative or destructive-neutral action | With icon | Default, pressed, disabled | Matches primary height |
| `SwoloIconButton` | Header action | Circle, 44 pt/dp | Default, pressed | Required label; 44×44 minimum |
| `SwoloChip` | Filter, tag, selection | Selected inverts to paper | Default, selected, disabled | Exposes selected state |
| `SwoloField` / `SwoloFieldStyle` | Text input | Single and multi-line | Empty, focused, filled, error, disabled | Label is the field name; keyboard type set per field |
| `SwoloListRow` | Destination inside a card | Icon, value | Default, pressed | Whole row is the target, at least 44 pt/dp |
| `SwoloDivider` | Separation inside a card | — | — | Decorative |
| `SwoloStat` | Compact stat inside a header | Inverse | — | Value then label |
| `SwoloAvatar` | Member image | Initials fallback | Loaded, fallback | Described by the adjacent name |
| `SwoloEmptyState` | No content | Icon | — | Title and message in one group |
| `SwoloNotice` | Inline status | Error, neutral | — | Announced when it appears |
| `SwoloBottomBar` / `SwoloTabBar` | Primary navigation | Exactly five items | Selected, unselected | A label, the tab role and a selected trait on every target |
| `SwoloHeroBackdrop` / `SwoloCanvasBackground` | Photographic hero, flat canvas | — | — | Decorative image is not announced |

Do:

- Compose a screen from these components before writing a new surface.
- Use one display title per screen.
- Let text wrap rather than shrink below the readable scale.
- Keep 44×44 (iOS) / 48×48 dp (Android) touch targets.

Do not:

- Add gradients, glows, coloured shadows or extra accent colours.
- Nest a card inside a card more than one level.
- Put a label on the floating bar; the icon plus its accessibility label is enough.
- Add a card just to fill an empty screen. Use composition, spacing and one clear action.
- Use emoji as icons or decoration.

## 5. Screen coverage

Every existing screen is styled by the token and component layer and keeps its behaviour:

Feed · Explore hub · Discover (people, partner, groups, connections, invites, privacy, search) · Venues and map · Venue detail · Clubs and crews · Club, crew, channel and post detail · Events and activities · Event detail, create, edit, recap, album · Trainers and coaching · Coaching detail and qualification · Messages and conversation · Moments and camera · Check-ins · Profile and member profile · Alerts · Safety centre · Account, sessions, consents, legal, notifications · Onboarding · Auth, verification, recovery.

A screen without a direct reference borrows the closest pattern: lists use cards and rows, detail pages use the page header plus cards, forms use `SwoloField` and one primary action.

## 6. Verification

The token and component layer, the five-destination shell and the new hub are implemented on both platforms. Android is built and exercised in the demo emulator; iOS is source-only in this environment and has not been compiled or rendered. See `PHASE_PROGRESS.md` for the current evidence status.
