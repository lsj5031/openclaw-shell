# UI review

Round 2, round 3, round 4 and round 5 passes over the Windows app. Every screen and reachable
state is inventoried in `docs/ui-checklist.md`, shot by the app's own visual harness
(`scripts/visual.sh`) at 1440 × 900 and at the app's narrow 760 × 520, in both the
dark and the light scheme, and reviewed against the real token values. Round 3 is a
designer critique of the finished screens: every picture was looked at before the
docs were re-read, and findings were graded P1/P2/P3. Round 4 and round 5 are the next
designer critiques of the same 120 pictures; their findings and fixes are below.

The 30 picture sets are in `docs/screenshots/` (120 files). Each set has four files:
the dark normal picture (`NAME.png`), the light normal picture (`NAME-light.png`),
the dark narrow picture (`NAME-narrow.png`) and the light narrow picture
(`NAME-narrow-light.png`). The four README names stay valid: `01-console.png`,
`02-running-session.png`, `03-settings.png` and `04-first-run.png`.

The matrix has 118 screen × state rows (472 capture cells): **206 shot cells**, **218
manual cells** and **48 not-applicable cells**. Every manual cell has a one-line
reason in `docs/ui-checklist.md`. Round 1 had 106 shot / 306 manual / 60 N/A cells;
this pass converted 24 more rows (96 cells) to real pictures.

## Round 5 designer critique

Round 5 looked at all 120 pictures from the round-4 set. It fixed 26 round-5
findings (7 P1 and 19 P2) at the shared layer: the switch and its theme surface, the
tooltip placement rules, one focus-ring token, the disabled input ink, the primary
button hover and the scrim. All 120 pictures were then re-shot at both widths in both
themes.

### P1 findings fixed in shared components

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 1 | 03, 22, 23, 24, 13 and every switch | Off toggles looked on; on state was not distinct. | `themes/winui.ts`: `surfaces.accent` now carries `background: "primary"`, so the on track paints brand; the off track stays inset grey with the knob at the left. `13-setup-plaintext` now captures the **on** state (brand track, knob right); every other switch shot shows off. |
| 2 | 30-setup-busy | Disabled inputs showed filled values in the disabled grey, like placeholders. | `lib/ui/field-look.ts` `fieldTextClass` always uses `colors.foreground`; the placeholder stays `colors.faint`. Address, token dots and Name keep normal ink while disabled. |
| 3 | 09-composer-draft, 08-sidebar-collapsed, all transcript shots | Blank draft window and no session name in the transcript. | `windows/ChatWindow.tsx`: a 40px session header at the top of the transcript column always shows the active chat's name; an empty conversation with a draft shows the light hint "Enter sends · Shift+Enter adds a line." |
| 4 | 21-tooltip-status, 24-tooltip-info, 18-row-hover | Tooltip over the search field, over Connection and outside the drawer; preview detached and covering the composer at narrow. | One placement rule: status opens to the right in the title bar, the settings info opens above its trigger inside the drawer, the row preview opens beside the row on the right with a 150px bottom flip and 8px collision padding, and includes the session name above the preview. |
| 5 | 22, 23, 24, 19, inputs | Three focus-ring looks (cyan, cyan-white double, white boxes, cyan field border). | `themes/winui.ts`: `feedback.focus` is one `outline`, 2px, offset -2; `feedback.focusRing` defaults to brand ink and `focusRingClass` to the brand tone; `field.focus.line` is false and `fieldFocusEdge` uses the same ring without tinting the rest border. |
| 6 | 26-image-viewer | Two nested frames and the image clipped at narrow. | `InlineImage`: no inner border on the image; `fitWidth` leaves margin for the card (0.9 × width - 48, 0.9 × height - 88 × ratio), so the picture fits inside the single dialog card at both widths. |
| 7 | 26, 27, 03, 22 | Viewer scrim stopped at the transcript; Settings had a scrim only in light. | The viewer mounts in a root `Overlay`, so one scrim covers the whole window; `SheetContent` no longer insets its backdrop under the title bar, and the WinUI scrim is `oklch(0 0 0 / 0.45)` in both schemes. |

