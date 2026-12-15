# UI review

Round 2 pass over the Windows app. Every screen and reachable state is inventoried in
`docs/ui-checklist.md`, shot by the app's own visual harness (`scripts/visual.sh`) at
1440 × 900 and at the app's narrow 760 × 520, in both the dark and the light scheme,
and reviewed against the real token values.

The 30 picture sets are in `docs/screenshots/` (120 files). Each set has four files:
the dark normal picture (`NAME.png`), the light normal picture (`NAME-light.png`),
the dark narrow picture (`NAME-narrow.png`) and the light narrow picture
(`NAME-narrow-light.png`). The four README names stay valid: `01-console.png`,
`02-running-session.png`, `03-settings.png` and `04-first-run.png`.

The matrix has 118 screen × state rows (472 capture cells): **202 shot cells**, **222
manual cells** and **48 not-applicable cells**. Every manual cell has a one-line
reason in `docs/ui-checklist.md`. Round 1 had 106 shot / 306 manual / 60 N/A cells;
this pass converted 24 more rows (96 cells) to real pictures.

## Contrast

Measured from the WinUI 3 tokens in `themes/winui.ts` and `theme.json`: each text
colour is composited over the actual surface it paints on (the modal, overlay and
inverse surfaces are alpha-composited over the window background). Normal text is
held to 4.5:1; non-text indicators (focus ring, selected-row bar, status dot, button
fill, input edge) to 3:1. All active text passes in both schemes, and the disabled
face now also passes 4.5:1.

The lowest active text pair is `success / chrome` at **4.55:1** in light (the
"Connected" status). `warning / accent` moved from 4.53:1 to **4.93:1** in light and
is no longer the tightest pair. The disabled label / disabled face moved from
2.55:1 light / 2.94:1 dark to **4.75:1 light / 4.98:1 dark**. The lowest non-text
indicator is the input edge on the field ground at 3.52:1 in light. All focus rings
are at least 8.30:1.

| Text / indicator pair | Light | Dark | Min | Result |
| --- | ---: | ---: | ---: | --- |
| foreground / background | 15.68 | 16.29 | 4.5 | pass |
| foreground / card | 16.82 | 14.16 | 4.5 | pass |
| foreground / surface | 16.82 | 14.16 | 4.5 | pass |
| foreground / accent (inline code, selected row) | 14.47 | 12.82 | 4.5 | pass |
| foreground / muted (neutral badge) | 15.00 | 17.04 | 4.5 | pass |
| foreground / chrome (title bar) | 14.56 | 17.40 | 4.5 | pass |
| foreground / tint.warning (busy, approval) | 15.82 | 11.92 | 4.5 | pass |
| foreground / modal (sheet, dialog) | 15.68 | 16.29 | 4.5 | pass |
| foreground / overlay (toast) | 16.82 | 14.16 | 4.5 | pass |
| foreground / inverse (tooltip title) | 16.82 | 14.16 | 4.5 | pass |
| @foreground 72% / inverse (tooltip preview) | 6.77 | 8.09 | 4.5 | pass |
| mutedForeground / background | 6.03 | 10.15 | 4.5 | pass |
| mutedForeground / card | 6.46 | 8.82 | 4.5 | pass |
| mutedForeground / accent (selected row time) | 5.56 | 7.98 | 4.5 | pass |
| mutedForeground / muted | 5.76 | 10.61 | 4.5 | pass |
| mutedForeground / tint.warning | 6.08 | 7.42 | 4.5 | pass |
| mutedForeground / chrome (neutral status) | 5.59 | 10.84 | 4.5 | pass |
| mutedForeground / modal (sheet hint) | 6.03 | 10.15 | 4.5 | pass |
| mutedForeground / field ground (placeholder) | 6.46 | 10.15 | 4.5 | pass |
| foreground / field ground (input text) | 16.82 | 16.29 | 4.5 | pass |
| faint / background (Thinking label) | 4.96 | 5.51 | 4.5 | pass |
| faint / card | 5.32 | 4.79 | 4.5 | pass |
| brand / background (link, cursor) | 8.99 | 12.17 | 4.5 | pass |
| brand / card (link in card) | 9.64 | 10.57 | 4.5 | pass |
| brand / accent | 8.30 | 9.57 | 4.5 | pass |
| success / chrome (Connected) | 4.55 | 8.57 | 4.5 | pass |
| warning / chrome (Connecting) | 4.96 | 13.18 | 4.5 | pass |
| destructive / chrome (Connection failed) | 4.74 | 8.57 | 4.5 | pass |
| success / background | 4.90 | 8.03 | 4.5 | pass |
| warning / background | 5.34 | 12.34 | 4.5 | pass |
| warning / accent (selected row reason) | 4.93 | 9.71 | 4.5 | pass |
| warning / tint.warning (action needed badge) | 5.39 | 9.03 | 4.5 | pass |
| destructive / background | 5.10 | 8.03 | 4.5 | pass |
| destructive / card (menu delete) | 5.47 | 6.97 | 4.5 | pass |
| destructive / accent | 4.71 | 6.32 | 4.5 | pass |
| destructive / tint.destructive (setup error) | 4.79 | 6.61 | 4.5 | pass |
| primaryForeground / primary (Send) | 6.31 | 11.67 | 4.5 | pass |
| unread badge: LOGO_INK / LOGO_CLAW | 6.45 | 6.45 | 4.5 | pass |
| avatar initial: LOGO_CLAW / LOGO_INK | 6.45 | 6.45 | 4.5 | pass |
| disabled label / disabled face | 4.75 | 4.98 | 4.5 | pass |
| focus ring: brand / background | 8.99 | 12.17 | 3.0 | pass |
| focus ring: brand / card | 9.64 | 10.57 | 3.0 | pass |
| focus ring: brand / accent | 8.30 | 9.57 | 3.0 | pass |
| selected row bar: brand / accent | 8.30 | 9.57 | 3.0 | pass |
| status dot success / chrome | 4.55 | 8.57 | 3.0 | pass |
| status dot warning / chrome | 4.96 | 13.18 | 3.0 | pass |
| status dot destructive / chrome | 4.74 | 8.57 | 3.0 | pass |
| primary fill / background (Send) | 5.68 | 9.06 | 3.0 | pass |
| input edge / field ground | 3.52 | 5.79 | 3.0 | pass |

