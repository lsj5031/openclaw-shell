# UI review

Round 2, round 3, round 4, round 5, round 6 and round 7 passes over the Windows app. Every screen and
reachable state is inventoried in `docs/ui-checklist.md`, shot by the app's own visual harness
(`scripts/visual.sh`) at 1440 × 900 and at the app's narrow 760 × 520, in both the
dark and the light scheme, and reviewed against the real token values. Round 3 is a
designer critique of the finished screens: every picture was looked at before the
docs were re-read, and findings were graded P1/P2/P3. Round 4, round 5, round 6 and round 7 are
the next designer critiques; their findings and fixes are below. Round 6 reviewed the
120 round-5 pictures and added the two mixed-state/column-edge sets. Round 7 reviewed
the 128 round-6 pictures at both widths and themes.

The 32 picture sets are in `docs/screenshots/` (128 files). Each set has four files:
the dark normal picture (`NAME.png`), the light normal picture (`NAME-light.png`),
the dark narrow picture (`NAME-narrow.png`) and the light narrow picture
(`NAME-narrow-light.png`). The four README names stay valid: `01-console.png`,
`02-running-session.png`, `03-settings.png` and `04-first-run.png`.

The matrix has 120 screen × state rows (480 capture cells): **214 shot cells**, **218
manual cells** and **48 not-applicable cells**. Every manual cell has a one-line
reason in `docs/ui-checklist.md`. Round 1 had 106 shot / 306 manual / 60 N/A cells;
the round-2 pass converted 24 more rows (96 cells) to real pictures, and round 6
added the two rows for `31-switch-states` and `32-column-edges`.

## Round 7 designer critique

Round 7 looked at all 128 pictures from the round-6 set. It fixed three findings at the
shared layer and re-shot all 32 sets at both widths in both themes.

| # | Priority | Screen / state | Finding | Fix |
| --- | --- | --- | --- | --- |
| 1 | P2 | 28-approval-narrow | Approval card touched the narrow pane edge and clipped its right corner; it was wider than the composer column. | New `lib/ui/column.ts` holds the shared `CHAT_COLUMN_MAX_WIDTH` (860) and `CHAT_COLUMN_INSET` (16), plus `chatColumn` and `chatColumnFrame`. `Turn`, `ApprovalCard` and the composer inner column all use `chatColumn`; the composer and the new `ApprovalCard` frame use `chatColumnFrame`. The approval card now has the same 16pt side inset as the transcript/composer column and keeps its right margin and rounded corner in the narrow window. Headless `daily-console-ui` asserts card and composer column share x/width with a 16pt window margin at 760px. |
| 2 | P2 | 21-tooltip-status (all four variants) | Focus ring sat tight on the status text and cut through the final "d". | Shared `components/ui/status.tsx` adds 6pt horizontal and 4pt vertical padding to the status row, and the title-bar status wrapper uses the full capsule radius token (`CAPSULE_RADIUS`). The same 2px brand inset focus ring now sits clear of the dot and the word in a capsule shape. Headless `daily-console-ui` asserts the status wrapper leaves at least 6pt right and 4pt bottom padding around the label. |
| 3 | P3 | 30-setup-busy | Connecting… only dimmed, and its light disabled label had low contrast on light grey. | Setup's Connect button uses the shared `Button` `pending` state (already in `components/ui/button.tsx`): it draws the built-in `Spinner` in the icon's place, stays on the cyan primary face with black primary-foreground ink (spinner and label) in both themes, takes no second press, and exposes the busy state. The shared button's primary face is not dimmed while pending. Headless `setup-ui` asserts the button is busy, not disabled, and its label keeps opacity 1. |

### Notes from the round-7 pass

- Round 6 #2 set the approval card to `maxWidth: 860` and added composer padding, but did
  not give the approval card the 16pt frame; round 7 adds the shared frame and column
  module so the three chat blocks cannot drift again.
- Round 6 #3 replaced the in-card progress bar with the dimmed disabled Connecting… label;
  round 7 gives that button the shared `pending` spinner and high-contrast primary face.
- The docs counts are unchanged: 32 picture sets, 128 files, 120 matrix rows (480 cells:
  214 shot, 218 manual, 48 not-applicable). All 128 pictures were re-shot from round 7.
- The fixture's `Visual reset` hook now renders only in the console windows; the
  first-run window (`04-first-run`) has no reset hook and stays on the setup card.