### P2 findings fixed in shared components

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 8 | 11 versus 12, 13, 14, 29, 30 | Setup subtitle and actions differed between the saved-gateway and first-run windows. | The setup flows except `04-first-run` now run in the console window through **Settings → Change gateway**, so every saved-profile shot has the same subtitle and "Use saved gateway" action; `04-first-run` remains the clean first-run case. |
| 9 | 13-setup-plaintext | Plaintext switch placement and host naming. | The switch stays above the primary **Connect** action and its label names the host; verified above the actions. |
| 10 | 14-setup-error | Duplicate red band far from the token field. | The token validation error replaces the hint directly under Gateway token; the far band is no longer drawn for it. |
| 11 | 12, 13, 29 | Filled inputs looked focused. | Filled fields rest on the neutral `input` edge; only the focused field wears the single 2px inset brand ring. |
| 12 | 29-setup-hover, 10-hover-send | No visible hover on primary buttons. | `feedback.hover.faceOpacity` in WinUI is 0.84, so filled buttons step visibly from their rest face (measured ~10–15% colour change); the pressed accent state remains. |
| 13 | 30-setup-busy, 02-running-session | No cancel or progress while connecting. | Setup shows an indeterminate `Progress` bar and a **Cancel** action while busy (first run cancels the attempt and keeps typed values; saved profile keeps **Cancel and use saved gateway**). The running composer shows the same indeterminate bar above Stop. |
| 14 | 02-running-session | Three responding signals and an off-palette caret on its own line. | The streaming caret is inline at the end of the last text block in the text ink (same in both themes); **Responding** / **Starting** text is no longer displayed, leaving the placeholder and caret. |
| 15 | 06-rich-content | Two unlabelled artifact icon buttons with different weights. | Download and Copy are labelled secondary `Button`s with the same face, border, hover and 32pt target; compact inline images use the same pair. |
| 16 | 15-search-match | Whole title coloured on a match. | `SessionButton` colours only matched substrings in brand ink; the rest stays foreground ink. |
| 17 | 16-more-sessions | Show more disappeared and could not collapse. | `SidebarEntryView` keeps the row visible after expansion as **Show less**, which resets the group to the first five rows. |
| 18 | 17-sort-oldest | Unlabelled arrow with a filled hover square. | The sort control is a labelled ghost `Button` reading **Newest** or **Oldest** with its arrow and the same accessible label. |
| 19 | 09, 10, 28 narrow | Cut rows with no fade or visible scroll. | The sidebar list uses an always-mode thin scrollbar (`ScrollbarTheme`) and a 24px bottom fade above the edge. |
| 20 | 03-settings | Unequal copy for the two command switches. | `NodeSettings` gives each switch one line: "Paired gateways can run commands on this PC." and "Also allow cmd, PowerShell, or bash." |
| 21 | 28-approval | Olive panel, low-contrast text, duplicate "action needed" badge, no keyboard path. | The approval card is `colors.card` with a warning border, the badge is removed, and `ApprovalCard` focuses **Deny** with a visible 2px brand ring when the approval appears: Enter denies, Tab reaches **Allow once**, Enter allows. |
| 22 | 25-image | Different hover treatments and low contrast on the filename row icons. | The compact filename row now uses the same labelled secondary Download and Copy buttons as cards. |
| 23 | 13-setup-plaintext | Curly quotes around "OpenClaw Shell". | All UI copy uses straight quotes and apostrophes; the setup footer and delete dialog were updated. |
| 24 | 03, 22 | Settings ended at a fixed point with no scroll. | The inner settings `Scroll` grows and shrinks in the sheet (`flexGrow: 1, minHeight: 0`) with an always-mode scrollbar; `App.test` covers scrolling on a small window. |
| 25 | 08-sidebar-collapsed | Disabled Send differed by width. | The single disabled face is verified in all four shots (filled grey face, `input` edge, disabled ink). |
| 26 | 26, 27 | Close control had a 14px glyph in a 24–28px target. | The viewer close is an `IconButton size="default"` (28pt) with 4pt hit slop (36pt target); its hover face stays visible in 27. |

