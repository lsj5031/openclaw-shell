# UI review

Full pass over the Windows app: every screen and reachable state was inventoried in
`docs/ui-checklist.md`, shot by the app's own visual harness (`scripts/visual.sh`) at
1440 × 900 and at the app's narrow 760 × 520, in both the dark and the light scheme,
and reviewed against the real token values.

The 14 picture sets are in `docs/screenshots/`. Each set has four files: the dark
normal picture (`NAME.png`), the light normal picture (`NAME-light.png`), the dark
narrow picture (`NAME-narrow.png`) and the light narrow picture (`NAME-narrow-light.png`).
The four README names stay valid: `01-console.png`, `02-running-session.png`,
`03-settings.png` and `04-first-run.png`.

## Contrast

Measured from the WinUI 3 tokens in `themes/winui.ts` and `theme.json`: each text
colour is composited over the actual surface it paints on (the modal, overlay and
inverse surfaces are alpha-composited over the window background). Normal text is
held to 4.5:1; non-text indicators (focus ring, selected-row bar, status dot, button
fill, input edge) to 3:1. All active text passes in both schemes. The lowest active
text pairs are `warning / accent` at 4.53:1 in light (an approval reason on a selected
row) and `success / chrome` at 4.55:1 in light (the "Connected" status). The lowest
non-text indicator is the input edge on the field ground at 3.52:1 in light.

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
| warning / chrome (Connecting) | 4.56 | 13.18 | 4.5 | pass |
| destructive / chrome (Connection failed) | 4.74 | 8.57 | 4.5 | pass |
| success / background | 4.90 | 8.03 | 4.5 | pass |
| warning / background | 4.91 | 12.34 | 4.5 | pass |
| warning / accent (selected row reason) | 4.53 | 9.71 | 4.5 | pass |
| warning / tint.warning (action needed badge) | 4.95 | 9.03 | 4.5 | pass |
| destructive / background | 5.10 | 8.03 | 4.5 | pass |
| destructive / card (menu delete) | 5.47 | 6.97 | 4.5 | pass |
| destructive / accent | 4.71 | 6.32 | 4.5 | pass |
| destructive / tint.destructive (setup error) | 4.79 | 6.61 | 4.5 | pass |
| primaryForeground / primary (Send) | 6.31 | 11.67 | 4.5 | pass |
| unread badge: LOGO_INK / LOGO_CLAW | 6.45 | 6.45 | 4.5 | pass |
| avatar initial: LOGO_CLAW / LOGO_INK | 6.45 | 6.45 | 4.5 | pass |
| disabled label / disabled face | 2.55 | 2.94 | 3.0 | exempt |
| focus ring: brand / background | 8.99 | 12.17 | 3.0 | pass |
| focus ring: brand / card | 9.64 | 10.57 | 3.0 | pass |
| focus ring: brand / accent | 8.30 | 9.57 | 3.0 | pass |
| selected row bar: brand / accent | 8.30 | 9.57 | 3.0 | pass |
| status dot success / chrome | 4.55 | 8.57 | 3.0 | pass |
| status dot warning / chrome | 4.56 | 13.18 | 3.0 | pass |
| status dot destructive / chrome | 4.74 | 8.57 | 3.0 | pass |
| primary fill / background (Send) | 5.68 | 9.06 | 3.0 | pass |
| input edge / field ground | 3.52 | 5.79 | 3.0 | pass |

The disabled pair is the WinUI disabled face (`replaceFace: true`). WCAG 1.4.3
exempts text in inactive controls; the face is kept low-contrast so a disabled
control still reads as disabled. No active text fails, so no text token was changed.

## P1 — broken

1. **Root backdrop did not match the chat pane.** `ChatWindow` and `Setup` painted
   their roots with `"transparent"`, so the sidebar and the setup screen showed the
   window's default backdrop (`#0a0a0a` dark, `#ffffff` light) while the chat pane
   painted `colors.background` (`#202020` dark, `#f3f3f3` light). The sidebar looked
   like a separate, darker panel; the setup card sat on the wrong ground. Fixed once
   at the shared root: both windows paint `colors.background`.
2. **Selected session row lost its fill under the pointer.** `SessionButton` always
   applied the hover wash, which replaced the selected `colors.accent` fill. Fixed:
   the hover wash is not applied while the row is selected.