## Round 6 designer critique

Round 6 looked at all 120 pictures from the round-5 set. It fixed 26 findings
(13 P1 and 13 P2) at the shared layer: the switch recipe and theme knob states, the
tooltip bubble and arrow, the focus ring order, input/disabled/primary tokens, the
message-scroller chip, the dialog frame, the Setup/NodeSettings rows and the chat
column layout. All 120 pictures were re-shot at both widths in both themes, and two
sets were added: mixed switch states and transcript/composer column edges (128 files
in all).

### P1 findings fixed in shared components

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 1 | 03, 22, 23, 24, 13 and every switch | Knob stayed at the right when off and inverted colour by state. | `themes/winui.ts` `controls.switch` gives the off track a visible grey face (`trackOffFace`), keeps one black `primary-foreground` knob in both states (`background` and `checkedBackground`, transparent border, no gradient) with the existing thumb travel, and a zero-width edge. New `31-switch-states` fixture shows two switches on and two off in one row in both schemes. |
| 2 | 05, 16, 17, 10 | Composer was wider than the transcript column. | `windows/ChatWindow.tsx` centers `Turn` and the composer inner content at `maxWidth: 860`; the composer uses `paddingHorizontal: 16` and the same wrapped column for `ApprovalCard`. `32-column-edges` captures both edges in one frame. |
| 3 | 30-setup-busy, 02-running-session | Progress bars in the setup card and above the composer touched their edges. | Removed both `Progress` bars. Connecting progress is the disabled **Connecting…** button; a running turn has the inline caret and **Stop** only. |
| 4 | 02-running-session | Five responding signals. | Removed the sidebar **Running** row tag, the waiting placeholder and the progress bar. The composer placeholder is always `Message`; the streaming caret and **Stop** remain. |
| 5 | 02-running-session-narrow | Scroll-to-bottom chip covered transcript text. | `MessageScrollerButton` moves the round chip to the pane's right inset at wide widths and draws a thin 10 × 44 edge handle inside the 16pt gutter at narrow widths, clear of the text column. |
| 6 | 26-image-viewer, 27 | Viewer header and image ground lacked bounds. | The viewer card is explicitly `colors.card` with zero padding/gap; a fixed 40pt `colors.muted` header bar holds the filename and Close under a hairline; the image sits in a `colors.muted` mat with padding 8 and a hairline around the image ground. |
| 7 | 23, 24 | Settings drawer covered the composer. | When Settings is open, the main row reserves `min(360, windowWidth - 48)` on the right and the sidebar hides at compact width; the drawer never covers the composer or Send. |
| 8 | 13-setup-plaintext | Unencrypted `ws://` consent started on from saved state with no consequence line. | `Setup.allowsPlaintext` ignores the saved allowlist and starts off for each host; when switched on it shows one line: "The token and messages travel unencrypted on this network." Headless `setup-ui` covers default-off, per-host toggle and consequence; `13` captures the default off. |
| 9 | 11-setup-change | No way out of the change card; saved name was cleared. | `Setup` prefills `name` from `profile()?.friendlyName`; saved-profile idle shows **Cancel** and **Use saved gateway**; busy shows **Cancel** (stops the attempt, keeps typed values) and **Use saved gateway**; first-run busy keeps **Cancel**; only first-run idle has **Connect** alone. The visual fixture's reset restores the saved demo profile (named "Demo gateway") between setup flows; flows that type their own name clear the prefilled field first. |
| 10 | 11, 12 | `Use saved gateway` looked disabled on the grey card. | WinUI `controls.button.secondary` and `.outline` use an `input` resting edge instead of the raised surface edge, so secondary actions have a visible border. |
| 11 | 21-tooltip-status | Status chip inverted to accent on hover and the tooltip looked like a second cyan chip. | The title-bar status wrapper stays transparent under hover; `components/ui/tooltip.tsx` uses a solid `colors.foreground` bubble with `colors.background` ink, no border and tighter single-line padding (`px-2 py-0.5`), so a tooltip is distinct from a control in both schemes. |
| 12 | 10-hover-send | `10-hover-send` looked identical to `09-composer-draft`. | WinUI `feedback.hover.faceOpacity` is 0.72 (from 0.84) so the Send hover face steps clearly away from rest; the hover flow still holds the pointer on Send for both captures. |
| 13 | 13, 22 | Command switches overlapped and three rows mixed subtitles. | `windows/NodeSettings.tsx` has one line per row: **Remote commands** is the parent switch and **Run shell commands** is an indented child under a left hairline, disabled until the parent is on; turning the parent off also clears `allowShellInterpreters`. Description paragraphs are removed; **Show thinking** and **Start hidden in tray** stay one line each. |