The light `warning` token is now `oklch(0.51 0.12069 65.216)` (it was 0.53) and the
tracked root `theme.json` carries the same value. The disabled surface tokens in
`themes/winui.ts` are now lighter in light (`oklch(0.94912 0 0)` face, `oklch(0.52 0 0)`
label, `--input` edge) and brighter in dark (`oklch(0.28502 0 0)` face,
`oklch(0.68 0 0)` label, `--input` edge); disabled controls still read as disabled
without dropping below 4.5:1.

## Closed P3 items

All 10 open P3 items from round 1 are closed in shared components and tokens:

1. **Gear focus fill looked selected.** The selected ghost `IconButton` now uses
   WinUI's brand tint face and brand ink, while the unselected hover/focus fill stays
   neutral. The visual helper also re-enters and leaves the gear after closing the
   sheet, because the sheet opens over the gear and leaves its hover face stuck
   otherwise. Closed sheets now show a calm gear in `05`, `06`, `07`, `09` and `17`.
2. **Settings panel covered the window controls.** `SheetContent` / `sheetPanel` take
   a `topInset`; `ChatWindow` passes `topInset={48}` so the panel and scrim start
   below the 48px title bar in `03-settings`, `22-settings-hover`, `23-settings-focus`
   and `24-tooltip-info`. The title bar, status and window controls stay visible.
3. **Attention rows showed the latest message while Recent rows showed the session
   name.** One rule now applies to every row, including attention and running rows:
   the primary label is the session name, and the preview stays in the tooltip.
   `SidebarEntry`, `SessionButton` and `SessionRow` no longer carry title/first/last
   modes; the first-message fetch effect and state import were removed from
   `ChatWindow` (`19-focus-ring` shows the tooltip preview on a focused row).
4. **Empty search had no artwork or clear next step.** The sidebar empty state now
   uses the shared `Empty` parts with a `SearchX` icon, the title "No matching chats",
   the description "Try a different name or clear the filter." and the secondary
   `Reset filter` button, compact and centered in the sidebar (`07-search-empty`).
   "No chats yet" uses the same structure.
5. **"Remote commands" copy ran to three lines.** `NodeSettings` now uses the
   two-sentence copy: "Any paired gateway can run commands as your Windows user.
   Enable only for gateways you trust." It fits two lines in both widths (`03`).
6. **`warning`/`accent` was 4.53:1 in light.** The light warning token is 0.51
   luminance; `warning / accent` is 4.93:1, `warning / background` 5.34:1,
   `warning / chrome` 4.96:1 and `warning / tint.warning` 5.39:1. `28-approval`
   exercises the approval reason on a selected row in both schemes.
7. **Disabled surfaces were too low contrast.** The disabled face/label tokens now
   measure 4.75:1 light and 4.98:1 dark (the disabled Send and setup fields are
   visible in `01`, `30`). The disabled row is no longer marked exempt.
