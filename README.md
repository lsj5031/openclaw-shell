# OpenClaw Shell

<img src="assets/icon.png" alt="The OpenClaw claw on Space Dark" width="72" align="right">

OpenClaw Shell is a chat window for an OpenClaw gateway on Windows. It runs from
a folder you can copy or move: one window, one tray icon, and a native chat view
with no browser engine inside. You type a message, OpenClaw answers in the same
window, and the files it produces appear in the reply. The gateway is a separate
program that you install and run yourself.

![The console: sessions on the left, the chat pane at rest](docs/screenshots/01-console.png)

## Promo video

[![OpenClaw Shell promo video: a live chat run with Stop beside the composer](docs/media/openclaw-shell-promo-poster.png)](docs/media/openclaw-shell-promo.mp4)

A 33-second silent tour of the app, recorded from the real chat window: the chat,
code blocks and file cards, inline images, a streaming reply, the approval card,
Settings and session search. [MP4](docs/media/openclaw-shell-promo.mp4) ·
[WebM](docs/media/openclaw-shell-promo.webm). Record and compose it again with
`bash tools/promo/record-promo.sh`.

## What you need

- Windows 10 or 11.
- A gateway address and its token. The gateway prints the token when it starts.
- The portable zip, `OpenClaw Shell.zip`. Unzip it and start `OpenClaw Shell.exe`.
  There is no installer and no setup wizard.

This app is built for Windows only. No other system has a package.