3. **Disabled Send bypassed the shared disabled face.** The Send button carried a
   custom `opacity: canSend() ? 1 : 0.4` and its own background, overriding WinUI's
   `replaceFace: true` disabled surface. The disabled button looked like a faded
   primary fill. Fixed by removing the custom style; the shared `Button` look now
   paints the disabled face and its dimmed label.
4. **Light scheme was not really applied.** The fixture pins its scheme before it
   mounts (`startVisualWindow("dark")` in both original fixtures; the light
   fixtures call `startVisualWindow("light")`). A runtime
   `app.setColorScheme("light")` cannot change a pinned fixture, so the first light
   capture was still dark, and the narrow light file was
   byte-identical to the narrow dark file. Fixed the capture path: the script now
   starts a dark window and a light window, runs every flow against both, and names
   each picture from the window's own root background token (the env var was also
   stripped by `nsh test`, so the name cannot come from the environment). The two
   schemes are separate files and differ in every state.
5. **Running-session Stop was never reached.** The second `Open Packaging` press was
   swallowed by the session tooltip that had opened under the pointer, so the
   history reload that makes Stop available never ran. The screen stayed on "Session
   is busy. Stop is unavailable for this run." Fixed in the flow: move the pointer
   to the title before reopening the chat.
6. **Setup flows leaked state.** `setup-error` left the fields filled and its error
   shown; the next setup flow appended to the old address and failed validation.
   Fixed in the shared `openApp` reset (clear setup fields, search, draft, sidebar,
   and retry an existing profile when present).

## P2 — hierarchy, spacing, tokens, copy

1. **Headings and sender names were regular weight.** WinUI's `label` role is 400,
   and the app used it for titles: sender names, the selected session title, group
   headings, the setup title and the title-bar app name. Changed to the `title`
   role (600) for those headings; body and button labels keep the WinUI label role.
2. **Recent rows used the first message as the primary label**, while selected rows
   and empty sessions used the session name. Changed Recent rows to the session
   name; the preview stays in the tooltip. (Attention rows keep the latest line,
   because that is what needs attention; see P3.)
3. **Hardcoded radii diverged from the WinUI tokens.** Replaced 7/8/10/12/6 with
   `rounded(shape.control)` (4) or `rounded(shape.container)` (8) in the chat
   window, setup card, code block, artifact card, bubbles, rows, avatars, context
   menu, chips, composer field and title-bar marks. The WinUI control/container
   tokens are now the single source.
4. **Setup card rhythm and title bar height.** The card gap was 14 (off the 4pt
   grid); it is 16. The setup title bar used the base height while the chat bar was
   48; both are 48. The logo tile, status box and card title now use the same
   container radius, control radius and title weight as the chat header.
5. **Title-bar app name and mark.** The name is now the `title` weight and the
   24px mark uses the control radius, matching the setup bar.
6. **Send button geometry.** With the custom style removed, Send uses the shared
   button size, padding, radius and state colours instead of its own 14/9 padding
   and 8px corner.

## P3 — polish that remains

- The Settings gear keeps a grey focus fill after the sheet closes. It is a valid
  focus state, but on the chrome it reads more like a selected fill than a ring.
- The settings sheet starts at the top of the window and covers the window controls
  at the top right; its own close X sits in the close button's corner. Starting the
  sheet below the 48px title bar would keep the window controls visible.
- Attention rows show the latest message while Recent rows show the session name.
  This is intentional (the latest line is the reason the row needs attention) but
  the primary label is still not identical across groups; the tooltip carries the
  name.
- The empty search state is text plus `Reset filter`; it has no icon.
- The Settings "Remote commands" description runs to three lines. It is useful
  security copy, but it could be cut to "Any paired gateway can run commands as your
  Windows user. Enable only for gateways you trust."
- `warning / accent` is 4.53:1 in light, the tightest active text pair. It passes;
  using `colors.foreground` for a selected row's approval reason would add headroom.
- The disabled face is 2.55:1 light / 2.94:1 dark and is WCAG-exempt; a stricter
  reading of "every text element" would want a darker disabled ink, at the cost of
  a less obvious disabled state.
- The composer focus ring is a 3px double ring (inner card colour plus brand) and
  reads as a heavy white border on the field.
- The code block and artifact card are content-width (about 254px) inside an 860px
  message column. It looks tidy for the demo, but a long code line will scroll.
- The artifact icon for a `.zip` is a small file glyph at 15px; at this size the
  archive detail is hard to see.