8. **Composer focus ring was too heavy.** `fieldFocusRing()` in
   `lib/ui/field-edge.ts` uses the shared 2px brand outline at offset -1 rather than
   the double ring; `ChatWindow` uses it on the composer's outer field
   (`09-composer-draft`).
9. **Code block width was wrong.** The ghost bubble content now takes `width: 100%`,
   so fenced code fills the message column while the artifact card stays capped at
   540px (`06-rich-content`).
10. **Archive icon was too small.** The artifact tile is 36px with an 18px glyph; its
    download and copy actions moved from `xs` to `sm` with the shared pointer hit
    slop (`06-rich-content`).

## Hit areas

`feedback.touchSlop` now targets `Math.max(hitTarget(), platform.desktop ? 32 : 0)`,
so buttons, icon buttons, rounds, tabs and toggles get at least a 32pt pointer hit
target; switches use the same 32pt minimum in `switchHitSlop`. The message copy
control and the settings info trigger add 4pt slop around their 24pt boxes, and the
artifact action buttons move to the 24pt `sm` size with 4pt slop (32pt total). The
visible geometry stays compact; the hit target is larger.

## Defects found while re-shooting

- **Gear hover stuck after closing Settings.** When the sheet opened over the gear,
  the gear kept its hover face after the sheet closed, even after moving the pointer.
  Re-entering and leaving the gear clears it; `clearHover` in the visual helper now
  does that and rests on the disabled Send button (which paints no hover face). The
  earlier round-2 shots showed the grey gear in `05`, `06`, `07`, `09`, `17`; the
  final full run is clean.
- **Approval fixture triggered at the wrong time.** Keying the approval event to
  Scratchpad's history fired it in `01-console` because the console flow opens the
  empty Scratchpad chat. The fixture now keys it to Keyboard audit; the approval flow
  expands Recent with Show more, opens Keyboard audit and captures the resulting row
  and card. Earlier pictures stay free of the approval.
- **Endpoint tooltip was unreachable from the keyboard and blocked by the title bar
  drag region.** The status wrapper now opts out of window drag
  (`desktop={{ windowDrag: false }}`), is focusable, and shows the shared focus ring;
  `21-tooltip-status` captures the endpoint tooltip on focus.
- **Settings info tooltip covered the sheet title.** It opened above the info trigger
  over "Settings"; it now opens below it, and the info trigger has a focus ring
  (`24-tooltip-info`).
- **Row hover wash was too faint to read.** At 3.5% foreground alpha the row hover
  disappeared in the dark screenshot; it is now 7% (the `18-row-hover` narrow pair
  shows the wash and the preview tooltip).
- **Synthetic hover misses sidebar rows at 1440 in this harness.** The attached
  window's pointer reaches sidebar buttons at 1440 (Show more, Sort), but not the
  session rows, which do receive hover at 1040 × 720 and at the 760 × 520 narrow size;
  the app's hover code is unchanged. The normal `18-row-hover.png` and
  `18-row-hover-light.png` therefore match `01-console`; the hover state is verified
  in the narrow pair. This is a harness limitation, not a visual result.
- **Root `theme.json` still had the old warning token.** After changing
  `themes/winui.ts`, the tracked `theme.json` still carried `oklch(0.53 …)`. Synced
  to `oklch(0.51 …)` before measuring contrast.
- **Attached-window synthetic hover does not open a pointer tooltip.** `app.hover`
  moves a synthetic pointer and triggers hover faces, but the native hover-rest that
  opens a tooltip does not happen in this harness. The tooltip captures use the
  keyboard-focus path (`19`, `21`, `24`); the tooltip `hover` row stays manual with
  that reason.
- **Default sidebar has seven recent chats.** Adding the Screenshot review demo shifts
  the default fold to "Show 2 more" in `01-console`; while Packaging runs, Recent has
  six rows and the fold is "Show 1 more". The approval flow expands Recent first, so
  `28-approval` shows every recent row under Needs attention. The checklist and README
  use those counts.

## Per-image review

- **01-console** — app at rest on the empty Scratchpad pane. Sidebar has Needs
  attention (Release brief, unread 2) and seven Recent rows folded to "Show 2 more";
  selected row has the accent fill and brand bar, gear is calm, disabled Send uses the
  new readable disabled face. No approval is present.
- **02-running-session** — Packaging mid-run. "RUNNING" group with cyan dot, streaming
  reply, Stop beside the composer. Light and narrow keep the same layout.