### P2 findings fixed in shared components

| # | Screen / state | Finding | Fix |
| --- | --- | --- | --- |
| 14 | 28-approval | Yellow outline, low-contrast command and double Deny ring. | `ApprovalCard` is a raised `colors.card` surface with a `colors.line` hairline and card shadow, a muted title, the command in bright `colors.foreground`, and **Deny** focus at `offset: 2` outside its border. It shares the 860 column. |
| 15 | 19-focus-ring | Row focus ring overlapped neighbours. | `SessionButton` uses `feedback.focusRing({ offset: -4 })`, keeping the 2px ring inside the row bounds. |
| 16 | 16-more-sessions, 17-sort-oldest | Show more/less looked like a full-width filled row. | `SidebarAction` is an inline link (`alignSelf: "flex-start"`) in brand-inked label type with a small chevron, no fill or 28pt tile, and opacity-only hover/press. |
| 17 | 17-sort-oldest | Sort control was a filled pill like a pressed row. | The recent sort control is an unfilled inline button with arrow and **Newest/Oldest** label, muted ink, opacity hover and focus ring; accessible label unchanged. |
| 18 | 10-composer-draft | Draft ink looked muted blue. | `fieldTextClass` already uses body ink (`colors.foreground`); the followed-up re-shoot confirms the draft is foreground ink in both schemes. |
| 19 | 16, 25-image | Disabled Send had two looks. | WinUI `feedback.disabled.surface` is one filled muted-grey face in both schemes: light `oklch(0.90 0 0)` with `oklch(0.44 0 0)` ink and `oklch(0.82 0 0)` edge; dark `oklch(0.36 0 0)` with `oklch(0.78 0 0)` ink and `oklch(0.43 0 0)` edge. |
| 20 | 18-row-hover, 19-focus-ring | Session tooltip repeated the row title. | `SessionButton`'s tooltip renders the preview sentence only, in `colors.background` ink on the solid foreground bubble. |
| 21 | every composer | Placeholder had a literal ellipsis and name. | The composer placeholder is `Message` in every state; its accessible name stays `Message OpenClaw`. |
| 22 | 24-tooltip-info | Info tooltip floated 55px above its icon with no arrow. | `TooltipContent` gains an optional `arrow` caret; the settings info tooltip uses `side="top" align="start" sideOffset={4} arrow`, anchoring it to the icon. |
| 23 | 23-settings-focus | Close ring and gear/info rings used different colours and two elements looked focused. | `IconButton` resets `borderWidth: 0`, `borderColor: "transparent"` and `boxShadow: "none"` after the selected style, removing the selected accent border on the gear behind the drawer; the focused Close uses the one brand focus ring. |
| 24 | 06-rich-content | Code block copy was a bare icon while file actions were labelled. | Shared `CodeBlockCopyButton` is now a labelled secondary `Button` (`Copy` / `Copied`, Copy/Check icon) matching the artifact Download/Copy buttons. |
| 25 | 12, 13 | Primary colour changed between themes. | WinUI light `primary` matches dark cyan (`oklch(0.80403 0.12199 230.822)`) with black `primary-foreground`; light accent/fill/press borders and faces use the same cyan family. Light `info` stays a darker cyan for text contrast. |
| 26 | 30-setup-busy | `Cancel and use saved gateway` merged two actions and was wider than primary. | Setup now renders separate **Cancel** and **Use saved gateway** secondary buttons beside the disabled **Connecting…** primary; busy Cancel calls `cancelConnect`, busy Use saved calls `retryProfile`, and idle saved Cancel/Use saved leave setup. Headless and visual flows use the split labels. |

### Notes from the round-6 pass

- The switch fixture `tests/VisualSwitchesFixture.tsx` / `VisualSwitchesLight.tsx` is a
  dedicated window (`tests/visual-switches-window.tsx`, ports 8801/8802) with two
  checked and two unchecked `Switch` controls in one row, so thumb travel and knob
  colour can be checked in one picture in each theme.
