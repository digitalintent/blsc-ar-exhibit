# Exhibit setup

**On BLSC's Windows computer, use the installer.** Staff steps are in the [staff guide](staff-guide.md). The section below is for whoever sets the exhibit up the first time. The rest of this page is for running it from the code.

## First-time setup with the installer

1. Install it from the [latest release](https://github.com/digitalintent/blsc-ar-exhibit/releases/latest), and choose a staff password.
2. Plug in the exhibit's camera, then open **Find cameras** in the Start menu. If the camera isn't number 0, open **Arcade settings** in the Start menu and change the number in `VISION_ARGS`.
3. Start the arcade and open the panel. Log in, open **Setup**, set the floor size, then find and accept the corners.
4. **Moving from a copy of the code?** Close both, then copy `data/config.json` into `C:\ProgramData\BIG Little AR Arcade`. It holds the calibration and panel settings.
5. Set the computer never to sleep while it's plugged in.
6. If the game opens on the wrong screen, see `KIOSK_BROWSER_ARGS` in section 2.

Settings, calibration and logs are in `C:\ProgramData\BIG Little AR Arcade`. Uninstalling leaves that folder.

## Running it from the code

How to make the workstation run the exhibit on its own: start on boot, restart anything that crashes, and keep logs (`SPEC.md` R-1, R-2, R-5).

Below are the steps for Windows, Linux and macOS. Only the Windows files have been tried, and only partly (see each section).

## 1. Install and build

On the workstation, logged in as the user that will run the exhibit:

1. Install Node.js 24, pnpm (`corepack enable`), uv and Google Chrome (Edge or Chromium also work).
2. Get the code, for example into `~/blsc-ar-exhibit` (on Windows, `C:\Users\<you>\blsc-ar-exhibit`).
3. From that folder:

   ```sh
   pnpm install
   uv sync --directory vision
   pnpm build
   ```

Run `pnpm build` again after every update.

## 2. Settings

Copy `ops/exhibit.env.example` to `data/exhibit.env` and fill it in:

- `PANEL_PASSWORD`: the staff password for the operator panel. Choose your own; it stays on this machine (`data/` is never committed).
- `HOST=0.0.0.0`, so staff phones on the staff network can open the panel at `http://<workstation address>:8080/panel/`. Never expose the port to the internet (S-5).
- `VISION_ARGS`: which camera. `pnpm vision --list-cameras` lists them; then use, for example, `--source camera --camera 1`. (The camera source arrives with #34.)
- `KIOSK_BROWSER`: leave empty to use Chrome, Chromium or Edge, whichever is found first. Give a full path to choose, or `none` for no browser.
- `KIOSK_BROWSER_ARGS`: extra browser flags. If the projector is a second screen, either make it the main display in the OS settings (simplest), or add `--window-position=1920,0` (the width of the first screen).

An environment variable with the same name overrides the file, which is handy for trying something once. `DATA_DIR` itself can only be changed with an environment variable, since the file lives inside it.

## 3. Try it by hand

```sh
pnpm exhibit
```

This starts the server, vision and the kiosk browser showing the game fullscreen. If any of them stops, it is started again after 1 s, then 2 s, 4 s and so on up to 30 s if it keeps failing. Stop everything with "Close the arcade" on the panel, `pnpm exhibit:close` in another window, or Ctrl+C. Starting it a second time while it runs does nothing. In kiosk mode there's no close button: press Alt+F4 (Cmd+Q on a Mac), and the exhibit opens it again a second later, so stop the exhibit first.

`pnpm exhibit --no-browser` runs without the browser.

Two faults don't stop a program, so they're handled separately:

- **The game page crashes** (the browser shows an error instead of the game). After about 30 s without the game, the browser is closed and opened again. This needs the browser that `pnpm exhibit` opens, so it doesn't happen with `--no-browser`. While testing on the workstation, don't leave a second game window open there: it hides a crash.
- **The camera stops answering** (a driver fault; unplugging the camera is handled without this). After about 30 s, vision exits and is started again.

**Camera pictures on the projector.** If how-it-works shows the camera picture, only the game on the workstation itself gets it: the one `pnpm exhibit` opens, or a browser there at `http://localhost:8080`. A game page opened on another device keeps waiting for a picture. Don't put a proxy or port forward in front of the server: everyone coming through it would look like the workstation.

## 4. Logs

Logs are in `data/logs/` (or `LOG_DIR`), one file per part:

| File             | What's in it                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `supervisor.log` | Every start, exit (with exit code or signal) and restart, for all parts, and why it restarted a browser. Start here.                  |
| `server.log`     | Connects and disconnects, staff commands, settings changes, logins, game mode changes, any component reporting a problem, and errors. |
| `vision.log`     | Camera problems, detector changes, connection to the server, and errors.                                                              |
| `browser.log`    | The game's console messages and page errors, plus the browser's own messages.                                                         |

Every line starts with the time in UTC, not local time. When a file reaches 5 MB it becomes `server.log.1`, and so on; the 5 newest files are kept, so at most 25 MB per part. Logs are text only, never images (PR-2). To watch a log live: `Get-Content data\logs\server.log -Wait` (PowerShell) or `tail -f data/logs/server.log`.

## 5. Start on boot (optional)

BLSC staff start the exhibit by hand (`SPEC.md` R-1), and the installer does not set this up.

The machine should log in by itself, then start the exhibit. Choose your OS.

### Windows

1. **Start the exhibit at logon.** In PowerShell, from the repository folder, logged in as the exhibit user:

   ```powershell
   powershell -ExecutionPolicy Bypass -File ops\windows\install-task.ps1
   ```

   This adds a Task Scheduler task, "BLSC exhibit", that runs `ops\windows\start-exhibit.cmd` in a minimised window when this user logs on. That script restarts the exhibit if it ever stops. To remove it: `Unregister-ScheduledTask -TaskName "BLSC exhibit"`.

2. **Log in automatically.** Press Win+R, run `netplwiz`, untick "Users must enter a user name and password to use this computer" and enter the password. If the tick box is missing, first turn off Settings → Accounts → Sign-in options → "For improved security, only allow Windows Hello sign-in". Sysinternals Autologon also works. On a computer managed by BLSC's IT, ask them first.
3. **Never sleep, never turn the screen off.** In an administrator PowerShell:

   ```powershell
   powercfg /change standby-timeout-ac 0
   powercfg /change monitor-timeout-ac 0
   powercfg /change hibernate-timeout-ac 0
   ```

   Also turn off the screen saver, and set Windows Update's active hours to cover opening hours.

To stop the exhibit, use "Close the arcade" on the panel, or `pnpm exhibit:close`. If you end the exhibit from Task Manager instead, also end its `node`, `python` and browser processes, or restart the computer.

Tested: the task's settings were checked with `New-ScheduledTask` on Windows 11, but the task hasn't been registered and run through a real reboot yet.

### Linux (Ubuntu or similar, with a desktop)

1. **Start the exhibit with the desktop.** Copy `ops/linux/blsc-exhibit.service` to `~/.config/systemd/user/`, check `WorkingDirectory` and the path to `node` (`command -v node`) in it, then:

   ```sh
   systemctl --user daemon-reload
   systemctl --user enable --now blsc-exhibit
   ```

   systemd restarts the exhibit if it ever stops. Stop it with `systemctl --user stop blsc-exhibit`. Its own messages: `journalctl --user -u blsc-exhibit`.

2. **Log in automatically:** Settings → Users → Automatic Login (GNOME). Other desktops have a similar setting in their login manager.
3. **Never blank the screen:** Settings → Power → Screen Blank: Never, and Settings → Privacy → Screen Lock: off. Or: `gsettings set org.gnome.desktop.session idle-delay 0`.

If the service doesn't start with the desktop (some lightweight desktops don't start `graphical-session.target`), use the desktop's "Startup Applications" to run `node ops/src/main.ts` in the repository folder instead.

Not tested yet.

### macOS

1. **Start the exhibit at login.** Copy `ops/macos/org.digitalintent.blsc-exhibit.plist` to `~/Library/LaunchAgents/`, set the path to `node` (`command -v node`) and the repository folder in it, then:

   ```sh
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/org.digitalintent.blsc-exhibit.plist
   ```

   launchd restarts the exhibit if it ever stops. To stop it: `launchctl bootout gui/$(id -u)/org.digitalintent.blsc-exhibit`.

2. **Camera permission:** run `pnpm exhibit` once from Terminal and allow camera access. Check the camera still works when the exhibit starts at login; macOS may ask again.
3. **Log in automatically:** System Settings → Users & Groups → "Automatically log in as" (needs FileVault off).
4. **Never sleep:** System Settings → Displays / Energy: never turn the display off, prevent sleeping. Or: `sudo pmset -a sleep 0 displaysleep 0`.

Not tested yet (only the file's format was checked).

## 6. Projector

If the picture reaches the projector over the network, through projection software on the workstation, use these settings. They performed much better in a test in December 2026:

- **Connection:** connect both the projector and the workstation by Ethernet cable, not Wi-Fi.
- **Projection software:** choose movie mode, and set the bandwidth to the highest it allows.

Not checked yet:

- **Delay.** Step sideways and watch how far your dot lags behind you.
- **Restarting.** Restart the workstation and see whether the projection software reconnects by itself with the same settings. If it doesn't, staff have to reconnect it each time.