### Notes from the round-5 pass

- In the round-4 pictures the off switch knob was already at the left of the grey
  track. The real shared cause of the ambiguity was the WinUI `accent` surface having
  no background paint, so the on track never showed brand. Round 5 adds that background
  and captures the on state in `13-setup-plaintext`.
- The plaintext switch was already above **Connect** in the round-4 setup card; it
  remains there and the label names the host.
- Filled inputs already rested on the neutral `input` edge in round 4; the field
  focus change now makes the difference between rest and focus explicit with one
  inset 2px brand outline.
- First run has no saved gateway, so it does not show **Use saved gateway**; while
  connecting it shows **Cancel**. A saved-profile change shows **Use saved gateway**
  when idle and **Cancel and use saved gateway** while connecting. No dead controls.
- The approval keyboard path moves focus to **Deny** when a pending approval appears;
  `chat-recovery-ui`, `setup-ui` and the visual approval flows stay green.

## Round 3 designer critique

Round 3 looked at all 120 pictures from the round-2 set before reading these notes.
Where the round-2 notes and the pictures disagreed, the pictures were taken as the
truth: round 2 recorded the settings info tooltip as opening below its trigger and
the secondary hover face as visible, and the pictures showed the first opening above
"Settings" across the sheet edge and the second no stronger than its rest face. Both
are fixed in shared code below. No P1 was found: no screen blocks its task.

### P2 findings fixed in shared components

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 1 | 29-setup-hover, every setup card after a field edit | The red "Enter the gateway token." error stayed on screen while the token field was filled; typing never cleared it. | `windows/Setup.tsx`: changing address, token or name clears the error; Connect with an empty token focuses the token field and marks it `invalid`. |
| 2 | 26-image-viewer, 27-image-viewer-hover | The 1392pt image overflowed its dialog card at 1440, because the card is capped at 90% of the window. | `InlineImage.fitWidth` in `windows/ChatWindow.tsx` fits the 90% card (`window width * 0.9 - 48`), so the picture stays inside the card at both widths. |
| 3 | 20-message-copy-hover | The assistant Copy control sat at the far right edge under the user bubble and read as the user's control. | The `Turn` header uses `flex-start` for assistant turns and `flex-end` for the user's, so Copy sits beside the name and time on both. |
| 4 | 20-message-copy-hover-narrow | The translucent scroll-to-start chip let the "Today" divider show through it, reading "T↑day". | New `buttonFace` in `components/ui/message-scroller.tsx`: the floating chip has an opaque popover face, hairline border and shadow. |
| 5 | 24-tooltip-info, 18-row-hover, 19-focus-ring | `Bubble` in `components/ui/tooltip.tsx` dropped `side`, `align`, `sideOffset` and `collisionPadding` on the direct `tooltip={<TooltipContent …/>}` path. The info tooltip opened above its trigger over "Settings" and crossed the sheet edge; row tooltips opened above the row instead of beside it. | `Bubble` maps those props onto `nsh/base`'s `placement`, `align`, `offset` and `margin`; the info tooltip asks for `side="bottom"`, `align="start"`, `collisionPadding={20}` (round 5 moves it to `side="top"`, `align="start"` inside the drawer). Row tooltips now open beside the row. |
| 6 | 01-console, 05-session and every conversation screen | The empty composer was a blank box with a disabled Send; nothing named the field. | The composer placeholder is "Message OpenClaw…", and "Waiting for the gateway…" when a transcript exists but the operator is not ready. |
| 7 | 18-row-hover, both schemes | The unselected row's 7% hover wash equaled or outshone the selected row fill (dark hover #303030 vs selected accent #323232). | `windows/ChatWindow.tsx`: the selected row uses 7.5% foreground (light 227, dark 49) and hover uses 5% foreground (light 232, dark 43); hover is now weaker than selected in both schemes. |
| 8 | 22-settings-hover (03 against 22) | The secondary button hover face was 6–7 RGB steps from its rest face and looked dead. | `feedback.hover.surface` in `themes/winui.ts`: light `oklch(0.945 0 0 / 0.95)` (254 → 238), dark `oklch(1 0 0 / 0.13)` (56 → 71). |
| 9 | 30-setup-busy | A warning-amber banner repeated "Connecting to the gateway…" above the disabled "Connecting…" button: redundant, and warning colour for normal progress. | `Setup.status()` hides the bare default busy text; a specific busy detail shows in `tints.info`; screen readers still hear the busy message. |

