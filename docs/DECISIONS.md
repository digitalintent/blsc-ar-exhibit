# Decisions

Choices that aren't obvious from the code or `SPEC.md`, and why we made them. Newest first. Each entry gives the date, the decision, the reason and the issue or PR it came from. If a decision is reversed, add a new entry rather than editing the old one.

## 2026-12-28: Camera restarts, and closing

**Vision sends no detections while it learns the empty floor.** It used to send empty lists. After any camera restart the game took those as "the camera is back and everyone has left", and threw away the game being played. Silence means "can't tell", so the game waits. Re-learning during a game now pauses it for a second or two.

**Choosing the camera already in use doesn't open it again.** On a new installation the first choice is often the camera already running, and opening one takes 10 to 20 s. It's compared by the name it had when opened, since numbers can shift.

**The camera opens on its own thread, except on macOS,** so a driver that hangs while opening is noticed like any other hang. macOS shows its permission prompt only from the main thread.

**Status has `camera_starting`.** Without it the panel told staff to restart the arcade during an ordinary camera change.

**The settings file can fail to save without stopping the server.** Windows won't replace a file that another program is reading, and that crashed the server. It now writes into the file instead, and if that fails too, carries on and tells staff.

**The exhibit won't start beside another copy on its port.** The kiosk showed the other copy's game, and neither way of closing could reach it. We check by connecting: Windows allows 0.0.0.0 and 127.0.0.1 to be taken separately, so trying to listen isn't proof.

**A leftover kiosk browser is closed before a new one opens, and at closing.** On the exhibit laptop, an Edge window from an earlier run was still open. Each new Edge handed over to it and exited, so the supervisor restarted it every 30 s, for ever. We find it by the `kiosk-profile` folder in its command line, so nobody's everyday browser is touched. That means listing processes with PowerShell on Windows, about a second at each browser start and at closing. A saved pid would be quicker, but the window left open may not be the one we started.

**No starting page: the kiosk opens the game directly.** Reed's call, reversing the one below that showed the panel's address on the wall for 12 s. Visitors could see it, and could try the panel. The address and version are in `server.log` at each start, and the staff guide tells staff how to reach the panel.

**The camera preview and the camera view are separate switches.** Reed's call: staff setting up need the picture without putting it in front of visitors. The preview belongs to one panel's connection, so it can't be left on by mistake, and another panel doesn't get pictures it didn't ask for.

**The preview always shows the real camera picture.** Reed's call: with the default, `mask`, staff couldn't see the tape they were lining up. The cost is that a staff device can show recognisable people while the wall shows only shapes. It's limited to logged-in panels that ask, on the staff network, and is never stored. It has its own message, `preview_frame`, so the wall can't get it by mistake.

**The panel says "Show the camera view on the wall", not "Turn camera view on",** which sounded like switching the camera itself on and off.

## 2026-12-29: Choosing the camera

**The camera is a setting, chosen by name in the installer or on the panel.** Before, it was a number in `VISION_ARGS`, and the default, 0, is usually a laptop's webcam. Both places now write the same `camera` setting, so the last choice wins. `--camera` still sets the one used until someone chooses.

**A chosen camera is found by name, and never replaced by another.** Camera numbers change when something is plugged in. If the chosen camera is missing, vision says so and keeps looking: a webcam filming visitors' faces is worse than no picture. Two cameras with the same name are told apart by number, so those two can still swap.

**Vision opens no camera until the server has sent the settings.** Otherwise every start would switch the webcam on for a moment. Without a server it opens the default after 5 s.

**The installer asks after the files are copied,** because it uses our own Python to list the cameras. A new installation makes you pick, or say you'll do it later. An update keeps the current camera.

**New dependency: cv2-enumerate-cameras** (MIT). OpenCV can't say what a camera is called. This lists names in the order OpenCV numbers them, without opening any camera, so it's safe while the exhibit runs. On a Mac it brings in Apple's AVFoundation bindings.

## 2026-12-29: The whole panel is behind the password

