# UI checklist

One row per screen × state. Each row has four capture cells: normal 1440 × 900 dark, normal light, narrow 760 × 520 dark, narrow light. `[x]` is a picture in `docs/screenshots/`; `[ ] manual` is a state the visual harness cannot reach without changing the fixture or the gateway; `—` is not applicable.

The 32 picture sets are listed in `docs/screenshots/README.md`: `01-console`, `02-running-session`, `03-settings`, `04-first-run`, `05-session`, `06-rich-content`, `07-search-empty`, `08-sidebar-collapsed`, `09-composer-draft`, `10-hover-send`, `11-setup-change`, `12-setup-filled`, `13-setup-plaintext`, `14-setup-error`, `15-search-match`, `16-more-sessions`, `17-sort-oldest`, `18-row-hover`, `19-focus-ring`, `20-message-copy-hover`, `21-tooltip-status`, `22-settings-hover`, `23-settings-focus`, `24-tooltip-info`, `25-image`, `26-image-viewer`, `27-image-viewer-hover`, `28-approval`, `29-setup-hover`, `30-setup-busy`, `31-switch-states`, `32-column-edges`. Each set has `.png`, `-light.png`, `-narrow.png` and `-narrow-light.png` (128 files).

## Matrix

| Screen | State | Normal dark | Normal light | Narrow dark | Narrow light | Notes |
| --- | --- | :---: | :---: | :---: | :---: | --- |
| Main window · sidebar | default | [x] | [x] | [x] | [x] | 01-console, 08-sidebar-collapsed |
| Main window · sidebar | empty · search has no match | [x] | [x] | [x] | [x] | 07-search-empty |
| Main window · sidebar | empty · gateway has no chats | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture always loads demo chats. |
| Main window · sidebar | loading · sessions.list in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; the capture waits for quiet. |
| Main window · sidebar | error · connection failed / offline | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready. |
| Main window · sidebar | disabled · New chat while not ready | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the operator ready. |
| Main window · sidebar | focused · search field | [x] | [x] | [x] | [x] | 07-search-empty |
| Main window · sidebar | search · with matches | [x] | [x] | [x] | [x] | 15-search-match (Results heading; matched term highlighted) |
| Main window · sidebar | more sessions · Show more / Show less control | [x] | [x] | [x] | [x] | 01-console shows the inline brand Show 2 more link; 16-more-sessions shows the inline Show less link; 28-approval follows Show more |
| Main window · sidebar | more sessions · expanded | [x] | [x] | [x] | [x] | 16-more-sessions (Keyboard audit revealed; Show less stays visible) |
| Main window · sidebar | sort recent · oldest first | [x] | [x] | [x] | [x] | 17-sort-oldest |
| Main window · sidebar | new chat · creating | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; the fixture answers sessions.create at once. |
| Main window · sidebar | hover · session row | [x] | [x] | [x] | [x] | 18-row-hover (5% hover wash; preview-only tooltip beside the row; narrow flips it above the row) |
| Main window · sidebar | keyboard focus ring · row / control | [x] | [x] | [x] | [x] | 19-focus-ring (single 2px brand inset ring at offset -4; preview-only tooltip flips above at narrow), 23-settings-focus |
| Main window · sidebar | narrow | — | — | [x] | [x] | 01, 05, 07, 08 and every set narrow |
| Main window · sidebar | light / dark | [x] | [x] | [x] | [x] | Every set in both schemes |
| Main window · transcript | default · session messages | [x] | [x] | [x] | [x] | 05-session (scroll chips sit in reserved top/bottom bands) |
| Main window · transcript | empty · no messages | [x] | [x] | [x] | [x] | 01-console; session header names the active chat; draft hint in 09-composer-draft |
| Main window · transcript | loading · history in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; the capture waits until the transcript is ready. |
| Main window · transcript | error · send error / connection notice | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture accepts every send and stays connected. |
| Main window · transcript | disabled · approval / Stop unavailable | [ ] manual | [ ] manual | [ ] manual | [ ] manual | 28 shows the approval with its actions enabled; denied, expired and non-abortable branches need another gateway reply. |
| Main window · transcript | focused · message copy control | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The shared focus ring is shown on a row (19) and settings (23); the copy control's own focused frame is not staged. |
| Main window · transcript | hover · message copy control | [x] | [x] | [x] | [x] | 20-message-copy-hover (Copy beside the assistant name; narrow shows the opaque scroll chip) |
| Main window · transcript | keyboard focus ring · copy control | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The shared focus ring is shown on a row (19) and settings (23); the copy control's own focused frame is not staged. |
| Main window · transcript | narrow | — | — | [x] | [x] | 01, 02, 05, 06, 08 and every set narrow |
| Main window · transcript | light / dark | [x] | [x] | [x] | [x] | Every set in both schemes |
| Main window · transcript | running · reply streaming, Stop | [x] | [x] | [x] | [x] | 02-running-session (inline text-ink caret and Stop only; no progress bar, Running tag or waiting placeholder) |
| Main window · transcript | column edges · transcript and composer | [x] | [x] | [x] | [x] | 32-column-edges (shared `chatColumn`: maxWidth 860 and 16pt side padding) |
| Main window · transcript | rich content · fenced code + artifact | [x] | [x] | [x] | [x] | 06-rich-content (matching labelled Download and Copy secondary buttons on both) |
| Main window · transcript | approval · gateway execution approval | [x] | [x] | [x] | [x] | 28-approval (raised neutral card, line border, bright command, Deny focus outside border; shares `chatColumn` and the 16pt frame with the composer, right margin intact at narrow) |
| Main window · transcript | image · attachment + viewer | [x] | [x] | [x] | [x] | 25-image, 26-image-viewer (fixed muted header bar and mat with hairline) |
| Main window · transcript | older history · load earlier page | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Fixture transcripts fit one history page. |
| Main window · composer | default · empty draft, Send disabled | [x] | [x] | [x] | [x] | 01-console, 05-session (placeholder "Message") |
| Main window · composer | disabled · Send | [x] | [x] | [x] | [x] | 01-console, 05-session, 08-sidebar-collapsed (one filled muted-grey face with matching ink/edge in wide, narrow and both themes) |
| Main window · composer | focused · draft in the field | [x] | [x] | [x] | [x] | 09-composer-draft (Scratchpad header, light hint, one brand field ring) |
| Main window · composer | hover · Send under the pointer | [x] | [x] | [x] | [x] | 10-hover-send |
| Main window · composer | loading · sending / waiting for gateway | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The fixture reply delay is 350 ms; there is no stable waiting frame. |
| Main window · composer | error · send error | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture accepts every send. |
| Main window · composer | attach images · chips | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a native image picker or paste; the window fixture cannot inject a pick. |
| Main window · composer | attachment error | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a corrupt or rejected PNG; the fixture image is valid. |
| Main window · composer | retained message review / restore | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs an uncertain send over a dropped socket. |
| Main window · composer | narrow | — | — | [x] | [x] | 01, 05, 09, 10 and every set narrow |
| Main window · composer | light / dark | [x] | [x] | [x] | [x] | Every set in both schemes |
| Settings sheet | default | [x] | [x] | [x] | [x] | 03-settings (scrim; main pane reserves drawer width so composer stays clear; drawer scrolls; Remote commands parent with indented Run shell commands child, one line per row) |
| Settings sheet | empty · no saved gateway URL | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The fixture profile always has a saved URL. |
| Settings sheet | loading · config reload | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; config reload settles before the capture. |
| Settings sheet | error · node setting save fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a read-only state file. |
| Settings sheet | disabled · switch while saving | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs an in-flight config write; fixture writes settle at once. |
| Settings sheet | focused · info / switch | [x] | [x] | [x] | [x] | 24-tooltip-info (anchored info tooltip with arrow, sideOffset 4, solid bubble) |
| Settings sheet | hover · switch / button | [x] | [x] | [x] | [x] | 22-settings-hover (Change gateway under the pointer, visible hover face and input border; composer clear of drawer) |
| Settings sheet | keyboard focus ring · close / switch | [x] | [x] | [x] | [x] | 23-settings-focus (single 2px brand ring on the 28pt Close target; no selected border ring on the gear) |
| Switches | mixed states · two on, two off in one row | [x] | [x] | [x] | [x] | 31-switch-states (knob right on cyan, knob left on grey; one black knob colour in both themes) |
| Settings sheet | narrow | — | — | [x] | [x] | 03, 22, 23, 24 narrow |
| Settings sheet | light / dark | [x] | [x] | [x] | [x] | 03, 22, 23, 24 in both schemes |
| Settings sheet | forget gateway · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Only shown for a shell-managed gateway; the fixture gateway is not shell-managed. |
| Setup card | default · first run | [x] | [x] | [x] | [x] | 04-first-run |
| Setup card | change gateway · saved profile, Use saved gateway | [x] | [x] | [x] | [x] | 11-setup-change (saved name prefilled; Cancel and Use saved gateway beside Connect; secondary actions have input borders); 12–14, 29 and 30 use the same saved-profile case |
| Setup card | filled · address, token, name | [x] | [x] | [x] | [x] | 12-setup-filled (prefilled name cleared before typing Home gateway; filled fields rest neutral; only the focused field has the brand ring) |
| Setup card | plaintext · ws:// consent switch | [x] | [x] | [x] | [x] | 13-setup-plaintext (default off: grey track, black knob left; on shows one-line consequence; straight quotes) |
| Setup card | error · validation / connection | [x] | [x] | [x] | [x] | 14-setup-error (inline destructive error under the token field, no far band) |
| Setup card | busy · Connecting… | [x] | [x] | [x] | [x] | 30-setup-busy (shared Button pending state: spinner and black label on cyan in both themes; separate Cancel and Use saved gateway; fields keep normal ink) |
| Setup card | disabled · fields while busy | [x] | [x] | [x] | [x] | 30-setup-busy (real values stay in normal ink; placeholders stay faint) |
| Setup card | focused · field | [x] | [x] | [x] | [x] | 04-first-run (Gateway address first), 12-setup-filled, 29-setup-hover |
| Setup card | hover · button | [x] | [x] | [x] | [x] | 29-setup-hover (lighter primary hover face) |
| Setup card | keyboard focus ring · field / button | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Field focus is shown in 12 and 29; the Connect button's keyboard ring is not separately staged. A first-run connect attempt can be cancelled (setup-ui.test.tsx). |
| Setup card | narrow | — | — | [x] | [x] | 04, 11, 12, 13, 14, 29, 30 narrow |
| Setup card | light / dark | [x] | [x] | [x] | [x] | 04, 11, 12, 13, 14, 29, 30 in both schemes |
| Tray panel | default · connected | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | empty · no profile | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | node off | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | node connecting / restarting | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | node error / chat error | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | focused | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | hover | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | keyboard focus ring | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Tray panel | light / dark | [ ] manual | [ ] manual | — | — | Separate tray popup window; the main-window capture does not include it. |
| Session context menu | default · copy / delete items | [ ] manual | [ ] manual | — | — | Native context menu popup; the main-window capture does not include it. |
| Session context menu | hover · item | [ ] manual | [ ] manual | — | — | Native context menu popup; the main-window capture does not include it. |
| Session context menu | focused | [ ] manual | [ ] manual | — | — | Native context menu popup; the main-window capture does not include it. |
| Session context menu | keyboard focus ring | [ ] manual | [ ] manual | — | — | Native context menu popup; the main-window capture does not include it. |
| Session context menu | light / dark | [ ] manual | [ ] manual | — | — | Native context menu popup; the main-window capture does not include it. |
| Delete chat dialog | default | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | loading · delete in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | error · delete fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | focused | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | hover · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | narrow | — | — | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Delete chat dialog | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | default | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | loading · forget in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | error · forget fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | focused | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | hover · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | narrow | — | — | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Forget gateway dialog | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Native alert dialog; the main-window capture does not include it. |
| Image viewer | default · image open | [x] | [x] | [x] | [x] | 26-image-viewer (40pt muted header bar, image in padded muted mat with hairline around its ground) |
| Image viewer | loading · decoding | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Decoding finishes before the capture waits end. |
| Image viewer | error · image failed | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a corrupt PNG; the fixture image is valid. |
| Image viewer | focused · close | [x] | [x] | [x] | [x] | 26-image-viewer (dialog opens with close focused) |
| Image viewer | hover · close | [x] | [x] | [x] | [x] | 27-image-viewer-hover |
| Image viewer | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Close takes focus on open (26) and hover is 27; a separate keyboard-only frame is not staged. |
| Image viewer | narrow | — | — | [x] | [x] | 26, 27 narrow |
| Image viewer | light / dark | [x] | [x] | [x] | [x] | 26, 27 in both schemes |
| Tooltip | default · session preview | [x] | [x] | [x] | [x] | 19-focus-ring (preview sentence only, no repeated title; narrow flips above the row) |
| Tooltip | default · endpoint (status) | [x] | [x] | [x] | [x] | 21-tooltip-status (padded status mark keeps the capsule brand focus ring clear of “Connected”; transparent chip; solid foreground tooltip to the right, clear of search) |
| Tooltip | default · settings info | [x] | [x] | [x] | [x] | 24-tooltip-info (focused info trigger; arrowed tooltip sideOffset 4 inside drawer, clear of switch and Connection) |
| Tooltip | hover | [x] | [x] | [x] | [x] | 18-row-hover (pointer on Window tour shows the preview only; 19, 21 and 24 cover keyboard focus) |
| Tooltip | focused · info trigger | [x] | [x] | [x] | [x] | 24-tooltip-info |
| Tooltip | narrow | — | — | [x] | [x] | 19, 21, 24 narrow |
| Tooltip | light / dark | [x] | [x] | [x] | [x] | 19, 21, 24 in both schemes |
| Toast / banner | default · connection notice | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | action · Allow this host | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | error · copy / open / artifact | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | focused · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | hover · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | keyboard focus ring · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | narrow | — | — | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |
| Toast / banner | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual | The visual fixture keeps the connection ready and accepts every action, so no toast or banner appears. |

