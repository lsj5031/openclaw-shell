# UI checklist

One row per screen × state. Each row has four capture cells: normal 1440 × 900 dark, normal light, narrow 760 × 520 dark, narrow light. `[x]` is a picture in `docs/screenshots/`; `[ ] manual` is a state the visual harness cannot reach without changing the fixture or the gateway; `—` is not applicable.

The 14 picture sets are listed in `docs/screenshots/README.md`: `01-console`, `02-running-session`, `03-settings`, `04-first-run`, `05-session`, `06-rich-content`, `07-search-empty`, `08-sidebar-collapsed`, `09-composer-draft`, `10-hover-send`, `11-setup-change`, `12-setup-filled`, `13-setup-plaintext`, `14-setup-error`. Each set has `.png`, `-light.png`, `-narrow.png` and `-narrow-light.png`.

## Matrix

| Screen | State | Normal dark | Normal light | Narrow dark | Narrow light | Notes |
| --- | --- | :---: | :---: | :---: | :---: | --- |
| Main window · sidebar | default | [x] | [x] | [x] | [x] |  |
| Main window · sidebar | empty · search has no match | [x] | [x] | [x] | [x] | 07-search-empty |
| Main window · sidebar | empty · gateway has no chats | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a gateway with no sessions |
| Main window · sidebar | loading · sessions.list in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; the visual step waits for quiet |
| Main window · sidebar | error · connection failed / offline | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a failing gateway |
| Main window · sidebar | disabled · New chat while not ready | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · sidebar | focused · search field | [x] | [x] | [x] | [x] | 07-search-empty |
| Main window · sidebar | search · with matches | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a matching query |
| Main window · sidebar | more sessions · Show 1 more | [x] | [x] | [x] | [x] | 01-console |
| Main window · sidebar | more sessions · expanded | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · sidebar | sort recent · oldest first | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · sidebar | new chat · creating | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · sidebar | hover · session row | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Pointer hover; tooltip delay |
| Main window · sidebar | keyboard focus ring · row / control | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Tab focus ring |
| Main window · sidebar | narrow | — | — | [x] | [x] | 01, 05, 07, 08 narrow |
| Main window · sidebar | light / dark | [x] | [x] | [x] | [x] |  |
| Main window · transcript | default · session messages | [x] | [x] | [x] | [x] | 05-session |
| Main window · transcript | empty · no messages | [x] | [x] | [x] | [x] | 01-console |
| Main window · transcript | loading · history in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient; the visual step waits for quiet |
| Main window · transcript | error · send error / connection notice | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a failing send or socket |
| Main window · transcript | disabled · approval / Stop unavailable | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Approval actions need a gateway approval |
| Main window · transcript | focused · message copy control | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · transcript | hover · message copy control | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · transcript | keyboard focus ring · copy control | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · transcript | narrow | — | — | [x] | [x] | 01, 02, 05, 06, 08 narrow |
| Main window · transcript | light / dark | [x] | [x] | [x] | [x] |  |
| Main window · transcript | running · reply streaming, Stop | [x] | [x] | [x] | [x] | 02-running-session |
| Main window · transcript | rich content · fenced code + artifact | [x] | [x] | [x] | [x] | 06-rich-content |
| Main window · transcript | approval · gateway execution approval | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs an approval event |
| Main window · transcript | image · attachment + viewer | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a picked image |
| Main window · transcript | older history · load earlier page | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a transcript longer than one page |
| Main window · composer | default · empty draft, Send disabled | [x] | [x] | [x] | [x] | 01, 05 |
| Main window · composer | disabled · Send | [x] | [x] | [x] | [x] | 01, 05 |
| Main window · composer | focused · draft in the field | [x] | [x] | [x] | [x] | 09-composer-draft |
| Main window · composer | hover · Send under the pointer | [x] | [x] | [x] | [x] | 10-hover-send |
| Main window · composer | loading · sending / waiting for gateway | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · composer | error · send error | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Main window · composer | attach images · chips | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs Picker.pickImages or a paste |
| Main window · composer | attachment error | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a rejected PNG |
| Main window · composer | retained message review / restore | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs an uncertain send |
| Main window · composer | narrow | — | — | [x] | [x] | 09, 10 narrow |
| Main window · composer | light / dark | [x] | [x] | [x] | [x] |  |
| Settings sheet | default | [x] | [x] | [x] | [x] | 03-settings |
| Settings sheet | empty · no saved gateway URL | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | loading · config reload | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | error · node setting save fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Needs a read-only state file |
| Settings sheet | disabled · switch while saving | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | focused · info / switch | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | hover · switch / button | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | keyboard focus ring · close / switch | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Settings sheet | narrow | — | — | [x] | [x] | 03 narrow |
| Settings sheet | light / dark | [x] | [x] | [x] | [x] |  |
| Settings sheet | forget gateway · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Only for a shell-managed gateway |
| Setup card | default · first run | [x] | [x] | [x] | [x] | 04-first-run |
| Setup card | change gateway · saved profile, Retry | [x] | [x] | [x] | [x] | 11-setup-change |
| Setup card | filled · address, token, name | [x] | [x] | [x] | [x] | 12-setup-filled |
| Setup card | plaintext · ws:// consent switch | [x] | [x] | [x] | [x] | 13-setup-plaintext |
| Setup card | error · validation / connection | [x] | [x] | [x] | [x] | 14-setup-error |
| Setup card | busy · Connecting… | [ ] manual | [ ] manual | [ ] manual | [ ] manual | Transient |
| Setup card | disabled · fields while busy | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Setup card | focused · field | [x] | [x] | [x] | [x] | 12-setup-filled |
| Setup card | hover · button | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Setup card | keyboard focus ring · field / button | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Setup card | narrow | — | — | [x] | [x] | 04, 11, 12, 13, 14 narrow |
| Setup card | light / dark | [x] | [x] | [x] | [x] |  |
| Tray panel | default · connected | [ ] manual | [ ] manual | — | — |  |
| Tray panel | empty · no profile | [ ] manual | [ ] manual | — | — |  |
| Tray panel | node off | [ ] manual | [ ] manual | — | — |  |
| Tray panel | node connecting / restarting | [ ] manual | [ ] manual | — | — |  |
| Tray panel | node error / chat error | [ ] manual | [ ] manual | — | — |  |
| Tray panel | focused | [ ] manual | [ ] manual | — | — |  |
| Tray panel | hover | [ ] manual | [ ] manual | — | — |  |
| Tray panel | keyboard focus ring | [ ] manual | [ ] manual | — | — |  |
| Tray panel | light / dark | [ ] manual | [ ] manual | — | — |  |
| Session context menu | default · copy / delete items | [ ] manual | [ ] manual | — | — | Native popup; the window screenshot does not include it |
| Session context menu | hover · item | [ ] manual | [ ] manual | — | — |  |
| Session context menu | focused | [ ] manual | [ ] manual | — | — |  |
| Session context menu | keyboard focus ring | [ ] manual | [ ] manual | — | — |  |
| Session context menu | light / dark | [ ] manual | [ ] manual | — | — |  |
| Delete chat dialog | default | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | loading · delete in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | error · delete fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | focused | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | hover · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Delete chat dialog | narrow | — | — | [ ] manual | [ ] manual |  |
| Delete chat dialog | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | default | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | loading · forget in flight | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | error · forget fails | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | focused | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | hover · destructive action | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Forget gateway dialog | narrow | — | — | [ ] manual | [ ] manual |  |
| Forget gateway dialog | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | default · image open | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | loading · decoding | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | error · image failed | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | focused · close | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | hover · close | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | keyboard focus ring | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Image viewer | narrow | — | — | [ ] manual | [ ] manual |  |
| Image viewer | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Tooltip | default · session preview | [ ] manual | [ ] manual | — | — |  |
| Tooltip | default · endpoint (status) | [ ] manual | [ ] manual | — | — |  |
| Tooltip | default · settings info | [ ] manual | [ ] manual | — | — |  |
| Tooltip | hover | [ ] manual | [ ] manual | — | — |  |
| Tooltip | focused · info trigger | [ ] manual | [ ] manual | — | — |  |
| Tooltip | narrow | [ ] manual | [ ] manual | — | — |  |
| Tooltip | light / dark | [ ] manual | [ ] manual | — | — |  |
| Toast / banner | default · connection notice | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | action · Allow this host | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | error · copy / open / artifact | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | focused · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | hover · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | keyboard focus ring · action | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |
| Toast / banner | narrow | — | — | [ ] manual | [ ] manual |  |
| Toast / banner | light / dark | [ ] manual | [ ] manual | [ ] manual | [ ] manual |  |

## Summary

- Screen × state rows: **118**
- Capture cells: **472**
- Shot cells: **106**
- Manual cells: **306**
- Not applicable cells: **60**

Manual states are real states of the app; they are marked manual instead of being faked. The visual harness cannot reach them because they need a different gateway (error, no chats, approval), a transient frame (loading), a native popup (menu, alert dialog, tray), a picked image, or a file-system failure (settings save).

## What the visual harness covers

- `scripts/visual.sh` starts a dark window and a light window, runs every console flow against both, then does the same for a first-run window with no saved profile.
- Every flow writes four pictures: normal dark, normal light, narrow dark, narrow light. The dark window writes the base name; the light window adds `-light`.
- The fixture pins its scheme before mount; the light window really is the app's light tokens. The two schemes are separate windows because a runtime `setColorScheme` cannot change a pinned fixture.
- The flows reset shared window state (search, draft, sidebar, setup fields) so one flow does not leak into the next.
- A failed run restores the whole previous picture set; the script removes dead `*.png` files on a successful run.