## Per-image review

The findings below describe the state each picture shows, including the issues that
were fixed in this pass. "Before" means the baseline capture; "after" is the picture
now in `docs/screenshots/`.

- **01-console** — app at rest, empty Scratchpad pane, sidebar full. Before: sidebar
  and chat pane had different grounds; disabled Send was a faded primary. After:
  one `colors.background` ground, selected row accent fill plus brand bar, shared
  disabled Send face. Recent rows now show session names; the sixth recent row
  collapses into `Show 1 more`. P3: none specific.
- **02-running-session** — Packaging mid-run. Before: Stop was unreachable because
  the tooltip swallowed the reopen press. After: Stop sits beside the composer,
  "Responding" is above it, the selected row is in the RUNNING group with the cyan
  dot, and the streaming cursor is at the end of the reply. Light and narrow keep
  the same layout. P3: none specific.
- **03-settings** — Settings sheet over the empty chat. Before: sheet tokens were
  already sound; the sheet inherits the new root ground. After: title, switch rows,
  connection, remote commands, shell commands and start-hidden read in order; the
  scrim separates the sheet. P3: the sheet covers the window controls; the Remote
  commands description is three lines.
- **04-first-run** — clean first run. Before: transparent root showed the window's
  default backdrop, card gap 14, title weight 400, logo radius 10. After: root
  `colors.background`, gap 16, title weight 600, token radii, 48px title bar. P3:
  none specific.
- **05-session** — Window tour transcript. Before: Recent rows showed first
  messages; sender names and selected title were 400; bubbles used a 10px radius.
  After: session names, 600 sender names and selected title, 8px container radii,
  clear day divider and list markers. P3: the gear keeps a focus fill when the
  previous flow closed Settings; attention row still shows the latest line.
- **06-rich-content** — Build notes with a fenced `tsx` block and a `build.zip`
  artifact. New state added for this pass. After: code block header, copy button,
  monospace body and artifact card all use the card/line/accent tokens; the artifact
  has download and copy actions. P3: content-width block; small archive glyph.
- **07-search-empty** — search with no match.   After: focused search field with the
  3px ring, "No matching chats", `Reset filter`; the transcript stays visible. P3:
  no empty-state icon; the settings gear keeps a focus fill from the previous flow.
- **08-sidebar-collapsed** — sidebar hidden. After: 48px title bar, selected
  collapse button, full-width transcript and composer, disabled Send face. P3: the
  collapse button's focus fill is a grey square rather than a ring.
- **09-composer-draft** — draft in the composer. After: focused field, visible
  caret, enabled primary Send, 600 sender names, 8px bubbles. P3: the focus ring is
  a heavy double ring.
- **10-hover-send** — pointer over Send. After: the enabled Send keeps its primary
  fill with the shared hover shade; the composer remains focused. P3: the hover
  change is subtle on the light scheme.
- **11-setup-change** — setup reached from Settings. Before: wrong root ground,
  gap 14, title 400. After: matching ground, 16px rhythm, 600 title, logo and status
  radii on tokens, `Retry existing profile` beside `Connect`, 48px title bar. P3:
  none specific.
- **12-setup-filled** — address, token and name typed. After: filled fields, the
  last field focused with the blue WinUI focus line, masked token shown as dots,
  enabled `Connect`. P3: the focus line is a bottom edge rather than a full ring.
- **13-setup-plaintext** — `ws://gateway.example.com` asks for the unencrypted-host
  consent. After: the consent switch appears above the actions, the label fits on
  one line at both widths, the card grows to keep the switch and actions apart.
  P3: the label is long.
- **14-setup-error** — Connect with no token. After: destructive tint box with
  `Enter the gateway token.` at 4.79:1 light / 6.61:1 dark, fields and actions
  unchanged. P3: none specific.

## What remains manual

`docs/ui-checklist.md` lists 118 screen × state rows (472 capture cells): 106 shot
cells, 306 manual cells and 60 not-applicable cells. The manual states are real
states the harness cannot reach without a different gateway, a native popup, a
picked image, a transient frame or a file-system failure: gateway errors, no chats,
approvals, image attachments and the viewer, older history, retained-message
review, node-setting write errors, the tray panel, session context menu, delete and
forget alert dialogs, tooltips, toasts and the clean keyboard focus ring on every
control. They are marked manual, not faked.