Download `OpenClaw Shell.zip` from the
[Releases page](https://github.com/lsj5031/openclaw-shell/releases/latest), or build the
zip yourself:

1. Install Node.js 24 or later.
2. Install the Rust toolchain. The build needs `cargo`.
3. Install the `nsh` command: in PowerShell, run
   `irm https://nsh.dev/install.ps1 | iex`. This repository builds with 0.10.0.
4. Open a terminal in the repository folder and run `node tools/package.ts`.
5. The build writes `.nsh\build\OpenClaw Shell.zip`. Use this file; it is the
   only package the app has.

## First run

1. Unzip `OpenClaw Shell.zip` into a folder you can write to, for example
   `C:\Users\<you>\OpenClaw Shell`. Keep the `nsh` folder next to the exe.
2. Start `OpenClaw Shell.exe`.
3. The window opens on **Connect to your gateway**. Enter the gateway address
   (`wss://gateway.example.com:18789`), the token, and a name if you like.
4. Press **Connect**.
5. Approve **OpenClaw Shell** in the gateway's device pairing view.
6. The header says **Connected**.
7. Press **New chat** and type your first message. Press Enter to send it.

![First run: connect to your gateway](docs/screenshots/04-first-run.png)

The shell makes its own device key in `state\identity.json` beside the exe. If
the OpenClaw desktop app already ran on this PC, the shell reads that profile in
`%APPDATA%\OpenClawTray` and connects without the setup card.

## Everyday use

**The chat window.** The session list is on the left and the conversation is on
the right. The header shows the connection state, a button to hide the list, and
Settings.

**The session list.** Chats are grouped under **Pinned**, **Needs attention**,
**Running** and **Recent**. The search box above the list filters by title and by
message text. **New chat** starts a session. The unfilled **Newest** / **Oldest**
control beside **Recent** flips the order. A right-click on a chat copies its
session ID, its title or its latest message, or deletes the chat.

**The conversation.** Replies come as real text: headings, lists, tables, links
and code blocks, each with a labelled **Copy** button. A picture appears inline;
select it to enlarge it, and press Escape to return. A file the agent reports
shows as a card: select it to open it, use the down arrow to save it, and the copy
button to copy its path. A PDF from the gateway is saved to `state\artifacts\`
and opened in your PDF reader.

**A run in progress.** The reply streams in and **Stop** replaces **Send** beside
the composer.

![A run in progress: the reply streams in, with Stop beside the composer](docs/screenshots/02-running-session.png)

**The composer.** Type a message and press Enter to send. The plus button
attaches up to four PNG images, and a paste of an image file works the same way.
Each image shows as a chip you can remove. The draft text and its images stay
with that chat when you switch chats or reopen the window.

**Approvals.** When the gateway asks to run an action, a card above the composer
shows the details with **Deny** and **Allow once**. Keyboard focus moves to
**Deny** when the card appears: press **Tab** to reach **Allow once**, then **Enter**
to confirm. In Settings, **Run shell commands** is indented under **Remote commands**
and is available only while **Remote commands** is on.

**The tray icon.** A click opens a small panel with the state of the chat
connection and of the node, the buttons **Open chat** and **Restart node** (or
**Retry node**, or **Turn node on**), and **Quit**. The window's close button
hides the window and the app keeps running in the tray. Use **Quit** in the tray
menu or the panel to stop it.

## Settings

The gear in the header opens Settings on the right side.

- **Show thinking** — shows the thinking text the model sends, when it sends any.
- **Connection** — the saved gateway address, **Change gateway** to open the
  setup card again, and **Forget gateway** to remove the address and token you
  entered here.
- **Remote commands** — lets the paired gateway run a program on this PC as your
  Windows user. Off by default.
- **Run shell commands** — sits under **Remote commands**; lets remote commands use
  `cmd`, `powershell`, `pwsh`, `wsl`, `sh` or `bash`. Off by default, and turning
  **Remote commands** off turns this off too.
- **Start hidden in tray** — starts the app with no window.

![Settings: the gateway connection, remote commands, and the shell-access switch](docs/screenshots/03-settings.png)

The app follows the Windows light or dark appearance; there is no separate
appearance switch.

## Keyboard shortcuts

- **Enter** — send the message.
- **Shift+Enter** — add a line to the message.
- **Escape** — close the open dialog, menu or enlarged image.

## Troubleshooting

**The exe does not start, or a message says something is missing.** Unzip the
whole archive. `OpenClaw Shell.exe` needs the `nsh` folder from the same zip
beside it. Do not run the exe from inside the zip viewer.

**Windows says "Windows protected your PC".** The exe is not code-signed. Choose
**More info**, then **Run anyway**, if you trust where the zip came from.

**Antivirus holds or removes the exe.** An unsigned program that runs from a
folder is often flagged. Add the app folder as an exclusion, or restore the file
from quarantine, then start the exe again.

**Windows Firewall asks about the app.** Allow it. Keep the folder path the
same: the rule matches that path, so a moved folder asks again. The app only
makes outgoing connections to the gateway.

**The header says "Approval required".** Open the gateway's device pairing view
and approve **OpenClaw Shell**. The app connects by itself after that.

**The header says "Connection failed".** Check the address and the token. Use
`wss://` and the gateway's port. Remove any username or password from the
address, and enter the token in its own field. A `ws://` address works only on
this PC (loopback) or after you switch on **Allow unencrypted ws://** for that
host on the setup card; the warning bar also offers **Allow this host** for a
saved gateway.

**"Permission denied" or the app cannot save its state.** Move the app folder to
a place you own, such as your user folder or Documents. A folder under
`Program Files` needs administrator rights to write.

**The window is empty.** **No chats yet** means the gateway has no session for
this device: press **New chat**. **Choose a chat** means the list is waiting for
a selection. **Waiting for the gateway…** means the connection is not ready yet.

**Nothing opens on a second start.** One copy runs at a time. Look for the tray
icon, or the window that is already open.

**The tray shows the node as off or idle.** Another OpenClaw app on this PC, such
as the desktop tray app, has the node. Chat stays connected. Close that app, then
press **Restart node**.

**The connection keeps dropping.** Open `state\shell.log` beside the exe. It
holds the connection messages and is replaced when it passes 1 MB.

## Where the app keeps its data

Everything the app saves is in one folder beside the exe:

```text
<app folder>\state\config.json     settings, saved tokens, allowed hosts, active chat
<app folder>\state\gateway.json    the gateway address and its token
<app folder>\state\identity.json   this PC's device key
<app folder>\state\shell.log       connection messages, replaced at 1 MB
<app folder>\state\artifacts\      PDFs saved from a reply
```

On Windows, `%APPDATA%\OpenClawTray` may also hold the profile of the OpenClaw
desktop app. The shell reads that profile when it exists and never writes to it.

The `state` folder belongs to your Windows account, SYSTEM and Administrators.
Keep it when you move the app folder: it holds the device key and the saved
token.

**Update.** Quit the app. Unzip the new package into the same folder and replace
the files it asks about. Start the exe. The `state` folder stays as it is, so the
device key and the saved token still work.

**Remove.** Quit the app from the tray, then delete the app folder. The device
key goes with it; a later install makes a new one and the gateway must approve it
again. To remove only the saved gateway, use **Forget gateway** in Settings.
`%APPDATA%\OpenClawTray` belongs to the desktop app, not to this one; remove it
with that app.