- `32-column-edges` opens Window tour in the console fixture and shows the transcript
  and composer in one frame; the Turn, composer inner column and ApprovalCard all use
  the same `maxWidth: 860`, centered inside 16pt side padding.
- `13-setup-plaintext` captures the new default-off gate (grey track, knob left, no
  consequence line). The consequence line is covered by `setup-ui.test.tsx` when the
  switch is turned on; saved consent no longer turns it on by default.
- The running composer no longer draws a `Progress` bar; `chat-recovery-ui` asserts
  the Stop target instead of the retired progress label. Root `theme.json` and
  `themes/winui/theme.json` carry the same light `primary`, `primary-foreground`
  and `info` cyan tokens as `themes/winui.ts`. Measured contrast: cyan primary on
  black text 11.67:1; light `info` 5.60:1 on the page and 6.00:1 on the card;
  disabled ink 5.76:1 (light) and 5.43:1 (dark).
- Existing round-5 notes below remain historical; where they mention the old progress
  bars, placeholder text, plaintext default-on, combined cancel label, warning-bordered
  approval card or titled row tooltips, the round-6 section above is the current state.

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
| unread badge: BRAND_TILE_DEEP / BRAND_CLAW | 6.78 | 6.78 | 4.5 | pass |
| avatar initial: BRAND_CLAW / BRAND_TILE_DEEP | 6.78 | 6.78 | 4.5 | pass |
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
  reading Scratchpad. Sidebar shows Needs attention, Running and Recent rows; the
  composer shows placeholder "Message" above the one filled disabled Send face, and
  the transcript and composer share the same column edges.
- **02-running-session** — Packaging mid-run. Header shows Packaging; the reply
  streams with the inline foreground caret at its end, the placeholder reads
  "Message", and **Stop** replaces **Send**. No Running tag, progress bar or
  awaiting-reply placeholder is shown.
- **03-settings** — Settings sheet below the 48px title bar; the main pane reserves
  the drawer width so the composer stays clear, with the scrim over the window in
  both schemes. The drawer scrolls; **Remote commands** is the parent row with
  **Run shell commands** indented under a left hairline and disabled while the parent
  is off; **Show thinking** and **Start hidden in tray** are one line each. Every
  switch rests off with its dark knob at the left of the grey track.
- **04-first-run** — clean first-run card with matching ground, 16px rhythm, title
  weight, token radii and the 48px title bar. Focus starts in Gateway address (first
  empty required field); placeholders use the faint colour, visibly lighter than a
  value. No saved gateway action is shown on a first run.
- **05-session** — Window tour transcript with the Window tour session header. Every
  row shows its session name, calm gear, composer placeholder "Message", and the
  transcript and composer column edges line up. Scroll chips sit in the reserved
  top/bottom bands.
- **06-rich-content** — Build notes with the fenced `tsx` block and the `build.zip`
  card. The code block and artifact card both use labelled secondary **Copy** /
  **Download** buttons with matching hover, border and target size.
- **07-search-empty** — focused search with "no such chat": one brand 2px inset ring
  around the field, SearchX artwork, "No matching chats", the next-step line and
  Reset filter.
- **08-sidebar-collapsed** — sidebar hidden, transcript and composer full width; the
  Window tour header stays visible; the toggle rests bare; disabled Send uses the
  same filled disabled face in wide and narrow, dark and light.
- **09-composer-draft** — Scratchpad header visible above the centered hint "Enter
  sends · Shift+Enter adds a line."; the draft is in foreground body ink with one
  brand inset ring and Send is enabled; the sidebar list fades under its bottom edge.
- **10-hover-send** — pointer on Send; the enabled primary button shows its lighter
  hover face at 0.72 opacity, clearly different from the rest fill in both schemes.
- **11-setup-change** — setup reached from Settings: saved-profile subtitle, saved
  name prefilled as "Demo gateway", **Cancel** and **Use saved gateway** beside
  **Connect**, secondary actions with a visible `input` border, focus in Gateway
  address, same card rhythm.
- **12-setup-filled** — address, token and name filled on the saved-profile case
  (the flow clears the prefilled name before typing "Home gateway"); the token shows
  its masked value, filled fields rest on the neutral input edge, and only the
  focused Name field wears the inset brand ring. **Cancel**, **Use saved gateway**
  and **Connect** share the cyan primary face in both themes.