**Nothing on the panel works before the staff password (#31).** This reverses "The panel's 'Close the arcade' needs no password" and "Setup is shown only after the staff password, but this isn't security" below. The server enforces it: it refuses every staff command from anyone who hasn't logged in, whatever they say they are, and sends a panel nothing until then.

**When the connection drops, a logged-in panel stays on screen,** with its controls off, so staff can read what's wrong. It logs in again by itself. A panel that never logged in shows only the login.

## 2026-12-28: Star hop, a second constellation game

**Star hop is its own mode, beside Constellation.** Feedback was that a child should be able to walk a whole constellation, one star at a time, instead of getting one star per person. Constellation stays as it was, because covering every star together is a different game. The two share the sky, the layout and the drawing (`SkyScene`).

**Stars can be lit in any order, and stay lit.** A fixed order would need numbers or arrows that a 4-year-old has to follow, and would leave a second child with nothing to do.

**It shows as much of the constellation as fits, up to 12 stars.** Stars can be 45 cm apart, closer than Constellation's 60 cm, because nobody has to stand on neighbouring stars at once. On 2.2 × 1.8 m that gives 4 to 12 stars, and a bit under half the time it's the whole constellation. The zoom out shows the rest. Twelve keeps a big floor from becoming a chore for one child.

**A star lights after 0.5 s.** It's a starting value to tune on site.

**The score is stars lit, not constellations finished.** Constellations here have different numbers of stars, so counting them wouldn't be fair, and a group that leaves early still gets something.

**The lobby can put two circles beside the red ring's spot.** With four choices, How it works no longer fitted on the 2.2 × 1.8 m floor. Shrinking the circles again would have left too little room to stand between them.

## 2026-12-28: How it works, a tour visitors choose

**How it works is a mode, chosen with the red ring like a game.** Reed's call: visitors should be able to ask for it themselves, and it should be something to do, not a film to watch. It lives in `game/src/modes/how-it-works/`. Its `guide` flag tells the shell it isn't a game: whole screen, no wrap-up, and last in the lobby.

**The picture staff can switch on is now called the camera view,** in the panel and the docs. Two different things called "how it works" would confuse staff. The message is still `set_explain_view`.

**The heading is across the top, not in a side strip.** In play, nobody noticed words in the strips. The words, picture and progress marks are always in the same places, and each slide shows one thing. A drawing of the whole room at once was too much to take in.

**Every slide lasts 12 s, with no button.** Slides that wait for people to do something could get stuck or be rushed by one child. The time is one constant, `SLIDE_SECONDS`.

**The corner and empty floor slides are replays.** The real ones happen when staff set up, on an empty floor. Lighting up a corner when someone stands on it is live.

**The slide with the count asks whether the number is right.** People who touch become one shape and count as one, because the computer looks for change and not for people. Letting visitors find that out is the lesson, so it isn't hidden.

**The game asks for pictures in its `status`, and the server switches them on in vision.** The tour needs them without changing what staff chose in the panel. Because the request is part of the heartbeat, it can't be left on by mistake: it ends with the tour, or when the game page goes away. Game pages on other devices can't ask, since they may not see pictures.

**The tour fills in the green rings that vision draws on the silhouettes.** The rings are part of the picture vision sends, and the tour has to show the shape before it shows the dot. The game goes by what's on either side of a ring's line, so vision stayed as it is.

**Lobby circles shrink from 0.38 m to at least 0.26 m when they don't all fit.** The 2.2 × 1.8 m floor only had room for two, so the third choice was missing.

## 2026-12-24: A Windows installer, and releases

**Staff install one file that holds everything,** including Node and Python, so nothing else has to be on the computer. `packaging/src/build.ts` puts together a folder laid out like the repository, and Inno Setup turns it into an ordinary Windows installer. Inno Setup is free, and its script is readable. Electron would have added a second browser and a rewrite of the supervisor, and packing everything into a single `.exe` tends to upset antivirus programs.

**Settings live in `C:\ProgramData\BIG Little AR Arcade`, apart from the program.** An update replaces the whole program folder, and the calibration must survive that.

**Publishing a GitHub release starts everything,** the same way as Digital Intent's website. The draft is where the team writes the notes and picks the version. Nobody reviews the build: `main` is meant to be ready at any time. What stands in for a reviewer is a clean Windows machine that installs the build, starts it from the desktop shortcut, closes it, updates over the top and uninstalls it (`packaging/windows/smoke-test.ps1`). It has no camera or projector, so those still need a person.

**A release is held back as a pre-release until its installer is ready.** Building and trying it takes several minutes, and staff bookmark the latest release. Without this they could find one with nothing to download, or one that failed.

**`production` is what staff have.** It moves last, and only forward, to the exact commit that was built and tried. A failed release never touches it.

**The version is the release's tag,** and nothing else. Keeping it in `package.json` too would need a pull request for every release, and the two could disagree. The build puts it in the installer and on the starting page.

**The installer isn't signed,** so Windows warns about an unknown publisher. Accepted for now: a certificate costs money and needs an identity check.

**The kiosk opens a starting page first,** with the panel's address for staff phones. The address can change from day to day, so it's shown at every start. It stays up for 12 s.

**The firewall rule covers private network addresses only,** on any type of Windows network, since Windows often labels a workplace network "public".

**New development dependency: esbuild,** to bundle the TypeScript into single files. Node won't run TypeScript from `node_modules`, and pnpm's links there don't survive copying.

## 2026-12-24: Closing the exhibit

**The panel's "Close the arcade" needs no password.** It's a daily job, like the other Today controls, and the exhibit restarts with a double-click. The catch, accepted: anyone on the staff network who opens the panel can close it, so the computer must not be on the visitors' Wi-Fi. If that changes, this button is the first to put behind the password (#31).

**The panel asks the server, and the server asks the supervisor** over the channel Node gives a parent and child process. The server can't close things itself: the supervisor would start them again.

**The supervisor also has its own channel on the computer** (`ops/src/control.ts`): a named pipe on Windows, a socket file elsewhere. `close.ts` uses it, so the exhibit can be closed when the server has hung. Holding it also means a second double-click on the shortcut can't start a second copy. A lock file would be left behind by a crash or power cut; a pipe isn't.

**The server exits if the supervisor disappears.** Otherwise it would hold the port and the next start would fail.

## 2026-12-24: Name, starting by hand and who maintains it

**The official name is "BIG Little AR Arcade",** with "BIG" in capitals. BLSC has approved it for the MVP. It's used wherever people see a name. The repository, packages and code keep "floor game" and "exhibit", since renaming them would help nobody.

**Staff start the exhibit; it no longer starts with the computer.** This changes R-1. The computer has other uses, some days the exhibit isn't wanted, and staff have to switch on and connect the projector by hand anyway. The start-on-boot files in `ops/` still work for anyone who wants them.

**Digital Intent maintains the exhibit after handover.** BLSC staff install new versions and send requests or problems to Digital Intent.

## 2026-12-23: Running unattended

**Camera pictures go to a game page only if it's on the server's computer.** Before, anything that said it was the game got them. The connection must come from this computer, and a web page that opens it must also come from this computer (`server/src/local.ts`). This needs no password or setting. It doesn't stop programs or other users on the computer, pages from other ports there, or anything that forwards connections through it (a proxy, a port forward, `vite --host`). Panels still need the password, and #31 is unchanged.

**The supervisor restarts the browser when the game page has been gone for 30 s.** A crashed page leaves the browser running. The server answers `GET /health` with whether the game on its computer has sent anything in the last 10 s. It's plain HTTP, so the message contract doesn't change. Nothing happens if the server doesn't answer. A browser that has just started gets 2 minutes. A page that has never connected since the supervisor started is left alone, so a broken setup isn't restarted for ever. The catch: a page that crashes while first loading after boot isn't recovered.

**The server remembers whether how-it-works is on** and tells the game and vision when they connect. It isn't saved, so it's off after a server restart.

**Vision exits if one camera call takes over 30 s.** A stuck driver call can't be interrupted, and the process otherwise looks healthy. Unplugging doesn't do this: reads fail quickly and vision keeps retrying. Under `pnpm dev:camera` or `pnpm start`, which don't restart anything, this now stops everything.

## 2026-12-23: The panel has a Today view and a Setup view

**Visitors now run the games themselves, so the panel is split by who needs it.** Today is for any staff member: what's showing, a few game controls and what to do if something's wrong. Setup is for whoever installs the exhibit. The maintainer said the panel's purpose had changed; this particular split was proposed and not yet commented on, so it's kept to layout and easy to change.

**Setup is shown only after the staff password, but this isn't security.** The server's rules are unchanged (#31 is still open), so finding corners or switching detector needs no password as far as the server is concerned. One result: with no `PANEL_PASSWORD` set, Setup can't be reached from the panel.

**A game is "now" only during its intro or while playing.** `status.mode` keeps the last game played, so comparing that alone made a click on it from the lobby do nothing. While the camera is lost, a choice is still sent: the game holds it and starts when the camera returns.

**Restart and end are off during a lost camera.** The status doesn't say whether the pause began during a game, so the panel can't know they'd do anything.

**The panel names Dots as the marker check.** The game's status doesn't say which modes are hidden from visitors, and this wasn't worth a contract change. A second hidden mode would be.

**Today doesn't show how many people are there.** Detections go only to the game, and no message the panel receives has a count.

## 2026-12-23: Leaving ends the game

**There's no finish spot any more. Walking off the floor ends a game.** Reed's call after playing it: leaving is what people do anyway, so it needs no explaining. The spot also took a corner of a small floor away from the games, and someone waiting there could end the game by accident. `SPEC.md` SH-8 now describes leaving.

**An empty floor pauses the game after 3 s and counts down from 10,** then shows the wrap-up. Before, a game went straight to attract and its group never saw how they did. The pause means a group that steps off for a moment loses nothing. Menus go back to attract after 5 s.

**These times replace the `attract_after_seconds` setting.** One number can't suit both a menu and a game. They're in `game/src/shell/timings.ts` with the others. A value stored from before is ignored. The risk is vision losing people who stand very still, so check the 3 s on site.

**Staff who start a game on an empty floor get 30 s** before it counts as empty, so they can press the button and then invite people on.

**Constellation's 3 minutes now include celebrations.** This reverses the choice below. Simulated groups that never made a mistake played for 8 to 13 minutes, because every constellation added 6.5 s. The last celebration is still shown to its end.

**A huddle counts as a group for 8 s after it starts to look like one person.** Longer than that, the others have probably left, and the one still there is told to bring a friend. The camera can't tell the two apart.

**The States of matter wrap-up shows a tick or an empty ring for each round.** The five small crystals before it looked like one per round but were a bar for the total points, which confused Reed.

**The floor moves over while how-it-works is on,** so its picture never covers the game. The games don't need to know about it.

**Words and logos are sized by whichever is tighter, width or height.** They were sized by height only, so they overlapped on anything narrower than 16:9.

## 2026-12-23: The States of matter challenge

**The lines between solid, liquid and gas come closer on a crowded floor.** Before, a gas needed neighbours 0.9 m apart or more, however many people there were, and 8 people can't do that on 2.2 × 1.8 m. Now both lines shrink with the room each person has. The solid line stops at 0.45 m because people can't stand much closer. A test plays the game with 2 to 20 simulated people who follow the instructions, and they must win over 80% of rounds for every target. Real children will be messier, so the numbers need checking on site.

**A gas is only asked for when there's room.** That fails at about 10 people on 2.2 × 1.8 m. The targets are then solid and liquid.

**A huddle that looks like one person is still the group.** Vision doesn't separate people who are touching. Without this, a group that had just frozen would turn into one lonely gas particle and lose the round.

**The clock stops between rounds and while someone is alone**, for up to 20 s. Then the game ends, so one person can't hold the exhibit up.

**Some gas particles escape over the edge and come back to condense.** It was Reed's idea, it's what a gas in an open pan does, and it leaves a crowded floor clearer. It has no effect on the rules.

## 2026-12-23: Today's best

**Every game gets a new team name, even for the same group.** The exhibit can't tell groups apart when children queue without the floor emptying, so keeping a name could give two groups the same one. No name is used twice in a day.

**Names are science and technology words, and nobody can edit them.** Editing would mean storing typed names, and some would be children's real names.

**A score of 0 isn't put on the board**, and neither is a game that staff cut short by switching mode. Ending it with the panel's "End this game" does count.

## 2026-12-23: The shell on the wall

**The shell now runs the exhibit, and replaces the attract screen and the mode switcher.** Attract, tutorial, lobby, intro, playing, wrap-up and camera lost all have a screen. The intro and wrap-up are simple versions. The exhibit no longer starts in Dots, which only staff can start.

**All choosing by standing in circles has one off switch, `floor_choices`, on the panel.** Reed asked for it in case dwell misbehaves on site. With it off, the exhibit runs by itself: the tutorial lasts 10 s, and the lobby shows the next game for 8 s and starts it.

**Only people inside the tape can choose.** The floor counts people up to 30 cm outside and shows them on the edge, which is right for playing. But a parent watching beside a circle could otherwise fill it.

**Constellation lasts 3 minutes, and the clock stops during celebrations.** The score is how many a group finishes. Stopping the clock means a celebration doesn't cost a group playing time, and is never cut short. States of matter ends after 75 s, as long as its planned 5 rounds, until it becomes a challenge (M-3).

**Each mode draws its own lobby and intro picture, in `picture.ts` in its folder.** So adding a game still changes nothing else. It is one small animation used at two sizes, not a separate one for the intro.

**Footprints walk up and down the sides** instead of wandering over the whole screen, to stay clear of the logos.

**The host is three SVG files and a list of lines** in `game/src/shell/host/`, so BLSC can swap the animal without touching code.

## 2026-12-23: Shell states: what the spec left open

**The state logic is `game/src/shell/state.ts`, and nothing uses it yet.** It covers the states and moves in `SPEC.md` SH-1, SH-2, SH-10, SH-11 and SH-13. It landed first because every other part of the shell depends on it. `attract.ts` stays until the shell screens replace it.

The spec didn't say what to do in these cases. These are first choices, easy to change:

- **Locking a mode interrupts the lobby or a different game straight away.** Staff who lock it want that game now. Unlocking lets the current game finish.
- **A mode staff start by hand runs once even while another is locked.** Then the locked one returns.
- **Restarting a game goes back to its intro,** so everyone sees "Ready?" again.
- **When nobody chooses in the lobby, games that need more people are passed over.** If none fits, the lobby keeps waiting.
- **A lost camera pauses every state, not only a game.** Anything staff ask for while it's lost happens once it's back.
- **After the page loads, vision has 5 s to send something before the wall says the camera is lost,** so a reload doesn't flash that screen.

## 2026-12-22: A panel that answers every click

**Status changes are sent at once, not at the next heartbeat.** At the first on-site test the panel felt slow. The game reported its status every second and the server passed it on every two, so a click could take 3 seconds to show, with nothing on screen until then. Now the game and vision send a status straight after acting on a command, and the server tells panels whenever a status changes (ignoring the time and detection rate, which always vary). The regular heartbeats stay as they were. No message formats changed.

**The panel shows a click as waiting, and as done only when the exhibit's own status says so.** It never claims something that didn't happen: after 4 s with no answer it says who didn't respond. Restarting a mode, re-learning the floor and accepting corners have nothing in the status to confirm them, so the panel says only that they were sent.

**Settings save one at a time, as soon as they're changed.** There's no Save button to forget. Tuning on site means changing one value and looking at the result. "Saved" appears when the server sends the settings back.

**Laid out for a laptop first, and one column on a phone.** Reed runs the exhibit from a laptop. The camera picture, corner finding and the settings that affect them are now on one screen. Problems show in a bar that stays in view.

**Risky buttons ask for a second click instead of opening a dialog.** A dialog also stops the page updating while it's open.

## 2026-12-22: Constellation shows everyone, and gets harder

**Everyone keeps a marker all the time, including on a star and during the celebration.** Before, a marker disappeared once its star lit up. At the first on-site test that made it hard to tell who was where and who still had to move, especially from one constellation to the next. The marker is a hollow blue ring, so the star shows through it, and it dims during the zoom-out.

**Stars start smaller, and shrink with each constellation completed.** A star now counts within 28 cm (it was 40), then 2 cm less each time, down to 20 cm from the fourth completion on. This gives one or two people a challenge, since their constellations have few stars. The size follows the completed count, so it goes back to the start whenever the mode restarts, such as for a new group after an empty floor. The numbers are first guesses to check on site.

**Stars can be 60 cm apart and 20 cm from the edge** (they were 1 m and 40 cm, #12). On the 2.2 × 1.8 m proof-of-concept floor the old spacing had room for only 4 stars however many people came, and the few constellations that fitted kept coming back: Delphinus about half the time. Now 8 people get 8 stars there. 60 cm is still more than twice the largest star radius, so one person can't cover two stars. The risk is that people standing that close merge into one blob, which would leave a star nobody can light. That needs checking with the real camera; if it happens, raise `STAR_SPACING`. Stars are now nudged by up to 28 cm, not 35, so two stars on nearly the same spot are never spread apart, which would distort the shape.

**There's no fixed most stars any more** (it was 8). The game tries one star per person, and drops one at a time until a piece of a real constellation fits the floor with the stars far enough apart. So the floor and the constellations set the limit: in simulation, about 8 stars on 2.2 × 1.8 m, 11 on 3 × 2 m, 15 on 4 × 3 m and 18 on 4 × 4 m. When there are more people than stars, the rest help. Choosing takes under 50 ms for groups that nearly fit, and up to a quarter of a second for a crowd far too big for its floor, just as the new stars fade in.

**The last 5 constellations aren't repeated while others fit.** Before, only the last one was avoided.

## 2026-12-22: A calmer States of matter for a streamed projector

**Design for a compressed picture that arrives a moment late.** At the first on-site test the game reached the projector over the internet, and States of matter was hard to look at. Its sizes suited a big floor: on the 2.2 × 1.8 m floor, 300 particles with their glow covered more area than the floor itself. The random shaking on every frame is also what video compression handles worst.

**Small, few and slow.** 160 particles under half the old width, with no glow, so most of the floor is empty. Solid particles only sway in place (about 1 cm/s), liquid flows at about 10 cm/s, and every gas particle flies at a steady 35 cm/s (it was 120, and up to 240 near players). Players no longer heat the gas, because that made its speed uneven. Nothing random shakes. This replaces the particle numbers and "players are the heat" in the #13 entry below.

**Changes are slow fades.** A state lasts at least 1.5 s, the gap is smoothed over 0.5 s and needs to go 8 cm past a line. Colours and bonds fade, and the title no longer jumps. Rings on players are faint, since with a delay they trail behind people. This makes a state change up to a second or so slower to show, which reads better than one that flips.

## 2026-12-22: A shell around the games

**Everything outside a game belongs to one layer, the shell** (`SPEC.md` section 7.9). Before this, attract and mode switching were separate pieces and only staff could change the game. An exhibit that runs unsupervised needs visitors to be able to pick a game themselves.

**The shell replaces "attract is an overlay above the mode" (#14).** A mode's scene now runs only while a game is being played. The mode also gives up its on-floor instructions and score to the side strips, which keeps the floor clear and uses wall that was black before.

**P1 is a ring you pick up, not a person.** The camera can't tell people apart, and markers can swap when people bump together. So the red ring follows a position for as long as it can and goes back to its spot when it loses it. It exists only in the lobby, so nobody has to inherit it in the middle of a game and modes never hear about it.

**The leaderboard asks visitors for nothing.** Team names come from a list of constellations and the board empties each day. No names are typed or stored, and the best score stays beatable.

**Bright shell, dark games.** In BLSC's bright room, projected black looks grey, and yellow and white are the strongest things we can show. The change from bright to dark also tells people when the game has started.

**Pictures before words.** Children as young as 4 tried the exhibit with their parents on December 22. Instructions have to make sense to a child who can't read, with a few words for the adult.

## 2026-12-22: Corners can be a best guess

**If four patches of tape are seen but fail the strict checks, vision offers them as a best guess instead of refusing.** This loosens "a corner needs tape along both edges" (#11). At the first on-site test the camera was on a ladder. The two far marks were plainly there, but looked too small to pass, so calibration was impossible. Staff already check the corners on the picture before accepting them, so a good guess beats no answer.

**A guess is never presented as certain.** It always comes with a warning and a flag on each patch, and vision still refuses if it can't tell which patches are the corners. The risk is a partly covered corner, where the guess lands on the tape that still shows: up to about 9 cm out in simulation on the 2.2 × 1.8 m floor.

**Each patch is judged by its own shape.** With a corner missing, the outline round all the tape joins up the wrong points. So vision fits the smallest triangle round each patch and calls it a corner if tape runs along two of the sides. That holds however much the angle squashes the L.

## 2026-12-22: Track feet for a camera at an angle

**A `track_point` setting chooses what vision reports for each person: the middle of their outline (the default) or their feet.** The final exhibit's camera should look straight down, where the middle is right. For the proof of concept the camera is on a ladder at one side. From there the middle of a standing person lines up with floor well behind them: in a simulation of the 2.2 × 1.8 m floor, 0.4 to 1 m out, which is enough to miss a star or fall off the floor. Their feet are on the floor, so they land within 20 cm.

**"Feet" is the middle of the lowest 15% of the blob in the picture.** That is simple to explain, and needs no knowledge of where the camera is, so vision still knows nothing about the floor. It needs the camera the right way up. It is a setting rather than automatic because vision can't tell how the camera is mounted.

**What it doesn't fix:** from a low angle, someone in front can hide another person's feet, or their blobs can merge into one. Only a higher camera helps with that.

## 2026-12-21: Constellation uses real constellations

**The stars on the floor are part of a real constellation, one star per person.** Reed asked for more realism: visitors should feel like small parts of a vast sky. `game/src/modes/constellation/sky.ts` lays out a piece of one of 26 well-known constellations, joined by its real lines, scaled up to fill the floor, north up and east on the left, as the sky looks from the ground. Lines between lit stars are the constellation's own. When it's done, the view zooms out to the whole constellation among its neighbouring stars, with the players' stars still gold, and shows its name ("Auriga, the Charioteer"). The celebration is longer (6.5 s) to make room for this.

**Stars that sit too close together are nudged apart, by up to 35 cm.** Real star patterns are uneven, but stars on the floor must be at least `STAR_SPACING` (1 m) apart for people to stand on them. Nudging keeps the shape recognisable. The zoom-out moves each nudged star back to its true place. If no piece with one star per person fits (a group of 8 on a 4 × 3 m floor, about half the time), it uses fewer stars rather than random ones, so there is always a real constellation to name; 5 × 4 m fits every group size. When every star of the figure was on the floor, a quieter line under the name says "Constellation fully complete".

**The data is a 58 KB JSON file built once from d3-celestial (BSD-3-Clause), not a runtime dependency.** `game/scripts/build-sky.mjs` rebuilds it from d3-celestial's data files. The licence is in `SKY-DATA-LICENSE.md` beside it. Positions are Hipparcos catalogue values, accurate far beyond what a floor game needs.

**A quieter look.** Stars are small glowing points with a four-pointed glint, not cartoon stars. There's one faint ring per star showing where to stand. Players get a glow only when they're not on a star. The burst rays, ripples and row of progress stars are gone. Stars nobody is on twinkle more while people are playing, to draw them over. The background has many faint stars drifting slowly, as the sky turns.

## 2026-12-21: Background detector heals ghosts and left objects

**Anything that hasn't changed at all for 60 s becomes part of the floor.** This partly reverses "an object left on the floor stays a person until staff re-learn" (#10). The reason is ghosts. Vision re-learns the empty floor after every restart (the supervisor restarts it after a crash) and every camera reconnect (#11), and with visitors on the floor it learns them as floor. When they walk off, the bare floor where they stood doesn't match, so it shows as a person. Since detected areas never adapt, that ghost would stay all day with nobody there to press re-learn: attract would never come back and modes would count people who aren't there.

**"Not changed" is checked two ways, and a blob only heals when 90% of its pixels pass both for the whole minute.** A pixel starts its minute afresh whenever it isn't part of a blob, or when it differs by more than 8 grey levels from a snapshot taken once a second. People standing "still" sway, shuffle and turn, which keeps changing their edges (outline) and their insides (hair, then shirt), so they never reach 90%. Ghosts and bags don't change at all. Comparing frames a second apart, not one after another, catches slow movement too. The whole blob heals at once (grown slightly, to take its blurry edges), rather than pixel by pixel, which would eat people from the middle out.

**The cost, accepted:** someone truly motionless for a minute fades, and when they move a ghost shows where they stood for another minute. Neither happens in play. 60 s, 8 levels and 90% are first guesses to check on site (#37). Healing adds about 0.1 ms per frame (6.8 to 6.9 ms at 1280 × 720 on the dev laptop).

**Time comes from a clock the detector is given (`time.monotonic` by default), not from counting frames,** since the frame rate depends on the camera and the workstation. Tests pass a fake clock.

**Considered instead:** learning from a median over a longer window (people standing still during learning are still learned, and the first detections would take longer to arrive); and only flagging suspected ghosts on the panel (needs staff, which unattended running can't count on).

## 2026-12-21: States of matter as a chemistry bench

**Show the science, not just the word.** The bench is dark slate with faint graph-paper lines. Bonds are drawn between close particles: a full lattice in a solid, a few loose ones in a liquid, none in a gas. A thermometer down the right rises as the players spread out (more space between particles means hotter), with marks at the freezing and boiling lines. Gas glows orange-red, liquid blue, solid icy white. The rules are unchanged.

## 2026-12-21: Game drawing watchdog

**The game page reloads itself if it stops drawing for 5 s, and reports a problem in status after 2 s.** Phaser draws from `requestAnimationFrame` and only asks for the next frame once the current one has finished, with no `try`/`catch`. So one exception in any scene's update (a mode bug, an attract or how-it-works bug) stops drawing for good. The status heartbeat runs on its own timer and the browser process stays up, so neither the panel nor the supervisor would notice, and the wall would stay frozen. The game controller notes the time of every frame; a separate timer in `game/src/main.ts` reloads the page when frames stop. A reload restarts the game with its default mode, the server sends settings and calibration again, and the error itself is in `browser.log`.

**Only a stopped picture triggers a reload, not every uncaught error.** Many errors (a bad message, a failed image decode) don't stop the game, and reloading for them would wipe a game in progress. Watching frames catches every kind of freeze, whatever caused it.

**A hidden page doesn't count.** Browsers stop drawing pages that can't be seen, so while the page is hidden the watchdog keeps resetting the clock. The kiosk is always visible; this is for development, where the game is often in a background tab.

## 2026-12-21: A shared look in BLSC's brand

**The game wears BLSC's brand, not ours.** It's their exhibit. `game/src/theme.ts` holds their colours, sampled from the logo (navy lettering, red microscope) and the yellow accent on blscs.org, and their website's body font, Poppins. Their heading font, Acumin Pro, is a paid Adobe font, so headings are heavy Poppins. These are stand-ins until BLSC sends a brand guide. A small credit to Digital Intent Learning Society comes later.

**Poppins is bundled (`@fontsource/poppins`), not loaded from Google Fonts.** The exhibit must work with no internet. Only the Latin 500, 700 and 800 weights are bundled (about 8 KB each). The game waits up to 3 s for them before starting, because Phaser draws text once and wouldn't redraw it when a late font arrives; if they fail, it starts with the fallback.

**Designed for a projector in a bright room.** BLSC's room is lit by white fluorescent lights, so on the wall "black" is lit-up wall and dark colours come out as pale greys. Contrast has to come from bright, saturated colour, thick shapes and big type, and dark colours are only for backgrounds. Visitors watch from 4 to 5 m away.

**Calm, shown not told.** The exhibit shares a room with others and should invite curiosity rather than look like an arcade. Motion is slow when nobody is playing and livelier in response to people. Instructions are shown with animation (and later sound) and kept to a few words, pitched at grades 5 to 7. The attract screen shows footprints walking about.

**Attract footprints are small shoe prints that wander about leaving fading trails, like footsteps on an old magical map** (`game/src/footprints.ts`). They hint that the game is played by walking about. The print is Font Awesome's free shoe-prints icon (CC BY 4.0, credited in `game/src/assets/ASSETS-LICENSE.md`) because shapes built from circles looked homemade.

**Each mode gets its own palette and feel, sharing the font and brand colours.** Constellation is a night sky; States of matter is a chemistry bench. Palettes live in each mode's `scene.ts`.

## 2026-12-21: Floor rotation

**A `floor_rotation` setting (0, 90, 180 or 270 degrees clockwise) turns the floor to match the wall.** Calibration maps the tape corners in the order they appear in the camera image, so the floor on the wall had the camera's orientation. How the camera ends up mounted relative to the projection wall isn't known until install, and may change between visits while we try mounts, so a quarter-turn setting on the panel lets staff fix a sideways or upside-down projection on the spot, with no code change or ladder.

**The game turns the floor by reordering the tape corners before calibrating** (`turnCorners` in `game/src/calibration.ts`). Vision keeps reporting corners in image order, because it knows nothing about the wall. Reordering a calibration that worked can't break it, so the setting can't be refused for a good calibration.

**Floor width and height are as seen on the wall, after turning.** That's what staff measure and see, so a 90 degree turn doesn't swap the numbers behind their backs.

**No mirror setting.** A camera looking down (or at an angle) sees the floor the right way round, so turning is enough. Add one if a webcam turns out to flip its picture.

## 2026-12-10: Exhibit run mode (#16)

**A small hand-written supervisor (`ops/`, `pnpm exhibit`), not PM2 or the OS's service manager alone.** The supervisor itself is about 200 lines of TypeScript (`ops/src/supervisor.ts`), with small files beside it for logs, backoff, settings and the browser. Node runs it directly, with no new dependencies. Students can read all of it, it behaves the same on Windows, macOS and Linux, and it owns the logs. PM2 would add a large dependency and its own concepts (daemon, ecosystem file, `pm2 startup`) to learn. The OS's service manager (Task Scheduler, systemd, launchd) only starts the supervisor at login and restarts it if it ever stops.

**Each child restarts on its own, after 1 s, doubling to 30 s, reset after a minute of running.** A component that crashes straight away is retried every 30 s at most, without spinning the CPU, while the others keep running. A program that can't be found or started is logged and retried the same way, never fatal.

**One rotating log per component in `DATA_DIR/logs`: 5 MB × 5 files, every line timestamped by the supervisor.** The supervisor captures each child's stdout and stderr, so components just print, and Python tracebacks or Node stack traces from a crash end up in the log too. Each write lands whole in one file, so nothing is split or lost when a file rotates. Timestamps are UTC (ISO 8601), not local time: Node's built-in time zone data put BC an hour off in testing (it doesn't know about permanent daylight time yet), and a wrong local time is worse than a clearly labelled UTC one. Vision's own lines also keep vision's local timestamp.

**The game has no log of its own; the browser and the server stand in.** The contract has no log message and shouldn't grow one for this. The kiosk browser is started with `--enable-logging=stderr`, so the game's console messages and page errors land in `browser.log`. The server now also logs when any component starts or stops reporting a problem (`ok` in `status`), game mode and detector changes, and staff commands (`set_mode`, `reset_mode`, `set_detector`, `relearn_background`, `set_explain_view`, `request_corners`), so the server log tells the story of a day even without the game's own messages. Status messages are only logged when something changes, not every second.

**The kiosk browser is any Chromium-based browser, found per OS, with a dedicated profile in `DATA_DIR/kiosk-profile`.** Chrome is preferred, then Chromium or Edge (Edge is always installed on Windows). The setting is `KIOSK_BROWSER`, not `BROWSER`: many Linux desktops already set `BROWSER` to the everyday browser (often Firefox), which doesn't understand the kiosk flags. The browser is opened only once the server answers, and reopened like any other child if it closes.

**Vision runs with the Python in `vision/.venv`, not through `uv run`.** One process fewer on an older machine, and the pid in the log is vision's own, so staff can find and end the right process. If the venv is missing, it falls back to `uv run`. Vision defaults to `--source camera`; `VISION_ARGS` chooses the camera or another source.

**Settings live in `DATA_DIR/exhibit.env`**, read with Node's built-in `util.parseEnv`. An environment variable of the same name wins, so one-off tries don't need the file edited. The example is `ops/exhibit.env.example`; the real file, with the panel password, never leaves the workstation.

**On Windows, the logon task runs a small `.cmd` loop that restarts the supervisor.** Task Scheduler's own "restart on failure" is meant for a task that fails to start and can't be relied on when a program exits with an error. A loop is easy to read. systemd (`Restart=always`) and launchd (`KeepAlive`) do this themselves, and they also end any leftover children of a supervisor that died. Windows doesn't: if the supervisor is ended from Task Manager, its children keep running until ended too. We accepted this instead of adding Windows job objects (native code) or a pid file (risks ending an unrelated process that got the same pid). The supervisor stops its children itself on Ctrl+C, closing its window, or its own errors.

**Start on boot can't be finished until the workstation's OS is known (#20).** All three options are written and kept short. Only the Windows task's settings have been checked, with `New-ScheduledTask`; none has been through a real reboot.

## 2026-12-10: Attract mode and how-it-works (#14)

**Attract is an overlay scene above the mode, not a pause.** The mode keeps running underneath, dimmed, so modes don't need to know about attract and empty-floor visuals (like the drifting gas in States of matter) still show through. The timing lives in a plain class (`game/src/attract.ts`) that the scene only reads, so it's tested with fake time.

**Attract replaces the "Waiting for the camera…" overlay.** When vision stops sending detections for longer than `STALE_AFTER_SECONDS` (1 s), attract shows straight away, with a small "Waiting for the camera…" line underneath. One screen means nothing can fight over the middle of the projection, and a lost camera looks calm, like an empty floor.

**Attract goes away once someone has been on the floor for 0.5 s with vision live.** Without that, a one-frame false detection would hide attract and then make the room wait the whole timeout for it to come back. The floor's own smoothing keeps a marker for 0.3 s through a missed detection, so people flickering during play never bring attract up early: the timeout restarts whenever anyone is on the floor.

**After an empty floor, the mode restarts when people step on; after a camera dropout, it carries on.** An empty floor for the whole timeout means the next people are probably a new group, so they get a fresh game (Constellation's count back to zero, for example). If the camera drops out while people are playing and comes back with them still there, the game carries on as if nothing happened. If the floor stays empty for the timeout after a dropout, that counts as a new group too.

**`set_mode` during attract switches the mode underneath, and attract stays up.** Attract shows "Now playing: <name>" for the new mode, so staff can see the change took effect without walking onto the floor.

**How-it-works is a picture-in-picture panel in the bottom right corner, on top of everything, attract included.** It's at most 30% of the screen's width and 40% of its height, keeping the picture's shape (16:9 or 4:3). The game keeps running around it. If staff turned it on, they want visitors to see it, and an idle floor is when it's least in the way.

**The game draws its own detections over vision's picture, plus the tape outline.** Vision's picture already has green rings, but the yellow circles come from the `detections` the game actually uses, and the blue outline is the game's calibration. So the panel shows the link from "what the camera sees" to "what the game plays with". Detections are drawn even before the first picture arrives (for example with the mouse tool, which sends no pictures), on a dark box with "Waiting for the camera picture…".

**Pictures count as stopped after 3 missed pictures, and never sooner than 2 s.** At the default 5 a second that's 2 s; at a low `explain_rate` it waits longer. Then the picture is hidden and "The camera picture has stopped." shows in its place.

**One reused canvas texture, one decode at a time.** Each JPEG is decoded with `createImageBitmap`, painted onto the same Phaser canvas texture and the bitmap is closed. If pictures arrive faster than they decode, the ones in between are skipped. Memory stays flat however long the view is on.

**The picture is forgotten when the view is switched off, and on.** Turning it off drops the latest picture and wipes the texture, so it's gone rather than hidden. Turning it on waits for a new picture, so a picture from last time never reappears. The game never stores, logs or sends pictures.

**Captions are keyed by detector name in `game/src/explainCaptions.ts`, with a fallback.** All how-it-works wording is in that one file so it's easy to change after BLSC feedback.

**The view's state isn't remembered across a game page reload.** The server doesn't store it, so a reloaded game starts with the view off and reports `explain_view: false`. The panel shows the game's real state, so staff can switch it on again.

## 2026-12-10: Camera and corners (#11)

**The camera is read on a background thread that keeps only the latest picture.** `capture.read()` blocks until the camera's next picture, which would hold up the asyncio loop (sending, receiving, status). The thread hands pictures over through one shared slot, and `read()` returns each picture once and never waits: None means no new picture yet. So detections go out at the camera's own rate (C-5), and a slow camera slows only itself. Everything else about the camera (opening, retrying, locking) happens on that thread too, so only one thread ever touches the capture object. The exception is the very first open, done on the main thread before the thread starts, because macOS only shows its camera permission prompt for the main thread.

**DirectShow on Windows, AVFoundation on macOS, V4L2 on Linux.** On the test laptop, DirectShow opened the webcam in about a second and gave 1280 × 720 at 30 fps. Media Foundation (OpenCV's default on Windows) didn't open it at all, and is known to take many seconds with some webcams. One backend per system, no fallback: a fallback doubles the time each retry takes when no camera is plugged in.

**Warm-up: the camera source throws pictures away for 2 seconds after opening.** Cameras adjust exposure and colour for the first second or two. Holding pictures back in the source, rather than telling the background detector to wait, keeps every detector and corner finding away from half-adjusted pictures with no detector changes. The background detector then learns from its first 30 settled frames as before. Status says "warming up" meanwhile, with `ok: true`.

**Unplugged means 10 failed reads in a row; retry every 3 seconds.** One failed read can be a hiccup, so it takes about half a second of failures. Then the camera is closed, the latest picture is dropped, status says `camera_connected: false` with the reason, and the thread tries to open it every 3 seconds, waiting on an event in between so it never spins the CPU and stops promptly. A camera that is open but sends nothing for 5 seconds is also reported. If the driver hangs inside `read()` forever, the thread can't be rescued (Python can't stop a thread), so vision reports the stall and someone has to restart it.

**After a reconnect, every detector re-learns.** Sources have a `session` number that goes up each time they start afresh. The camera might have been knocked, or the room changed, while it was unplugged, so the learned floor can't be trusted. A video file looping back to the start is not a fresh start.

**The controls lock checks the picture and undoes any control that changes it.** V-2 wants exposure, white balance and focus locked at their settled values. On the test laptop's webcam (DirectShow), switching auto exposure off made the picture four times darker, and switching auto white balance off turned it blue: the camera jumps to a stored manual value rather than keeping what it settled on, and reading the current value back returns the stored one too, so we can't copy it across. So for each control vision switches it to manual, waits half a second, and compares the average colour; if any channel moved more than 12 levels, it switches back to automatic. Focus can't be checked this way and is kept if the camera accepts it. `camera_controls_locked` is true only if all three ended up locked; otherwise the status message says which were left on automatic, with `ok` still true, since the background detector copes with brightness changes. Auto exposure takes different values per backend (DirectShow 0/1, V4L2 1/3, others 0.25/0.75). Locked controls are switched back to automatic when vision stops, so a laptop webcam isn't left locked for the next app.

**Corners are found from the convex hull of all the tape, simplified to four points.** The spec says the tape marks corners and edges, but not how. The hull of all tape pixels has the play area's corners as its main points either way, whether there are only L-shaped corner marks or full edges, and it ignores people standing inside the area. Simplifying it is one OpenCV call (`approxPolyDP`) with a growing tolerance. Then each corner must have tape running from it along both edges: a hidden corner makes the hull's fourth point land on an arm end or a cut-off edge, which this check catches, giving null and "Found tape in only 3 corners". We chose this over "largest tape quadrilateral outline" (needs full edges taped and unbroken) and "four outermost blobs" (breaks with taped edges, which make one blob).

**Tape is matched in HSV: hue within 30 degrees, saturation at least 90, value at least 60.** Hue tells the tape from a light grey floor whatever the lighting. The saturation and value limits keep out the floor and dark clothes, which can have a bluish hue. A grey, black or white `tape_color` (saturation under 60) has no hue, so those are matched by brightness instead. Anything else of the tape's colour in view can spoil the hull, so the docs say to keep the area clear.

**Corners are reported at the tape's outer edge,** where the hull touches it. That's the outer boundary of the play area. The difference from the tape's centre line is half the tape's width.

**Corners are found in the next frame, not a kept one.** The app keeps no frame except while the how-it-works view is on (#10), so on `request_corners` it notes the request, keeps the next frame only until it's searched, and sends `corners_result` from the detection loop. If the source has a problem it answers at once with the reason; if no frame arrives within 3 seconds it answers null.

**Camera size and status text use "x", not "×".** Windows consoles print "×" as junk when vision runs under `concurrently`.

**`pnpm vision --flag`, not `pnpm vision -- --flag`.** pnpm 10 passes the `--` through to vision, which rejects it. AGENTS.md is updated to match.

## 2026-12-10: Operator panel (#15)

**The password is kept in memory only, never in `localStorage` or `sessionStorage`.** The server forgets a login when the connection drops, so the panel sends the password again after every reconnect. Reloading or closing the page logs out. On a shared staff phone that's safer than a stored password, and typing it again after a reload is a small cost.

**Logging out reconnects.** The contract has no logout message, and the server forgets a login when the connection closes. So "Log out" closes the connection and opens a new one, which also stops camera images arriving.

**While reconnecting, the panel acts as logged out.** Camera images and the settings form are hidden from the moment the connection drops until the server accepts the password again, so the page never shows something the server hasn't allowed.

**The corner preview uses the latest how-it-works picture only when logged in.** Otherwise the corners are drawn on a plain grey box the shape of the camera frame. The panel never asks for camera images: vision only sends explain frames while the how-it-works view is on, so with it off a logged-in panel also sees the plain box.

**Restart mode and re-learn background ask "are you sure?" with the browser's own confirm box.** It's the lightest guard against a mis-tap on a phone. Switching mode doesn't ask: the game ignores `set_mode` for the mode already running, and choosing the wrong mode is easy to undo.

**Mode and detector buttons are only rebuilt when the list changes.** Status arrives every second or two; rebuilding each time could move a button out from under a finger.

**The settings form doesn't refill while staff are editing it.** When new settings arrive from the server, the form is refilled only if nobody has typed in it since the last save. Saving sends only the settings that differ from the server's current ones, each top-level setting whole.

**Accepting corners only needs the server, not the game.** The server stores the calibration and sends it to the game when the game connects, so accepting works even while the game page is closed.

## 2026-12-10: States of matter mode (#13)

**How close the group is = the median distance from each person to their nearest neighbour, in metres.** It works for any number of people, and the median ignores one person standing off on their own. It's eased with a 0.3 s time constant so detection jitter doesn't show.

**Solid below 0.6 m, gas above 1.5 m, liquid in between, with 5 cm of hysteresis either side.** 0.6 m is about arm's length, so a huddle is a solid. To change state, the gap has to go 5 cm past a line, so a group standing right on a line doesn't flicker.

**On a crowded floor the gas line comes closer.** Ten people can't stand 1.5 m apart on a 4 × 3 m floor. So the gas line is at most 0.8 of the gap people would have if they spread evenly over the floor (the square root of the floor area per person). It never comes closer than 0.3 m above the solid line, so there's always room to be a liquid. The solid line stays fixed because huddling doesn't need room. As a result, 50 people packed onto a 4 × 3 m floor are a solid, whatever they do.

**0 people: a calm, dim gas drifting slowly, with "Step onto the floor to begin". 1 person: a gas, with "Bring a friend!".** One particle on its own has nothing to be near, so it can only be a gas, and that's also a nudge to play together. A change between nobody, one person and a group only counts once it has lasted 0.5 s. While a group briefly drops below two people (a detection blink), the last measured gap and group size are kept, so the state doesn't jump.

**Players are the heat and the attractors.** Gas particles speed up near players. In a liquid, each particle flows in a swirling pool around its nearest player. In a solid, the particles lock into one honeycomb lattice around the middle of the group and vibrate there. When the group freezes, each lattice place goes to the nearest free particle so they don't criss-cross the floor.

**300 particles, all physics in `mode.ts`.** The particle simulation is cheap (no particle-to-particle forces) and takes an injectable random source, so tests are repeatable. The scene only draws circles with Phaser Graphics and two text objects.

## 2026-12-10: Constellation mode (#12)

**A star is covered when anyone is within 0.4 m of its centre, and stars are at least 1 m apart.** Spacing more than twice the capture radius means one person can never cover two stars, so a constellation of N stars needs N people (or more) standing in the right places. Star centres stay 0.4 m from the tape so nobody has to stand on the edge.

**Every star must be covered at the same moment for 0.8 s, and anyone stepping off restarts the hold from zero.** Someone walking across a star at normal speed is on it for about 0.6 s, so passing through doesn't complete it. We didn't add a grace period for detector blinks: the floor's smoothing already keeps a marker for 0.3 s through a missed detection.

**The number of stars is the number of people (1 to 8), counted when a constellation is made.** The count is the most people seen in the last 1.5 s, because two people standing close can merge into one blob for a moment. On a floor too small for that many stars at 1 m spacing, it places as many as fit.

**Mid-round changes only apply at the next constellation, with one exception.** People joining don't change the stars: they just help. But if there have been too few people to cover every star for 4 s, the round can't be won, so the stars are swapped for a smaller constellation (not counted as completed). An empty floor therefore ends up with a single star, ready for the next visitor. If staff change the floor size, a fresh constellation is placed straight away, because the old stars could be off the floor.

**Stars are placed by throwing random darts and keeping those far enough from the others,** trying several times and keeping the best attempt. It is simple to explain and fast enough for 8 stars. The random source can be passed in, so tests get the same stars every run. Stars are then put in nearest-neighbour order so the lines between lit stars make a tidy shape.

**The completed count is kept in the mode's logic,** so it lasts until the mode is reset or switched (a "session"). It isn't stored anywhere.

## 2026-12-10: Background subtraction (#10)

**The background is the average of the first 30 frames (one second at 30 fps).** Until then the detector reports nobody, and vision's status says "learning the empty floor (n of 30 frames)" with `ok: true`. An average needs one running sum in memory. A median of the first N frames would ignore someone walking through, but means keeping N full frames, too much memory on modest hardware. Staff re-learn with the floor empty, so a person in view while learning is an operator mistake that "re-learn background" fixes.

**The background adapts slowly, but never where something is detected.** Where nothing is found (and a margin around it), the background moves 0.1% of the way towards each new frame, so it follows gradual changes such as daylight with a time constant of about half a minute at 30 fps. Detected pixels are not updated at all, so a person standing still is never absorbed. The cost is that an object left on the floor stays a "person" until staff re-learn (V-5), which we prefer over people fading away.

**Whole-room lighting changes are cancelled by scaling the background to the frame's median colour.** The median of each colour channel is the floor's colour as long as people cover less than half the image. This handles flicker and the room getting brighter or darker in one line, without re-learning.

**Pixels are compared in colour, using whichever channel changed most,** so a red shirt on a grey floor is found even if its brightness matches. The mask is tidied with a small opening (removes specks) and closing (fills holes). The brush is only 3 pixels across at working size, because a bigger one joins people standing side by side.

**The detector works on a copy shrunk to 320 pixels wide.** It's about 5 ms per frame on a laptop, whatever the camera resolution, and positions are fractions of the image, so they don't change. A frame whose working size changes (a different aspect ratio) restarts learning, with a log line. Grey and four-channel frames are converted to BGR rather than rejected.

**`background` is the default detector for frame sources.** `dark_blobs` stays selectable for the lesson.

**Detectors' `explain()` returns a mask, and vision draws the picture.** The image is composed in `vision/explain.py` from three parts: the camera picture (only under `raw` or `blurred`), the detector's mask, and a ring on each detection. Only one function reads the camera frame, and it returns nothing unless the setting is `raw` or `blurred` (an unrecognised value counts as no picture). The mask is reduced to yes/no pixels before use, so even a detector that returned the camera frame from `explain()` could only produce a flat silhouette under `mask`. Tests check that no pixel of a distinctive checked shirt survives under `mask` or `hidden`, including with such a leaky detector.

**`hidden` shows the detection rings on black, with no mask.** "Not shown" means no image of people at all, and a mask is a silhouette. The rings still show that the computer found people, so the how-it-works view isn't blank.

**`blurred` shrinks the picture to 20 pixels wide and stretches it back.** Only patches of colour about 1/16 of the image across survive, so faces and logos can't be made out at any camera resolution. This is stronger and more predictable than a Gaussian blur of a fixed size.

**Explain images are 320 pixels wide, keep the camera's shape, and are JPEG quality 70.** A mask or hidden image is 3 to 5 KB of base64; a detailed camera picture under `raw` will be larger, an estimated 10 to 25 KB. At the default 5 per second that's negligible on the local network.

**Explain frames are produced in the detection loop, at most `explain_rate` per second, from the latest frame.** Vision keeps a reference to the latest frame only while the view is on, and drops it when the view is turned off. Building one never stops detection: an error is logged once and that explain frame is skipped.

**The simulated source sends explain frames too: the rings on black,** as if `hidden`, at 320 × 180. That gives the game's how-it-works view (#14) something to show under `pnpm dev`, at no privacy cost since there's no camera.

## 2026-12-10: Mouse and touch stand-in input (#9)

**It runs with `pnpm dev:mouse`, not alongside vision.** Two sources sending `detections` at once would interleave, and the game would see people flicker between the two lists. So `pnpm dev:mouse` starts the server, game and panel with the mouse page instead of vision.

**It sends 30 times a second, even when nobody is placed.** Real vision sends a message for every frame, including empty ones, and the game treats silence as a lost camera. Sending only on changes would look like a broken camera.

**Right-click removes a person, and Ctrl-click counts as a right-click.** Right-click is the most familiar "remove". Ctrl-click is how a Mac with a one-button trackpad right-clicks. Double-click was ruled out because its first click would already place or pick up a person.

**Fingers are people only while they touch; the mouse places people who stay.** Each finger on a touchscreen is a person that follows the finger and leaves when it lifts, so several people can play at once on a tablet. A finger can still drag a person placed with the mouse, and that person stays.

**Hit testing is in frame pixels.** Normalized x and y stretch differently on a 16:9 image, so distances are measured in 1280×720 pixels to make the clickable area round.

**No floor area is drawn.** Where the floor sits in the camera image is calibration, which the game owns. The page only shows the plain camera image, like vision would see it.

## 2026-12-10: Vision foundations (#7)

**The `dark_blobs` reference detector stays selectable, not test-only.** It marks pixels darker than a fixed level and reports blob centres. It's too easily fooled for real use (shadows, dark floors, dark tape), but it's a useful contrast to background subtraction in the how-it-works lesson, and it lets vision run on a clip before #10 lands. It's the default detector for frame sources until background subtraction (#10) replaces it. Its threshold and minimum blob size are constants in its file, not exhibit settings, because staff shouldn't need to tune it.

**The simulated source is not a frame source.** It makes up detections directly (no frames, no detector), exactly as before, so `pnpm dev` shows dots without a camera or clip. Vision handles it as a separate branch in `VisionApp`. Its status keeps reporting `detector: "simulated"`, and `set_detector` is ignored (logged) while it runs. Rendering simulated people into frames and running a real detector on them would be neater in theory, but would change what `pnpm dev` shows and couple it to detector quality.

**Vision keeps one instance of every registered detector.** Switching back to a detector finds it as it was, so a background detector won't lose what it learned. Detectors receive exhibit settings in their constructor and through `apply_settings` whenever the server sends new ones, and read them from `self.settings`.

**Registering a detector is an import and a list entry in `vision/detectors/__init__.py`.** We chose an explicit list over automatic discovery (scanning the folder or a decorator) because students can see every detector in one place.

**A source that can't deliver frames is reported, not raised.** `read()` returns None and `problem` holds a plain-words reason, which status sends with `ok: false`. The reason is logged once, not on every frame. A detector that throws is handled the same way.

**Video file sources loop by reopening the file** rather than seeking to frame 0, because seeking isn't reliable for every codec. Playback speed follows vision's `--rate`, not the clip's own frame rate.

**Frames are read on the asyncio event loop.** File reads are quick enough at 30 frames per second. A real camera (#11) blocks while waiting for the next frame, so it may need to run in a thread.

**Tests write synthetic clips to pytest's temporary folder** to exercise the video file source. They are drawings made in code, not camera footage, and pytest deletes them. Vision itself never writes frames (PR-2).

## 2026-12-10: Game foundations (#8)

**Floor positions are in metres, origin at the top left tape corner, x right, y down.** Modes work in metres, so a mode's sizes and distances mean the same thing whatever the floor size or projector resolution. Without calibration, the whole camera image maps to the floor, so development with simulated people, the mouse or a webcam works with no setup.

**Calibration uses Heckbert's closed-form square-to-quad transform, inverted and scaled to the floor size,** rather than a general 8 × 8 linear solve. It is short, exact for four points, and easy to explain. Corners that can't make a floor (repeated, three in a line, crossed over, or covering under 0.1% of the image) are refused with a reason, and the game keeps its previous calibration. The game's status then shows `ok: false` with that reason, so staff see it on the panel.

**People up to 0.3 m outside the tape still count, moved onto the nearest edge; anyone further out is dropped.** A person standing on the tape has their middle slightly outside it, and calibration is never perfect. Modes can rely on every position being on the floor.

**Smoothing is exponential easing towards the latest detection (time constant 0.08 s), with nearest-neighbour pairing between messages.** Each detection is paired with the closest marker from the previous message if within 1 m, closest pairs first. This only decides which dot glides where. It is not player identity (G-3): markers can swap when people cross, and modes never see marker ids. Markers that miss one message are kept for 0.3 s so a detector blink doesn't flicker the dot. We chose easing over interpolating between the last two messages because it needs no delay buffer and copes with gaps and rate changes (C-5) without special cases. The cost is a slight lag, about a tenth of a second.

**A mode is a folder with `mode.ts` (info and Phaser-free logic) and `scene.ts` (the Phaser scene),** found with Vite's `import.meta.glob`. Splitting the two keeps mode rules testable in Node without loading Phaser, which needs a browser. A mode whose `info` is incomplete or whose id doesn't match its folder is skipped with a warning rather than stopping the game.

**The floor is drawn as large as fits on the screen, centred, without stretching.** One metre is the same number of pixels across and down. Lining the projection up with the tape is left to the projector's zoom and keystone controls.

**`set_mode` for the mode already running does nothing; `reset_mode` restarts it.** That way an accidental double tap on the panel doesn't wipe a game in progress.

**The game connects to the server only after Phaser has started,** so `set_mode` and `set_calibration` (which the server sends on connect) never arrive before the mode scenes exist.

## 2026-12-10: Contract gaps for the MVP (#6)

**Settings are one set of values, with defaults in `contract/`.** Staff-changeable settings (live image, attract timeout, floor size, tape colour, explain rate, background thresholds) are defined once in `contract/schemas/common.schema.json`. Defaults live in `contract/defaults/settings.json`, where both the Python and TypeScript sides read them and test that they are valid. The server stores only what staff have changed. Any stored setting that stops being valid falls back to its default instead of stopping the exhibit.

**`update_settings` replaces whole top-level settings.** Sending `floor` replaces both width and height. This keeps the merge rule trivial and every stored value complete.

**Changing settings requires the panel password, not just viewing camera images.** SPEC.md P-6 only requires a password for screens showing the camera image. But the live image setting controls whether a raw camera image can be projected on the wall, so letting anyone on the staff network change it would undo the protection. For simplicity, all settings are behind the password.

**Default live image setting is `mask`.** This is the most privacy-protective option that still shows something on the how-it-works view: the detector's mask, with no picture of people. It's a placeholder until BLSC decides (PR-4, #21).

**Default tape colour `#0050ff` (blue) and floor size 4 × 3 m are placeholders** until the site is measured and the tape bought (#19).

**No password configured means nobody can log in.** A missing `PANEL_PASSWORD` fails closed: the panel works, but camera images and settings stay locked. The server says so at startup.

**The password travels as plain text over the WebSocket.** The server only listens on the staff network (S-5) and the panel has no other secrets, so TLS isn't worth the setup cost for the MVP. Revisit if the exhibit ever runs on a shared network.

**The server replies with `error` when it rejects a message.** Previously, invalid messages were only logged on the server. Now the sender is told why, so problems show up in the browser console and the vision logs while developing.

**The error message schema is titled `error_message`,** so the generated TypeScript type is `ErrorMessage` and doesn't shadow JavaScript's built-in `Error`.

## 2026-12-28: Sound drafts (#61)

**Two versions of every sound, in two families: wood (mallets) and glass (bells and pads).** Comparing whole families tells us more about the style we want than comparing unrelated ideas. All the notes come from one five-note scale (D major pentatonic), which has no clashing pairs, so sounds that overlap still fit and the two families can be mixed.

**The drafts live in `game/sounds/`, not in the game's assets.** The game doesn't load them, so the ones nobody picks can be deleted without touching it. (Since changed: the game loads the picked ones from there. See the next entry.)

**The script that makes the MP3s has its own `package.json`, outside the pnpm workspace.** It needs Strudel, which is AGPL, and a browser. Keeping it apart means neither becomes a dependency of the game, and `pnpm install` and CI don't fetch them. The MP3s are committed, so only someone changing a sound needs the script.

## 2026-12-28: Sounds in the game (#61)

**Reed picked 22 of the 25 sounds, mixing wood and glass. The other three moments are silent on purpose:** the red ring going back to its spot, standing on a game that needs more people, and waiting for a friend. The picks are in `game/src/sounds/picks.ts`.

**The game loads the picked sounds straight from `game/sounds/`.** Each stays beside the pattern that made it, and swapping wood for glass is one word. Only the picked files end up in the built game.

**Sounds use the browser's Web Audio directly, not Phaser's sound manager.** Phaser waits for a click or a key press before it believes sound is allowed, and nobody clicks on the exhibit.

**Some sounds follow what's on the wall.** The circle filling, the holds and the timer's last seconds can stop halfway, so their sounds stop too, and carry on from the same place.

**Each star has its own bell.** "Star lit" was drafted as five bells in one recording. The game uses the same bells recorded apart (`glass-notes`), one per star, so a full constellation builds a chord.

**Star hop sounds like Constellation**, through the scene they share. The one it leaves out is the swell for "every star covered, hold it", because nobody has to hold anything there.

**Mute and volume are two settings, on the panel's Today view.** Unmuting goes back to the volume it was. Like every setting they need the staff password, even though the rest of Today mostly doesn't. The volume is a share of the computer's own, so set that first.