### P3 findings fixed

- **07-search-empty, 15-search-match** — the focused search field used the monochrome
  control ring, not the brand field outline. It now uses `fieldFocusRing()` like the
  other fields.
- **14-setup-error** — the empty-token error was not tied to the token field. Connect
  now marks the token `invalid` and moves focus there.
- **24-tooltip-info** — the hint explained a limitation ("Only thinking text supplied
  by the model is available."). It now reads "Shows the thinking text the model sends,
  when it sends any." (Round 4 shortened it again to "Thinking text from the model.")
- **28-approval** — the approval command was 11px muted sans. It is now 12px mono in
  foreground ink.

### P3 findings that stay

- **17-sort-oldest** — the group header still reads "RECENT" under the flipped sort.
  Round 5 replaces the arrow-only control with a labelled **Newest** / **Oldest** ghost
  button; the header keeps naming the group rather than the order.
- **06-rich-content** — the artifact card stays capped at 540px while fenced code
  fills the column. This is the documented round-2 decision: the card is a file item,
  not a second code block.
- **05-session, 16-more-sessions, 28-approval** — the selected row's avatar initial
  uses the logo claw orange on ink while other avatars are neutral. It ties the
  active row to the app mark and measures 6.45:1; keeping it.
- **01-console, 04-first-run** — the empty states leave generous space around a small
  mark. The calm empty screen is intentional; no extra density was added.

Re-shooting the keyboard-focus states exposed two harness dependencies, now handled:
`openApp` resets the search with the field's Clear search button, and
`scripts/visual.sh` runs `scripts/focus-window.ps1` to bring the demo window to the
front before the keyboard flows, because Windows sends Tab traversal only to the
active window.

## Round 4 designer critique

Round 4 looked at all 120 round-3 pictures. Each P1/P2 finding was fixed in shared
components or tokens, or in the visual harness where a picture carried the previous
flow's state. Three claims did not reproduce in the round-3 PNGs: `18-row-hover`
already showed only the 5% hover wash with no outline (the white 2px ring is the
keyboard focus ring in `19-focus-ring`, drawn only by `focusVisibleStyle` on
`SessionButton`); `07-search-empty` already showed one 2px brand ring (the search and
composer fields now use the shared `Input`'s `embedded` variant, so only the field
wrapper can draw focus); and `13-setup-plaintext` has no red error band (the band is
in `14-setup-error`, and fields and the band already measured equal at
`shape.control`). The fixes below are still applied where meaningful.

### P1/P2 findings fixed

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 1 | 18-row-hover, 19-focus-ring | A hovered row looked focused with a white 2px outline that outranked the selected row. | Checked: the hovered row paints only the 5% wash; the 2px ring is `focusVisibleStyle` on the keyboard-focused row in 19. The 18/19 pictures keep that split; no ring is drawn on hover. |
| 2 | 19-focus-ring narrow, 18-row-hover narrow | The row tooltip repeated the title and near the bottom opened over the composer. | `SessionButton` in `windows/ChatWindow.tsx` shows the preview only (no title, width 280). `placeTooltip()` measures the row on layout, enter and focus; when less than 50pt remains below, `side` flips to `top`. `Bubble` in `components/ui/tooltip.tsx` now paints a solid `colors.popover` ground so a flipped bubble stays readable over a row. |
| 3 | 19-focus-ring narrow, 05-session narrow | The scroll chips floated on top of message text and bubbles. | `MessageScroller` root reserves `chipGutter()` (48pt) top and bottom; the list scrolls between those bands and clips there, so the chips always sit in clear space. |
| 4 | 26-image-viewer | The image ran flush to the card's left, right and bottom edges while the header kept 16pt padding. | `InlineImage` fits the image inside `min(window * 0.9 - 32, (windowH - 120) * ratio)`, wraps it in a `shape.container` rounded, hairline-bordered view and uses 16pt card padding and a 12pt gap; the header stretches to the same width. |
| 5 | 04-first-run | Focus landed in optional Name while Gateway token was empty and had no hint. | `Setup.tsx` focuses the first empty required field on mount (`address`, else `token`). The token placeholder reads "Paste your gateway token" and the hint "Found in the gateway's setup output." follows the field. |
| 6 | 04-first-run | The Name placeholder was the same colour as a real value in Gateway address. | `fieldText().placeholderColor` is `colors.faint` (contrast 5.31 light / 4.79 dark on the field ground); `ChatWindow` composer sets the same `colors.faint`. Values stay `colors.foreground`. |
| 7 | 11-setup-change | "Retry existing profile" was jargon and appeared as an unexplained second button. | The button now reads "Use saved gateway" (busy: "Cancel and use saved gateway") and the subtitle with a saved profile reads "Enter a new address and token, or use the saved gateway." The setup and headless tests use the new label. |
| 8 | 07-search-empty | Search focus looked like a doubled ring. | `ChatWindow` now uses the shared `Input` component with the new `variant="embedded"` (text only, no frame, hover or focus mark) inside the search and composer wrappers; the wrapper's `fieldFocusRing()` is the one ring. |
| 9 | 06-rich-content | The two 12px artifact icons looked alike and had no labels. | Download is `variant="secondary"` with tooltip "Download file"; Copy stays ghost with tooltip "Copy path" / "Copied". Shape and weight now differ at a glance. |
| 10 | 09-composer-draft | The wide shot kept the sidebar collapsed from the previous flow; the empty state showed while a draft existed. | `openApp()` in `test/.visual/lib.ts` expands the sidebar (and clears sort, search, draft, viewer and setup fields). `ChatWindow` hides the empty-state header/content when `draft().trim()` or staged images exist, while keeping the `Empty` column at `flex: 1` so the composer stays at the bottom. |
| 11 | 02-running-session | "Responding", Stop and "Message OpenClaw…" sent three different signals. | The composer placeholder is "Waiting for the reply…" while a run is targeted or stopping; "Waiting for the gateway…" when not ready with a transcript; otherwise "Message OpenClaw…". |
| 12 | 15-search-match | The filtered list kept the RECENT heading and did not highlight the match. | A search groups all matches under the heading "Results" (no sort icon; `SessionGroup` gains the `results` key) and each row highlights the matched substring in `colors.brand` with title weight. Headless tests expect `RESULTS` while filtering. |
| 13 | 01-console, 08-sidebar-collapsed | "Show 2 more" was centered body text, unlike every other action. | New `SidebarAction` row: full width, a 28pt icon box with `ChevronDown`, label at `font.size("label")` in `colors.mutedForeground`, hover wash, focus ring and the row press style. |
| 14 | 08-sidebar-collapsed | After collapsing, the toggle showed a bordered hover box around the panel glyph, reading as a doubled glyph. | The `sidebar-collapsed` flow now calls `clearHover()` after the press so the pointer rests on the title instead of the toggle; 08 shows the toggle at rest with its `PanelLeftOpen` glyph only. |
| 15 | 24-tooltip-info narrow | The info tooltip still covered its row and wrapped to three lines. | The hint is shortened to "Thinking text from the model." (fits one line), `TooltipContent` opens `side="bottom" align="end" collisionPadding={20}`, and the tooltip test waits for the new text. |

### P3 findings fixed

- **14-setup-error** — the red band text is 13px over 18px line height and the band
  takes the field's own corners via `fieldCorners(fieldDrawn(control("field")))`.
  `destructive / tint.destructive` measures 4.79:1 light / 6.61:1 dark, above 4.5:1.
- **Error and warning tint radius** — fields and the setup error band both draw the
  field corner token (`shape.control`, 4pt = 8 device px at 2x); the band now derives
  its corners from the field helper, so the two cannot diverge. The approval card keeps
  its container radius.

## Contrast

Measured from the WinUI 3 tokens in `themes/winui.ts` and `theme.json`: each text
colour is composited over the actual surface it paints on (the modal, overlay and
inverse surfaces are alpha-composited over the window background). Normal text is
held to 4.5:1; non-text indicators (focus ring, selected-row bar, status dot, button
fill, input edge) to 3:1. All active text passes in both schemes, and the disabled
face now also passes 4.5:1.

The lowest active text pair is `success / chrome` at **4.55:1** in light (the
"Connected" status). `warning / accent` moved from 4.53:1 to **4.93:1** in light and
is no longer the tightest pair. In round 3 the selected row changed to a 7.5%
foreground fill; its tightest text is `warning / selected row` at **4.61:1** light /
**9.89:1** dark (`mutedForeground` 5.20 / 8.13, `foreground` 13.53 / 13.06). The
secondary hover face is light 237 and dark 71, with foreground 14.91 / 9.36 and
muted foreground 5.73 / 5.83. The disabled label / disabled face moved from
2.55:1 light / 2.94:1 dark to **4.75:1 light / 4.98:1 dark**. The lowest non-text
indicator is the input edge on the field ground at 3.52:1 in light. All focus rings
are at least 8.30:1; the selected-row bar on its new fill is 7.76 / 9.75. The
approval card now uses `foreground / card` text on a neutral card with a warning
border, so the removed action badge row no longer applies. Disabled field values use
`foreground / disabled face` (above 13:1) while placeholders keep `faint / field`.
The scrim is `oklch(0 0 0 / 0.45)` in both schemes; primary hover uses the 84% face.

| Text / indicator pair | Light | Dark | Min | Result |
| --- | ---: | ---: | ---: | --- |
| foreground / background | 15.68 | 16.29 | 4.5 | pass |
| foreground / card | 16.82 | 14.16 | 4.5 | pass |
| foreground / surface | 16.82 | 14.16 | 4.5 | pass |
| foreground / accent (inline code) | 14.47 | 12.82 | 4.5 | pass |
| foreground / selected row (7.5% foreground) | 13.53 | 13.06 | 4.5 | pass |
| foreground / hover face (secondary button) | 14.91 | 9.36 | 4.5 | pass |
| foreground / tint.info (specific busy notice) | 15.17 | 13.13 | 4.5 | pass |
| foreground / muted (neutral badge) | 15.00 | 17.04 | 4.5 | pass |
| foreground / chrome (title bar) | 14.56 | 17.40 | 4.5 | pass |
| foreground / tint.warning (busy, approval) | 15.82 | 11.92 | 4.5 | pass |
| foreground / modal (sheet, dialog) | 15.68 | 16.29 | 4.5 | pass |
| foreground / overlay (toast) | 16.82 | 14.16 | 4.5 | pass |
| foreground / inverse (tooltip title) | 16.82 | 14.16 | 4.5 | pass |
| @foreground 72% / inverse (tooltip preview) | 6.77 | 8.09 | 4.5 | pass |
| mutedForeground / background | 6.03 | 10.15 | 4.5 | pass |
| mutedForeground / card | 6.46 | 8.82 | 4.5 | pass |
| mutedForeground / selected row (row time) | 5.20 | 8.13 | 4.5 | pass |
| mutedForeground / hover face | 5.73 | 5.83 | 4.5 | pass |
| mutedForeground / muted | 5.76 | 10.61 | 4.5 | pass |
| mutedForeground / tint.warning | 6.08 | 7.42 | 4.5 | pass |
| mutedForeground / chrome (neutral status) | 5.59 | 10.84 | 4.5 | pass |
| mutedForeground / modal (sheet hint) | 6.03 | 10.15 | 4.5 | pass |
| faint / field ground (placeholder) | 5.31 | 4.79 | 4.5 | pass |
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
| warning / selected row (row reason) | 4.61 | 9.89 | 4.5 | pass |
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
| selected row bar: brand / selected row | 7.76 | 9.75 | 3.0 | pass |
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
- **Settings info tooltip covered the sheet title.** Round 2 noted it but its
  `Bubble` wrapper still dropped the side, so the tooltip kept opening above the
  trigger over "Settings" until round 3 mapped the props (see Round 3 finding 5); it
  now opens below the info trigger inside the sheet and the trigger has a focus ring
  (`24-tooltip-info`).
- **Row hover wash was too faint to read.** At 3.5% foreground alpha the row hover
  disappeared in the dark screenshot; round 2 raised it to 7%, and round 3 rebalanced
  the pair to a 5% hover wash under a 7.5% selected fill (all four `18-row-hover`
  pictures show the lighter wash and the preview tooltip).
- **Row hover at 1440 is captured again.** The earlier harness run missed sidebar
  rows at 1440 and the normal `18-row-hover` pair matched `01-console`. Re-running the
  `hover-row` flow now delivers the pointer to the Window tour row: `18-row-hover.png`
  and `18-row-hover-light.png` are distinct from `01-console`, show the 5% hover wash
  and its preview tooltip, and all 120 pictures have distinct bytes.
- **Root `theme.json` still had the old warning token.** After changing
  `themes/winui.ts`, the tracked `theme.json` still carried `oklch(0.53 …)`. Synced
  to `oklch(0.51 …)` before measuring contrast.
- **Default sidebar has seven recent chats.** Adding the Screenshot review demo shifts
  the default fold to "Show 2 more" in `01-console`; while Packaging runs, Recent has
  six rows and the fold is "Show 1 more". The approval flow expands Recent first, so
  `28-approval` shows every recent row under Needs attention. The checklist and README
  use those counts.

## Per-image review

- **01-console** — app at rest on the empty Scratchpad pane, with the session header
  reading Scratchpad. Sidebar shows Needs attention, Running and Recent rows with
  switches resting off (grey track, knob at the left); the composer shows
  "Message OpenClaw…" above the readable disabled Send.
- **02-running-session** — Packaging mid-run. Header shows Packaging; the reply
  streams with the inline foreground caret at its end, the placeholder reads
  "Waiting for the reply…", the indeterminate progress bar sits above the composer,
  and **Stop** replaces **Send**. No "Responding" label is shown.
- **03-settings** — Settings sheet below the 48px title bar, with the scrim now
  covering the whole window in both schemes. The drawer scrolls; every switch is off
  with its knob on the left of the grey track; each command switch has its own
  one-line description.
- **04-first-run** — clean first-run card with matching ground, 16px rhythm, title
  weight, token radii and the 48px title bar. Focus starts in Gateway address (first
  empty required field); placeholders use the faint colour, visibly lighter than a
  value. No saved gateway action is shown on a first run.
- **05-session** — Window tour transcript with the Window tour session header. Every
  row shows its session name, calm gear, composer placeholder "Message OpenClaw…".
  Scroll chips sit in the reserved top/bottom bands.
- **06-rich-content** — Build notes with the fenced `tsx` block and the `build.zip`
  card. Download and Copy are matching labelled secondary buttons with the same
  hover, border and target size.
- **07-search-empty** — focused search with "no such chat": one brand 2px inset ring
  around the field, SearchX artwork, "No matching chats", the next-step line and
  Reset filter.
- **08-sidebar-collapsed** — sidebar hidden, transcript and composer full width; the
  Window tour header stays visible; the toggle rests bare; disabled Send uses the
  same filled disabled face in wide and narrow, dark and light.
- **09-composer-draft** — Scratchpad header visible above the centered hint "Enter
  sends · Shift+Enter adds a line."; the draft field has one brand inset ring and
  Send is enabled; the sidebar list fades under its bottom edge.
- **10-hover-send** — pointer on Send; the enabled primary button shows its lighter
  hover face, visible against the rest fill in both schemes.
- **11-setup-change** — setup reached from Settings: saved-profile subtitle, **Use
  saved gateway** beside Connect, focus in Gateway address, same card rhythm.
- **12-setup-filled** — address, token and name filled on the saved-profile case;
  the token shows its masked value, filled fields rest on the neutral input edge,
  and only the focused Name field wears the inset brand ring.
- **13-setup-plaintext** — ws:// address; the consent switch sits above **Connect**,
  names the host in its label, and is captured **on**: brand track, knob at the
  right. Footer uses straight quotes.
- **14-setup-error** — Connect with no token: the token field is marked invalid and
  focused, and the inline error sits directly under the field in destructive ink;
  no duplicate far band.
- **15-search-match** — search "Build" shows one row under Results; only "Build" is
  in brand ink, "notes" stays foreground; focused search shows the single brand ring
  and Clear search.
- **16-more-sessions** — Recent expanded while Packaging runs; Keyboard audit is
  revealed and **Show less** stays visible as the collapse toggle.
- **17-sort-oldest** — the sort control reads **Oldest** with its up arrow on a ghost
  button; Recent rows run from Keyboard audit to Build notes.
- **18-row-hover** — pointer on Window tour while Scratchpad is selected; unselected
  row has its lighter hover wash; its tooltip shows the session name above the
  preview, anchored beside the row; at narrow it flips above the row and clears the
  composer.
- **19-focus-ring** — keyboard focus on the Changelog draft row: one 2px brand inset
  ring around the row and the titled preview tooltip beside it; narrow flips above.
- **20-message-copy-hover** — pointer on the Window tour assistant Copy control;
  Copy sits beside the assistant name and time, hover face and 32pt target; narrow
  scroll chip is opaque.
- **21-tooltip-status** — keyboard focus on the status pill: single brand inset ring
  and the endpoint tooltip opening to the right in the title bar, clear of the
  search field.
- **22-settings-hover** — Settings sheet with pointer on Change gateway; secondary
  hover face is visible; scrim covers the whole window; descriptions are one line
  each; switches off.
- **23-settings-focus** — keyboard focus on Close settings: single 2px inset brand
  ring in the sheet header, larger 28pt close target; controls stay below the title
  bar.
- **24-tooltip-info** — keyboard focus on the thinking info trigger: single brand
  ring around the target, the one-line hint opening above the row inside the drawer,
  clear of Show thinking, its switch and Connection.
- **25-image** — Screenshot review transcript with the inline PNG preview and
  filename row actions: matching labelled Download and Copy secondary buttons.
- **26-image-viewer** — viewer open as one dialog frame (no inner border); the
  picture fits inside the card at both widths; one root-overlay scrim covers the
  sidebar and title bar; the close button has a 28pt target plus slop and takes focus
  for keyboard dismissal.
- **27-image-viewer-hover** — pointer on Close image viewer: hover face against the
  viewer header with the larger hit area.
- **28-approval** — Keyboard audit in Needs attention with "Approval needed"; the
  approval card is neutral `card` with a warning border, no duplicate badge; **Deny**
  takes focus with a visible brand ring (Enter denies, Tab to Allow once), command
  in 12px mono foreground ink; Send disabled below.
- **29-setup-hover** — saved-profile setup filled with pointer on Connect: enabled
  primary shows its lighter hover face; filled fields rest neutral, Name has the
  single brand ring, no stale error.
- **30-setup-busy** — disabled address, token and Name keep their real values in
  normal ink; indeterminate progress bar and **Cancel and use saved gateway** sit
  beside the disabled "Connecting…" button; no warning banner.

## What remains manual

`docs/ui-checklist.md` lists all 218 manual cells with a one-line reason each. They
cover: gateway-only states (no chats, offline/connection failed, send failure, older
history, expired/denied approval branches), transient frames (loading list/history/
config, new chat creating, sending, decoding), native surfaces the main-window
capture does not include (tray panel, session context menu, delete and forget alert
dialogs), native picker/PNG failures, file-system write failure, destructive forget
section for a shell-managed gateway, shared focus rings not staged twice on every
control. Pointer-hover tooltips are captured in `18-row-hover`; the endpoint and
settings-info tooltips use the keyboard-focus path in `21` and `24`.