- **13-setup-plaintext** — ws:// address; the consent switch sits above **Connect**,
  names the host in its label, and is captured in its new **off** default: grey
  track, black knob at the left, no consequence line. When switched on, it shows
  "The token and messages travel unencrypted on this network." Footer uses straight
  quotes.
- **14-setup-error** — Connect with no token: the token field is marked invalid and
  focused, and the inline error sits directly under the field in destructive ink;
  no duplicate far band.
- **15-search-match** — search "Build" shows one row under Results; only "Build" is
  in brand ink, "notes" stays foreground; focused search shows the single brand ring
  and Clear search.
- **16-more-sessions** — Recent expanded while Packaging runs; Keyboard audit is
  revealed and **Show less** stays visible as an inline brand-ink link with a small
  chevron, clear of the selected-row fill.
- **17-sort-oldest** — the sort control is an unfilled inline row reading **Oldest**
  with its up arrow, not a filled pill; Recent rows run from Keyboard audit to Build
  notes.
- **18-row-hover** — pointer on Window tour while Scratchpad is selected; unselected
  row has its lighter hover wash; its solid foreground tooltip shows the preview
  sentence only (no repeated title), anchored beside the row; at narrow it flips
  above the row and clears the composer.
- **19-focus-ring** — keyboard focus on the Changelog draft row: one 2px brand inset
  ring at offset -4 inside the row and the preview-only tooltip beside it; narrow
  flips above.
- **20-message-copy-hover** — pointer on the Window tour assistant Copy control;
  Copy sits beside the assistant name and time, hover face and 32pt target; narrow
  scroll chip is opaque.
- **21-tooltip-status** — keyboard focus on the status chip: single brand focus ring,
  the chip stays transparent rather than filling cyan, and the endpoint tooltip is a
  solid foreground bubble with background ink opening to the right in the title bar,
  clear of the search field.
- **22-settings-hover** — Settings sheet with pointer on Change gateway; secondary
  hover face and visible `input` resting border; scrim covers the window while the
  main pane reserves the drawer width; switch rows are one line each and off.
- **23-settings-focus** — keyboard focus on Close settings: one 2px brand focus ring
  in the sheet header with the larger 28pt close target; the gear behind the drawer
  draws no selected border ring; controls stay below the title bar.
- **24-tooltip-info** — keyboard focus on the thinking info trigger: single brand
  ring around the target, the one-line hint anchored above the icon with its arrow and
  `sideOffset: 4`, inside the drawer, clear of Show thinking, its switch and
  Connection.
- **25-image** — Screenshot review transcript with the inline PNG preview and
  filename row actions: matching labelled Download and Copy secondary buttons.
- **26-image-viewer** — viewer open as one card with a fixed 40pt `colors.muted`
  header bar (filename and 28pt Close under a hairline); the image sits in a muted
  mat with padding 8 and a hairline around the white image ground; one root-overlay
  scrim covers the sidebar and title bar; the close button takes focus for keyboard
  dismissal.
- **27-image-viewer-hover** — pointer on Close image viewer: hover face inside the
  same fixed header bar, with the larger hit area.
- **28-approval** — Keyboard audit in Needs attention with "Approval needed"; the
  approval card is a raised `colors.card` with a `colors.line` border and card
  shadow aligned to the 860 column, no duplicate badge; **Deny** takes focus with the
  brand ring outside its border (Enter denies, Tab to Allow once), command in bright
  12px mono foreground ink; Send disabled below.
- **29-setup-hover** — saved-profile setup filled with pointer on Connect: enabled
  primary shows its lighter hover face; filled fields rest neutral, Name has the
  single brand ring, no stale error; Cancel and Use saved gateway have visible borders.
- **30-setup-busy** — disabled address, token and Name keep their real values in
  normal ink; no progress bar inside the card; separate **Cancel** and **Use saved
  gateway** buttons sit beside the disabled "Connecting…" button; no warning banner.
- **31-switch-states** — the dedicated switch window: two switches on (cyan track,
  black knob at the right) and two off (grey track, black knob at the left) in one
  row, in both themes and at both widths.
- **32-column-edges** — Window tour with the transcript and composer in one frame:
  both share the same left and right column edges inside the pane.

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