## Summary

- Screen × state rows: **120**
- Capture cells: **480**
- Shot cells: **214**
- Manual cells: **218**
- Not applicable cells: **48**

Every manual cell has a one-line reason in the Notes column. Manual states are real states of the app; they are marked manual instead of being faked. They need a different gateway response (no chats, offline, send failure, expired approval), a transient frame (loading, creating), a native popup or dialog (tray, context menu, alert dialogs), a native picker or file-system failure, or a separate keyboard-only frame whose shared focus ring is already shown elsewhere.

## What the visual harness covers

- `scripts/visual.sh` starts a dark console window and a light console window and runs all 30 console flows against both (including the six saved-profile setup flows through Settings → Change gateway and the new `column-edges` flow), then runs `04-first-run` in a first-run window of each scheme with no saved profile, then runs `switch-states` in the dedicated dark/light switch windows.
- Every flow writes four pictures: normal dark, normal light, narrow dark, narrow light. The dark window writes the base name; the light window adds `-light`. 32 sets × 4 = 128 pictures.
- The fixture pins its scheme before mount; the light window really is the app's light tokens. The two schemes are separate windows because a runtime `setColorScheme` cannot change a pinned fixture.
- The flows reset shared window state (search, draft, sidebar, sort, viewer, and setup through the fixture's test-only Visual reset hook restoring the scripted demo profile and saved name; the collapsed-sidebar flow moves the pointer off the toggle) so one flow does not leak into the next; `scripts/focus-window.ps1` brings the demo window to the front before the keyboard-focus flows so Tab traversal is delivered.
- A failed run restores the whole previous picture set; the script removes dead `*.png` files on a successful run.