- **03-settings** — Settings sheet below the 48px title bar; window controls visible;
  gear shows the selected brand tint; Remote commands copy fits two lines; switches
  and connection section read in order.
- **04-first-run** — clean first-run card with matching ground, 16px rhythm, title
  weight, token radii and the 48px title bar.
- **05-session** — Window tour transcript. Every row shows its session name; attentive
  Release brief shows "Release brief" with preview only in the tooltip; calm gear.
- **06-rich-content** — Build notes with full-width fenced `tsx` block and the
  `build.zip` artifact card. Archive tile is 36px with an 18px glyph, and the download
  and copy buttons have readable 24px boxes plus slop.
- **07-search-empty** — focused search with "no such chat": SearchX artwork, "No
  matching chats", the next-step line and Reset filter, centered compact. Sidebar has
  an empty-list state, not a dead end.
- **08-sidebar-collapsed** — sidebar hidden; transcript and composer full width; the
  collapse button shows its selected state; disabled Send reads clearly.
- **09-composer-draft** — draft with caret, enabled Send; the composer ring is a
  single clean brand outline (no double border).
- **10-hover-send** — pointer on Send; enabled Send keeps its primary fill with the
  hover face, composer focused.
- **11-setup-change** — setup reached from Settings with Retry existing profile; same
  ground, rhythm, title and 48px bar.
- **12-setup-filled** — address, token, name filled; last field focus line; Connect
  enabled.
- **13-setup-plaintext** — ws:// address; unencrypted-host consent switch above the
  actions; fits both widths.
- **14-setup-error** — Connect with no token; destructive validation box with readable
  text and unchanged fields.
- **15-search-match** — search "Build" keeps Build notes and hides non-matching rows;
  focused search and Clear search show the filtered list.
- **16-more-sessions** — Recent expanded with Show more while Packaging runs; the
  last hidden row, Keyboard audit, appears below the first five.
- **17-sort-oldest** — sort flips to "Oldest first" with the up arrow; Recent rows run
  from Keyboard audit to Build notes.
- **18-row-hover** — pointer on Window tour while Scratchpad is selected; the narrow
  pair shows the unselected row's neutral 7% hover wash and its preview tooltip. The
  normal pair matches `01-console` because the attached harness does not deliver
  pointer hover to sidebar rows at 1440 (see Defects).
- **19-focus-ring** — keyboard focus on the Changelog draft row: 2px brand ring around
  the row and the preview tooltip opened from focus, overlapping the list as a
  tooltip should.
- **20-message-copy-hover** — pointer on the Window tour assistant turn's Copy
  message control; the control is visible with its hover face and 32pt hit target.
- **21-tooltip-status** — keyboard focus on the status pill: focus ring around the
  status and the endpoint tooltip showing `gateway.example.invalid`.
- **22-settings-hover** — Settings sheet with the pointer on Change gateway; hover
  face is visible, gear stays selected, title bar stays uncovered.
- **23-settings-focus** — keyboard focus on Close settings; clear 2px focus ring in
  the sheet header, controls still below the title bar.
- **24-tooltip-info** — keyboard focus on the thinking info trigger: ring around the
  info target and the thinking-hint tooltip below it, title "Settings" readable.
- **25-image** — Screenshot review transcript with the inline PNG preview, filename
  and download/copy actions; image has a zoom cursor and 8px container corners.
- **26-image-viewer** — viewer open at fit-to-window size with filename caption,
  close control focused, backdrop scrim and full-resolution 2x demo image.
- **27-image-viewer-hover** — pointer on Close image viewer: the close control's hover
  face reads clearly against the viewer header.
- **28-approval** — Keyboard audit row moved to Needs attention with the "Approval
  needed" reason in warning ink on the selected accent fill; approval card shows
  badge, command and Deny / Allow once; Send stays disabled below.
- **29-setup-hover** — setup filled with pointer on Connect: enabled primary button
  shows its hover face; Name field has focus line.
- **30-setup-busy** — Connecting… status bar, disabled fields and disabled Connect
  in the readable disabled face; busy state holds a stable frame.

## What remains manual

`docs/ui-checklist.md` lists all 222 manual cells with a one-line reason each. They
cover: gateway-only states (no chats, offline/connection failed, send failure, older
history, expired/denied approval branches), transient frames (loading list/history/
config, new chat creating, sending, decoding), native surfaces the main-window
capture does not include (tray panel, session context menu, delete and forget alert
dialogs), native picker/PNG failures, file-system write failure, destructive forget
section for a shell-managed gateway, shared focus rings not staged twice on every
control, and the pointer hover-rest row for tooltips (the same tooltips are captured
through keyboard focus).
