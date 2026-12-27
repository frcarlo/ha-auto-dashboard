<img src="https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/icon.png" width="96" height="96" alt="">

# HArmony Strategy

A Lovelace dashboard strategy that builds the whole dashboard from your areas, floors, devices and entities. The idea is the same as Dwains Dashboard, without blueprints and add-on cards. The look comes from HArmony: a slate palette, an indigo accent, an amber glow for lights and round status buttons. Paper (graphite and one orange, flat) and Noir (near black with a warm glow, see below) are the other two.

One ES module (about 2.5 MB, 1.4 MB gzipped, most of it the bundled room and page pictures); its only dependency is Lit. No other custom cards are needed.

The dashboard speaks German and English and follows the language set in Home Assistant.

![Home: greeting, status chips, weather, indoor climate and power, music, scenes and appliances at work](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/home.png)

![Room cards on Home, grouped by floor: lights, heating, windows and media at a glance](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/rooms.png)

![A room page: climate, quick tiles for lights, sockets and covers, then the room's groups](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/room.png)

![The Climate page with Versatile Thermostat presets, window and regulation](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/climate.png)

<p>
  <img src="https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/face.png" width="76%" alt="The clock face for wall tablets, with weather, the next event and appliances at work">
  <img src="https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/phone.png" width="21.9%" alt="Home on a phone">
</p>

### The Noir look

Near black with a warm lamp glow, mint for whatever is switched, and the Outfit typeface (Style → Noir).

![Noir: Home with weather, climate, energy, music, scenes and appliances](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/noir-home.jpg)

![Noir room cards: each room's picture beneath its head, the climate as glass on it, lights, heating and windows along its bottom](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/noir-rooms.jpg)

![Windows of their own: a light's dial, a thermostat's arc from cold to warm, a lock's disc](https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/noir-windows.jpg)

<p>
  <img src="https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/noir-room.jpg" width="76%" alt="A room page with its card's picture behind it">
  <img src="https://raw.githubusercontent.com/frcarlo/ha-auto-dashboard/main/assets/screenshots/noir-phone.jpg" width="21.9%" alt="Noir on a phone">
</p>

*Screenshots from the development harness with sample data. The room pictures in the Noir shots are the bundled AI-generated ones.*

## What it builds

- **Home**: greeting, clock, weather, people (home or away) and the alarm panel, status chips (running timers, lights on, open, unlocked, heating, playing, battery below 20 %, unavailable; a tap opens the list), indoor and outdoor climate and current power use, "Now playing", a row of scenes and scripts, favorites, and below them one room card per area, grouped by floor. With `floor_tabs: true` the floors become tabs above the rooms and Home shows one floor at a time; a light dot on a tab means lights are on there, and Home opens on a set start floor (`floor_start`, or per user in the settings) or else on the floor picked last on that device. From about 720 px wide (tablet, desktop) the weather sits next to indoor climate and power, and "Now playing" next to the scenes; the people sit at the front of the status chips. A tap on a person whose trackers come from the Companion app shows their phones, tablets and watches beneath: battery, charging and where each one is; a tap on a device shows everything it reports (address, next alarm, steps today, Wi-Fi, connection, battery health, app version), each row opening HA's dialog. People without a Companion app device open HA's dialog as before. That way the rooms start on the first screen. On a phone everything is stacked. The cog next to the clock opens the user's own settings.
- **Room pages** (`area-<area_id>`, subview; admins open the room's settings in HA with the cog in its header): at the top the temperature, humidity and, if the room has exactly one thermostat, current and target temperature with −/+. Next to it quick tiles like "Lights 2 of 5 on", "Sockets" and one per kind of cover, each switching everything in the room at once. Below them the same status chips as on Home, counted for this room only, plus "Motion detected" while a motion or presence sensor in the room is on. Then the room's favorites and the groups Lights, Climate, Shading, Awnings, Windows & doors, Gates, Locks, Media, Sockets, Switches, Selectors, Motion & presence, Safety & alarms, Sensors, Scenes. Groups with several lights, sockets, covers or locks get a group switch in their heading. Sensor tiles of measurements (state class `measurement`: temperature, humidity, CO₂, power and the like) show the last 24 hours as a thin line between the name and the value, drawn from HA's hourly statistics; all tiles on a page fetch them in one call, again after ten minutes. Counters, text and sensors without statistics stay as they are. Only lights, fans and switches with device class `outlet` are switched together; other switches are often device settings (child lock, eco mode) and stay out of it. A tablet's or display's brightness that comes in as a light (a light with "Screen", "Bildschirm", "Display" or "Backlight" in its id or name, e.g. from ESPHome or Fully Kiosk) is a device setting too: it's left out of the lights, their counts and "All off". Picked as a favorite it still shows.
- **Domain pages**: Lights (with "All off"), Climate, Covers (with "Close all", shading and awnings; a room with both gets a heading per kind with up/down or extend/retract), Security (windows, doors, gates, locks, motion, smoke and water sensors; above them who was where over the last 12 hours: a line per room with motion, occupancy or presence sensors, the stretches someone was there on one time axis, the rooms busy now first with "busy for 24 min", the others with "last 2 h ago", a tap opens the room. A camera's animals, cars and parcels don't count. `occupancy: false` leaves it off, `occupancy_hours` sets the hours). Grouped by floor and room (`page_floors: false`, or per user in the settings: by room only), and only built when there are matching entities. Each room heading leads to the room page and has a switch showing "2/5", up/down for covers, lock/unlock for locks. Unlocking always asks first. Lights, Covers and Security list their rooms beside an index: the floors and their rooms on the left, staying in view while the page scrolls, with what is on or open in each ("2 on" lights, "1 open" blinds; on Security in amber for open windows, doors, gates and unlocked locks); a tap jumps to the room. On a phone the index is a row of chips above the rooms. Lights, Covers and Security also list everything that happened today next to the tiles (see "Today" below).
- **Climate page**: one compact card per room, by floor, all as high as the tallest in their row. The head names the room (a tap opens it) and what the thermostat does ("Heating"), or "Window open" with a window icon while a window contact in the room is open. Beneath: the measured temperature large with the room's humidity under it, the target with −/+ beside them, the cold-to-warm scale and, with Versatile Thermostat, its presets. The room's temperature and humidity are the sensors picked for the area in HA, else what the thermostat measures, else the first sensor that works, but never one named like a fridge, freezer or outdoors. Everything else folds away under the arrow in the head ("Details"): the window state, the regulation, the trend, the follow switch and every other reading of the room; each device remembers which rooms it keeps open. Heating plans of a room stay visible. A switch at the top turns the page into a list, one line per room: name, what it does, temperature, humidity, target with −/+ and the preset to pick; on a phone name, temperature and target, the name in amber while a window is open. Each device remembers tiles or list. Above the rooms, the house at a glance: the average temperature and humidity indoors, every room as a dot on one scale from cold to warm with the comfortable band (20–23 °C) in the middle, the coldest and the warmest room, and the rooms more than half a degree below what their heating thermostat is set to (or "All on target"). A tap on a dot or a room opens it. Gardens and terraces stay out; `climate_overview: false` leaves the overview off. Beneath it the last 24 hours of every room on one chart, from HA's five-minute statistics of each room's temperature sensor (the one the room shows, else the one reading closest to it; a device's own chip temperature or what a thermostat regulates to don't count): the room in focus drawn strong, the coldest at first, the others thin behind, the comfortable band behind them all. The rooms beneath are the legend with what each measures now; a tap brings one to the front, and a finger or the mouse on the chart reads every room at that moment (`climate_trend: false` leaves it off).
- **Versatile Thermostat** (HACS integration `versatile_thermostat`): on the Climate page its room card gets the presets beneath the scale (Frost, Eco, Comfort, Boost with their temperatures; a tap switches, a target set by hand leaves the preset), and under "Details" the window (with a window sensor or automatic detection set up), the regulated target it sends to the thermostat beneath it, or how far it opens the valve when it drives the valve itself ("Valve 83 %", with direct valve control or over a valve), the trend in °/h and the switch "Follow the valve" (`follow_underlying_temp_change`; since Versatile Thermostat 12 from the plugin `vtherm_follow_device_changes`). The head says "Window open" or "Safety mode" when it stopped for that. "Requested" means it asks for heat while the thermostats beneath it report that they are not heating; one that reports nothing about itself cannot contradict. Switched off it says "Off", with the target reached "Idle". Its own sensors (EMA, regulated temperature) no longer show as extra readings. It is recognized by its integration, so the thermostats beneath it (the valves) can stay hidden.
- **Heating plans** (on the Climate page, beneath the rooms): every schedule helper of HA (Settings › Devices & services › Helpers › Schedule), each as a week of seven bars with the times it is on, a line for now and whether it is on until when. Admins tap a day to change it: its times (start and end, add or remove one), and the days they should apply to, with shortcuts for weekdays, weekend and every day. While a day is open, the bars show the changes striped; "Save" writes the helper back to HA, and whatever runs on it, for example an automation switching the thermostats, follows by itself. Times that end before they start or overlap are refused before saving. Other users and schedules from YAML are read only. A plan assigned to a room also shows on that room's card on the Climate page ("On until 22:30"). `ad_hide` or `hide_labels` hide a single plan, `hide_domains: [schedule]` all of them.

  With [Preset Heating Schedule](https://github.com/frcarlo/ha-preset-schedule) installed, its plans take the place of the schedule helpers (which no longer switch anything once they are imported): above, its switches (control the thermostats or only show what would be set, the boost window, presence automatic, home or away); beneath, every zone's week in the colours of its presets with the boost window striped over eco and comfort, and thermostats turned by hand or kept on frost or boost, each with "Back to schedule". The room cards say what the room's zone does ("Eco until 19:00, then Comfort") or that its thermostat was turned by hand. Plans are changed in the integration's own panel ("Edit", for admins). `hide_domains: [schedule]` hides this too.
- **Cameras** (`cameras`, with an entry in the nav bar): a still of every camera, refreshed every ten seconds, with its name and last detection below ("10:03 · Package", otherwise "Quiet"). To the right (below on narrow screens) is "Detected today": what the cameras noticed since midnight, the newest one large. Detections come from the camera's own sensors (person, vehicle, animal, package, visitor/doorbell, motion, e.g. from Reolink). A face recognition can add who it was: a text helper or sensor named "Gesicht …" or "Face …" in the camera's room (named after the camera when the room has several), filled with a name by an automation, e.g. from Double Take. Each name written to it counts as "Francesco recognized" and takes the place of the person detection beside it; empty the helper before each recognition so the same person twice counts twice. The device name is ignored when reading what a sensor detects, so the motion sensor of a doorbell named "Doorbell" is not a ring. Motion right next to a more precise detection doesn't count twice, and someone standing at the door for a while counts once. The list is at most one screen high and scrolls on its own. A tap on a camera or a detection opens the camera large and live, with its latest detections, the lights on the device and in the same room to switch, and "Open camera" for HA's own dialog. Tabs at the bottom switch to the other cameras. A camera with several streams (standard, high resolution, snapshots) appears once, with the standard stream. A room's cameras also appear at the top of its room page.
- **Music** (`music`, with an entry in the nav bar, only with Music Assistant): laid out like the music page in HArmony. On the left Home, Search, Radio, Queue and Speakers, with the library's playlists below; on a phone these become tabs. "Home" shows recently played playlists as quick picks, then recently played albums and playlists, favorite artists, favorite tracks and stations. A tap on a playlist, album or artist opens its tracks; a tap on a track plays the playlist from there, and the menu next to it plays next, adds to the queue or starts a radio from it. "Queue" shows what plays, what comes next and, folded, what played before; a tap on a track jumps there, its menu moves it up to play next, starts a radio from it or takes it out, and "Clear" empties the queue after a second tap. "Song radio", at the top of the queue and in the large player, starts a radio from the song that plays now, like Spotify's: the song, then music like it. HA's integration only tells the current and the next track, so the whole list comes straight from the Music Assistant add-on, through HA's Ingress like the add-on's own sidebar panel: no address or login of Music Assistant is needed, but the user must be allowed to open the add-on's panel. With a Music Assistant server outside HA the queue shows the current and the next track and how many follow. "Search" finds tracks, artists, albums, playlists and stations across all Music Assistant providers. "Speakers" shows every player with what it plays and its volume; a tap selects it, "Join" and "Leave" group it with the selected one. The bar at the bottom has the cover, shuffle, previous, play/pause, next, repeat, a progress bar to seek, the queue, "Play elsewhere", "Group speakers" and the volume. "Group speakers" lists the other speakers to tick for playing in sync with the selected one, each grouped speaker with its own volume, and "Ungroup all". Speakers that can't play in sync with it, like a Cast speaker next to a Sonos, show greyed out, as Music Assistant tells through the add-on; without the add-on every speaker is offered and HA has the last word. Each device remembers the selected speaker; without a choice it's the one currently playing. A tap on the cover in the bar (or the microphone next to it) opens the large player: the cover, title, artist and album, and next to them the lyrics, running along with the music. The line being sung sits bright in the middle, a tap on a line jumps there; scrolling yourself gives you a few seconds of peace. As in HArmony, lyrics come from LRCLIB (lrclib.net), straight from the browser. Title, artist, album and duration are sent there, but only while the large player is open. Another tap on the cover goes back. Music Assistant also creates a dashboard entity for Cast displays and TVs that can't play anything; it shows neither under Speakers nor as a TV. At the top of "Home" you pick the Spotify account, as in HArmony; each device remembers the choice. Its playlists then appear in the quick picks and in the library on the left, above them "Recently played", artists, albums, liked songs and top artists, and below them what comes from Music Assistant. Browsing goes through a Sonos or Cast speaker, because HA's own Spotify players only show their library while something plays on them; without such a speaker there is no account choice. Playback runs on the selected speaker through Music Assistant, Spotify playlists track by track (up to 100), so private playlists of the other accounts and lists like "Liked songs" play too. The Spotify accounts themselves appear under Speakers and can be controlled there. Everything runs through Music Assistant's services in HA, without a server of its own; editing the queue and playlists as in HArmony is therefore not available. `hide_pages: [music]` hides the page, for everyone or for single users under `users`; `hide_domains: [media_player]` removes the page and all media players from the rooms.
- **Calendar** (`calendar`, with an entry in the nav bar): all calendars as month, week or day, switchable at the top, with previous, today and next. The month shows each day's first events, a tap on a day opens it. Week and day show the hours like a planner, with a line for now. Month and hours fit the screen height so everything is visible without scrolling; the hours run from 7 to 21 or as far as the events need. On a phone the week becomes a list and the month shows dots. Each calendar has a color; each device remembers the chosen view. A tap on an event shows time, calendar, location and description. Where the calendar allows it, events can be created (the "+" at the top, or a tap on a free hour or the all-day row), edited and deleted; for recurring events the card asks whether you mean only this one or all following ones. From HA 2026.5 the card subscribes to its calendars, so an event added or changed on a phone shows within moments of HA seeing it; older versions load again every ten minutes. The integration decides what is allowed: the local calendar can do everything, Google can create and delete but not edit, holiday or waste calendars from the web nothing. `calendar_edit: false` turns editing off, e.g. for a wall tablet. **People** shows one day with a column per person: their picture, first name and where they are (home or away) on top, their events below, so it shows at a glance who is where and when. A calendar with the person's first name in its name is theirs ("Anna", "Ben work"), a school timetable (WebUntis or a calendar named for it) belongs to its pupil and shows the school day as one block from the first to the last lesson held, the lessons in its details. Events of the other calendars that name exactly one person ("Dentist Anna") go into that person's column; the rest stays shared: all-day events (holidays, bins, birthdays) run across all columns, timed ones get a "Shared" column. A tap on a free hour in a person's column creates the event in one of their calendars. Calendars without a first name in their name (an e-mail address) are assigned in the editor under Pages › "Calendar" › "Whose calendars" (`calendar_people`). Above the columns the day check notes what needs a thought: someone with two events at the same time (the same event kept in two calendars doesn't count), a pupil done with school or another event while every adult has an event ("Who picks up?"), and when everyone is out at once for 15 minutes or more; a tap on a note opens its event, and what is over drops out. The view only appears when at least one person has a calendar; on a phone the columns scroll sideways. Which calendars appear is set by `calendars` only (in the editor under Pages › "Calendar"), otherwise all; `hide_domains: [calendar]` hides the page.
- **Lists** (`lists`, with an entry in the nav bar): the to-do lists, e.g. the shopping list, with HA's own card; items can be checked off, added and renamed. Several lists sit side by side on tablet and desktop. A tap on the name folds a list, leaving only how many items are open; each device remembers that. Admins create a list with "New list" (through HA's "Local to-do" integration) and delete such lists with the bin, after a confirmation. The shopping list of the "Shopping list" integration can't be deleted on its own. Lists belong to the whole household, so they also appear on dashboards limited to single rooms. Without `todo_lists` all lists appear, including new ones; with `todo_lists` only the chosen ones, and there is no "New list". `hide_domains: [todo]` hides the page.
- **Energy** (`energy`, with power sensors or gas and water meters, in the nav bar): the whole house with the room using the most and its three biggest consumers. Then gas and water, as HA's energy settings name their meters: used today and this month, what gas cost today (with the price set there), the current flow, and bars for the last 24 hours by the hour or the last 7 or 30 days by the day, all from HA's statistics. Below, every room with its power sensors and their share, beside an index of the floors and rooms with the watts each draws; the index stays in view while the page scrolls, and a tap jumps to the room (on a phone it is a row of chips above the rooms). Each room's history of the last day, week or month (HA's history graph) is folded under "History" and opens with a tap; the device remembers which are open. A switch above gas and water and one in each history pick the range; all histories follow together, and the choice is remembered on the device. Also reached through the "Power", "Gas today" and "Water today" tiles on Home; water below a cubic metre shows in litres.
- **Maintenance** (`maintenance`): all batteries, weakest first, and unavailable devices, reached through the "Battery" and "Unavailable" chips → "Show all". Admins get the page in the nav bar and see Home Assistant itself on top: processor, memory and disk of the server as large numbers across the page (with Home Assistant OS or Supervised), the last and next backup with a "Back up now" button, open repairs, integrations that failed to set up or wait for a new sign-in, devices HA discovered and that wait to be set up, devices in no room (they show on no room page; services, disabled devices and ones with only hidden entities don't count), pending updates and, at the end, the latest errors in the log. Long lists show their first six entries and open with "Show all"; each list also opens the matching page in HA's settings. HA gives these out to admins only, so other users keep the battery and unavailable lists. Printers that report their cartridges in percent get a section of their own, one block per printer: toner or ink as small tanks in their color, black first, then the wear parts such as drums, belt unit, fuser and paper feed as thin bars, with what the printer is doing and problems that are on now (no paper, paper jam, cover open). A cartridge or part turns red at the level the printer calls low (IPP gives one, e.g. 15 %), else at 10 %. This works with Brother, with IPP (most inkjets from HP, Epson and Canon) and with any sensor in % named toner, ink, Tinte or cartridge on a device; drums and the like only count on a device that also has a cartridge. Everyone who sees the page sees the printers.
- **Good-night check** (`good_night`): the "Good night" button leads Home's scenes row and tells how much is still on or open. A tap opens a window over the page with what is left, by kind: lights on, shades, awnings and gates open, locks not locked, music playing and TVs on, each with the one tap that puts it right (Off, Close, Retract, Lock, Pause), "All off" and the like per kind, and "Do it all" on top. Windows and doors that are open and appliances still running are listed too, as nobody can close them from here. A light group, a thermostat's own window detection and a gate's contact next to its gate don't count twice. At the bottom the alarm can be armed with it: at night when the panel has that mode, else at home, never away by itself, with a field for the code when the panel wants one; a panel armed already says so. "Good night" then arms it and runs the night scene, and the window says "Sleep well". Without a scene or alarm the button says "Done". The scene can be a scene, a script, or a helper or switch that is turned on; it no longer shows in the row beside the button. The alarm is the only panel in the dashboard's rooms unless one is set. It keeps to the dashboard's rooms and filters, and users only switch what they may. `good_night: false` removes it.
- **Leave home** (`leave_home`): the button next to "Good night" tells how many lights and players are on. Its window lists the same things, and "Leave home" switches it all off at once: lights off, music paused, TVs off, with ticks to lock the doors (on by default) and to close shades and gates. The alarm can be armed away with it (off by default, as someone may still be home), with the code when the panel wants one. Just before, HA takes a snapshot of the lights, players and covers (`scene.create`), so "Undo" in the window afterwards puts them back as they were; the next time the window opens, "As before leaving" does the same, until HA restarts. Locks and the alarm stay out of the snapshot: undoing never unlocks the door. The alarm is the one of the good-night check. `leave_home: false` removes the button.
- **Popups** (`popups`): when the doorbell rings, every open dashboard shows the doorbell camera live with buttons to open, unlock or lock the door (see "Popups" below).
- **TVs**: a tap on a TV, anywhere on the dashboard, opens its remote in a window: arrows, OK, back, home, volume and the apps (`tv_apps`). In "Now playing" on Home a TV shows as a TV, with a remote button instead of "next", and it also shows while it is on without playing anything (an app's menu, live TV). Media tiles of TVs carry the same button. A `more_info` rule for the TV wins over the remote.
- **One speaker, one tile**: Music Assistant adds its own player beside the one of the speaker's integration (Sonos, Cast, DLNA). The dashboard finds such twins by their devices (Sonos' RINCON id, the Cast UUID, the MAC) and shows only Music Assistant's player; a tap on it, or on the other one in HA's own cards, opens the dashboard's player. When the speaker plays something Music Assistant didn't start (the Sonos app, a cast from a phone), the tile and the player show what the speaker's own player knows: title, artist, cover. TVs keep both players, for the remote. When Music Assistant's player is hidden (`no_dboard`), the speaker's own one shows instead.
- **Window on tap** (`more_info`): a tap on a speaker that plays music opens the dashboard's own player in a window, with cover, lyrics, queue and speaker grouping. Any device type or single entity can open a card of your choice instead of HA's dialog, e.g. one from HACS (see "Window on tap" below).
- **Settings** (`settings`): every user's own look, face, pages and favorites (see "Own settings" below).
- **Face** (`face`, for wall tablets): after a while without a touch (two minutes by default), a calm full-screen view covers the page, easy to read from across the room. A tap hides it, and the page below stays as it was. Four styles: `clock` (large clock, date, weather, next event today or tomorrow), `analog` (a clock with hands and the same details), `photo` (the dashboard's background picture with time, weather and next event; without a picture the clock; or a slideshow from an album, see below) and `calendar` (clock on the left, the week's next events on the right). At the bottom it shows small what is running: dishwasher, washer or dryer with the time they finish and a progress line, then "Done", plus music that is playing. To avoid burn-in, the content moves a few pixels every minute. Best switched on only for the tablet's user (`users: … face:`); `after: 0` shows the face right on opening, e.g. on a display meant to show only the clock; after a touch it then waits one minute. It never appears in HA's edit mode.
- **Photo slideshow** (`face: album:`): the photo face can show the pictures of a folder in HA's media one after another instead of the one background picture, for instance an album of your Immich server through HA's [Immich integration](https://www.home-assistant.io/integrations/immich/), or a folder of local media. In the editor and on the settings page, "Choose album" browses HA's media (Immich → albums → your album) and shows how many photos a folder holds. Each picture stays 30 seconds by default (`interval`: 10 s, 30 s, 1 or 5 minutes in the editor), shuffled unless `shuffle: false`; a new round is shuffled anew. The next picture loads in the background and fades in over the last one; portrait photos sit whole on a blurred copy of themselves. Videos are left out, and a photo kept as RAW and JPEG shows once. New photos in the album appear within an hour. The pictures come through HA with signed links, so the tablet needs no access to Immich of its own.
- **Screen off** (`face: screen_off:`): on a tablet with the [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite) app, the face turns the display off this many minutes after it came up (5 to 60 in the editor; on the settings page the choice shows inside the app only). The app turns its panel off only during its own screensaver, which stays off while the dashboard has a face, so the face asks the app itself. The app needs device admin permission for it. A panel that is off takes no touches: the power button or the app's motion or face detection wakes it, the face stays, and the wait starts again. Other browsers and phones keep their screen on.
- **Navigation**: a floating bar at the bottom on all devices. Lights, Climate, Covers, Security, Cameras, Music, Calendar, Lists and the rooms are subviews, so HA hides its own tab bar. On a phone the bar shows at most five pages plus "More"; the others open above it.
- **Quick search**: the magnifier at the end of the nav bar, or `/` on a keyboard, opens a search field over whatever page is showing. As you type it finds pages, rooms and devices by name, devices also by their room ("kitchen light") and without umlauts ("kuche" finds "Küche"). Chips below the field narrow the hits to rooms, pages, lights, switches, covers, climate, media, sensors or scenes; with a chip and no text it lists all of that kind, the ones that are on first. A page or room opens, a device opens HA's dialog; lights and switches switch, scenes and scripts run right from the list. The arrow keys and Enter work too, Escape closes. It finds only what the dashboard shows: its rooms (`areas`, `floors`, a user's rule) and nothing hidden. `search: false` removes it.

**Today:** On Lights, Covers and Security a list next to the tiles shows every change of the day from HA's history: lights switched on and off, covers opened or closed (without the travel in between), windows, doors and locks both ways, motion and smoke only when they trigger and once per two minutes. The latest change is large at the top; below it the list scrolls on its own and reaches at most to just above the nav bar. On a phone it sits below the tiles, one screen high. A tap opens the device.

**Sockets:** A switch with device class `outlet`, or one named like a socket or plug ("Steckdose", "Zwischenstecker", "plug", "socket", "outlet"), is a socket. Sockets have a group of their own on room pages. A measuring plug is one device there: its row shows the current power and the energy counter, and its single readings (power, energy, voltage, current and the like) no longer appear under Sensors. A tap on the power opens its history. Switching a socket off always asks first, because a fridge, a computer or the router may hang on it: the row asks "Really switch off?" with a red "Switch off" button, and the room's quick tile and "All off" take a second tap. Switching on stays a single tap.

**Switches, locks and gates ask first:** Other switches ask both ways, because nobody sees from the dashboard what they drive (a pump, the guest Wi-Fi, a computer): the row asks "Really switch on?" with a "Switch on" button, or "Really switch off?" with "Switch off". A tap anywhere else takes the question back, and after six seconds it goes away by itself. A switch with the label `ad_no_confirm` switches on a single tap again, a socket too. A lock's tile asks "Really unlock?" before it unlocks; locking goes right away. Garage doors and gates open on a second tap: the arrow turns amber with "Tap again to open", on the tile, on the room's quick tile and in the group heading. Closing them goes right away. In the quick search, switches, sockets going off and sirens take a second tap on their button too. Lights, fans and helpers (`input_boolean`) keep switching on a single tap.

**Covers by purpose:** Roller shutters, blinds and covers without a device class count as shading. Awnings (class `awning`, or "Markise"/"Awning" in the name, because e.g. Shelly creates them as shutters) are a group of their own: their fabric extends in the tile, and the buttons say extend and retract. Covers with class `window` or `door` belong to Windows & doors, `garage` and `gate` to Gates. Each kind has its own quick tile and group switch, so "Close all" for shading never moves the garage door. You can change the device class in HA in the entity's settings under "Show as".

**Appliances:** The dashboard finds dishwasher, washer, dryer and oven by their operation state, a sensor like `sensor.geschirrspuler_betriebszustand` (Home Connect) or `sensor.washing_machine_state` (WashData). Whatever else the appliance reports goes on the card: progress, end time or remaining time, the running program, the door and notices like "Salt almost empty". While a program runs, a ring fills up with the remaining time in the middle, with start and end below. "Done" is green and stays until the appliance reports "Ready" again, with Home Connect until someone opens the door. Each appliance appears on its room page under "Appliances", and its single sensors don't show there again. A tap on the card opens a window with the appliance's switches and buttons (intensive zone, half load, child lock, pause cycle), the same window a device card opens; they leave the room's Switches and Buttons. Readings the card shows already stay out of it. Picking the active program starts it (Home Connect), so it waits for a second tap, or for "Start" beside the list. A dryer on a smart plug keeps its plug under Sockets, and a tap opens HA's dialog. On Home it only appears while it runs, is done or needs something. The top right corner shows what the appliance used today ("today 0.84 kWh"), from HA's statistics of its energy counter like HA's energy dashboard, a running program included: the appliance's own counter, else the one of the plug it hangs on; "energy of the last cycle" doesn't count. Appliances without an operation state of their own, e.g. a dryer on a smart plug, are added with `appliances`: a power sensor is enough as state (from 5 W it runs), or a switch or a status sensor of its own. `hide_domains: [appliance]` turns the cards off.

**What's coming up:** Next to the status chips on Home, chips for things that want doing today, each found on its own, a tap lists them:
- **Weather warnings** from DWD (the current level, not the advance one) or NINA, e.g. "Frost", red for severe ones; `weather_warnings` picks the entities instead.
- **Bins** from Waste Collection Schedule: "Gelbe Tonne tomorrow" from 15:00 the day before until 9:00 on the day, with the bin's colour, every bin of the day on one chip.
- **Birthdays** from all-day or timed events in any calendar whose title says "Geburtstag", "birthday" or 🎂: "Margit's birthday".
- **Parcels** due today from a parcel service's calendar (DHL, DPD, Hermes, parcel trackers; found by "delivery", "Zustellung", "parcel" or "Paket" in its id or name). With the Parcel Aggregator integration or one of its carrier integrations, its sensors give one chip for all parcels, named after the most pressing: "Parcel today" (out for delivery or planned for today, with the time window), "Parcel ready for pickup", or a quieter "Parcel on its way". Its list shows every parcel with sender, carrier and status, each once even when several sensors list it; delivered and outgoing parcels are left out.
- **Appliances done**: "Washer done" while a washer, dryer or dishwasher waits to be emptied.
- **Stuffy rooms**: "Air the office" when a CO₂ sensor (ppm) reads 1200 or more (`co2_limit`), or a humidity sensor indoors 70 % or more (`humidity_limit`), e.g. the bathroom after a shower. A room with a window open is being aired already and gets no chip. Humidity outdoors doesn't count: areas in `outdoor_areas`, the outdoor sensor in `weather_sensors`, the sensors of a weather service (a device with a weather entity) and areas named like a garden, terrace or balcony. The list shows each room once with what is too high ("1350 ppm · 72 %"). The room's page shows the chip too.
- **Window open, heating on**: "Window open: Office" while a window contact in a room is open and its thermostat heats (it says so itself, or it is set to heat with the target above the room). The list names the open windows; a tap opens the thermostat. A thermostat's own window detection and Versatile Thermostat's window state don't count as windows, as they stop the heating themselves. The room's page shows the chip too.

Each one can be hidden with `hide_chips` (`warning`, `waste`, `birthday`, `parcel`, `appliance`, `co2`, `window_heat`), for everyone or per user.

**Timers:** a running or paused timer (`timer.*`, a timer set by voice, or a voice satellite's "next timer" sensor such as Kiosk Satellite's) shows as the first chip, "1 Timer · 3:15", counting down by the second; a tap lists each timer with its room, what is left, and pause, resume and cancel for timer helpers. Timers set by voice ("ten minutes for the pasta") come from the satellite's timer list (`timer_list.*`, Home Assistant 2026.12 or later), each on its own line with its name ("10 min timer" without one), pause or resume, one more minute and cancel; a timer that rang stays for five minutes, in amber, with a button to clear it, and the chip says "done". A satellite with a timer list leaves its "next timer" sensor out, which would count the same timer twice. `hide_chips: [timers]` hides it. A room with timer helpers (`timer.*` in that room) gets a "Timers" row after its scenes: one button per timer, shortest first, named after its length ("Timer 10 Minuten" becomes "10 min") unless it has a name of its own. The first tap asks, the second starts it; a running timer counts down in its button, with pause or resume and cancel beside it.

**Open windows and doors:** "2 open · 47 min" says how many stand open and for how long the longest has; the list puts the one open longest first, each with "for 25 min". On a cold day (below 10 °C outside) a window or door open for more than a quarter of an hour turns the chip red, and its row adds the temperature outside. That comes from `weather_sensors.temperature`, else the weather entity. The time counts from the contact's last change, so a restart of HA starts it anew.

**Gaming:** next to "Playing" for music and video, "1 gaming" counts the consoles on which someone plays right now, from the activity sensors of the [PS5-MQTT](https://github.com/FunkeyFlo/ps5-mqtt) app (a sensor that says `playing` and names the game in `title_name`). A console that is only switched on doesn't count. A tap lists each console by its device name with its room and the game, "PS5 Jonathan · Grand Theft Auto VI". The game comes from the PSN account set up in the app, so a console only shows here once the account that plays on it is there. `hide_chips: [gaming]` hides it.

**School (WebUntis or a calendar):** With the WebUntis integration (`untis`), every pupil gets a card, found by the integration's own entities, so their names don't matter. A school without WebUntis works too: a calendar named for the pupil's timetable ("Stundenplan Leni", "Timetable Tom"), each lesson an event with the room as its location, e.g. a weekly recurring event in the local calendar. Its card sits in the calendar's area, or else in the room named for the pupil ("Zimmer Leni"); it knows nothing of cancellations, so those parts stay quiet. While school is on it shows the lesson now with room and end ("Now: Physics · PH4 · until 10:40"), in a break the next one. After school it moves to the next school day: tomorrow, or Monday after the weekend, with start and end, and "ends early, normally 15:05" when the last lessons are cancelled. A strip shows the day's lessons as bars: cancelled ones striped red, changed ones amber, a line for now. On Home the pupils' cards sit side by side and list only what's different (cancelled lessons, other rooms, substitutes); a tap opens the pupil's room. There the card lists every lesson of the day, double lessons as one, and the integration's many sensors no longer appear as tiles. The status chips on Home get "3 cancelled tomorrow" in red and "1 change today" in amber, each pupil counted for their own next school day; a tap lists the lessons. Timetables stay off the calendar page unless they're picked under `calendars`. `school_home: false` keeps the cards off Home and `hide_chips: [school]` the chips (in the editor under Home page); `hide_domains: [school]` turns cards and chips off everywhere.

**TVs:** A media player with class `tv` gets a card like a remote on its room page: power, the running app, a round d-pad with OK, volume up, volume down and mute, back and home. The d-pad goes through the remote entity of the same device (Android TV Remote or Android Debug Bridge). If both integrations bring the same TV, it appears once, with the Android TV Remote. Below, buttons start an app directly, and the running one is highlighted. Which ones is set by `tv_apps` (in the editor "Apps on the TV"): `netflix`, `prime`, `youtube`, `magenta`, `disney`, `spotify`, `plex`, `kodi`, by default Netflix, YouTube and Prime Video. Instead of package names like `de.telekom.magentatv.tv` the card shows the app name, "Home" for the launcher.

**Now playing:** appears as soon as a player plays, with cover, title, room, play/pause and next. With several players "+N" switches between them. A paused player stays for five minutes. `hide_domains: [media_player]` removes the bar.

**Weather:** Home has a weather card with temperature, condition, humidity, wind, pressure and visibility, and below it the next days with temperature bars. On a wide card the next 24 hours fill the space beneath, where the service forecasts by the hour: the temperature as a line coloured by how warm it gets, with a figure every three hours, and the chance of rain as a bar per hour; a phone leaves them out, so the card stays low (`forecast_hours`, 0 turns them off). With `weather_sensors`, sensors at the house replace the forecast service's values: temperature, humidity, pressure, wind, wind direction, rain and illuminance. Next to a measured temperature the forecast service's value appears for comparison, so a sensor in the sun or inside stands out. A tap on a measured value opens its history. With `weather_warnings` severe weather warnings appear: NINA creates several `binary_sensor.warning_…` per region, and the card shows each active one with headline and end, otherwise "No warnings". The DWD warning sensor works too. The weather card replaces the "Outside" tile; "Inside" and "Power" sit next to it. If there is no weather entity or `weather` is in `hide_domains`, "Outside" appears as a tile again.

**Inside, outside, power:** "Inside" is the average of all rooms, "Outside" the average of the areas in `outdoor_areas`. Outdoor areas don't count inside. "Power" comes from the meter set as `house_power` (Settings → Home → Energy, e.g. a P1 meter). Without one it comes from HA's energy settings when they are unambiguous: a house consumption sensor, otherwise exactly one grid source with a power sensor (plus solar and battery). Several grid sources with power sensors are usually single plugs and are ignored. The energy page then shows the three separately. Without either (or for users without access to the energy settings) "Power" is the sum of all power sensors (`device_class: power`) in the rooms. The meter and the other power sensors of its device (phases, return) never count as a room's consumers. An appliance that reports its own power (Home Connect, SmartThings, WashData) while a plug in the same room measures it too counts once, through the plug; the plug is told by its name ("Washing machine plug" for a washer). With a meter, the energy page also shows how much of the total the rooms' sensors measure and how much is left unmeasured.

**Usual or not:** Under "Power", "Gas today" and "Water today" stands what is usual: the power at this hour, gas and water used by this time of day, each the median of the last 14 days from HA's statistics. A quarter above it turns the tile amber, twice it red, a quarter below green; small differences don't count, so a flush at night stays plain. With `energy_limits` your own limits replace the usual figure: power in watts, gas and water per day in the meter's unit. The tile turns amber from 80 % of a limit and red past it.

**People and alarm:** All visible `person` entities as avatars, greyed out when away, plus the first alarm panel as a chip (triggered red and blinking, armed blue, disarmed green). Hide them with `hide_domains: [person]` or `[alarm_control_panel]`, or the label `ad_hide`.

A room's temperature and humidity come from the sensors set on the area in HA (Settings → Areas → open the area). Without them the dashboard takes what the thermostat measures, and only then the first working sensor in the room. If a fridge or outdoor thermometer sits in the room, it's best to set the right sensor on the area.

Several taps on −/+ at a thermostat are collected and sent as one command after a short pause.

**Device cards:** a device with two settings or more and four entities in all (a coffee machine, a heat pump, a robot vacuum, a 3D printer) gets one card under "Appliances" on its room page instead of a tile per setting. Devices with a light, a cover, a thermostat, a TV or a lock keep their own tiles, and so do sockets. The card shows what the device does, up to three readings and its main action: start, pause or dock for a vacuum or mower, open or close for a valve, switch on or off for a main switch (asking first, like a switch tile). A tap opens a window with all its settings: switches, choices as buttons side by side (a list beyond four), sliders or −/+ for numbers, buttons that run on a second tap, and below them its readings, each opening HA's dialog. Admins find a link to the device in HA at its end. Settings HA files as configuration or diagnostics stay out, as everywhere. `device_cards: false` keeps the tiles.

**Voice satellites:** a device with an Assist satellite (Home Assistant Voice, an ESPHome speaker, a flashed Echo) gets one card under "Voice assistants" on its room page: what the assistant does (ready, listening, thinking, answering, with a breathing ring while it listens or answers), whether its microphone is off, its player with what it plays, play/pause and volume, and its running timers counting down. A tap opens the settings window with its assistant, wake word and pause detection, which HA files as configuration and a room page otherwise leaves out, and its readings. Its player no longer shows as a tile of its own. `hide_domains: [assist_satellite]` keeps the tiles.

**Arrange:** the arrows next to a room's name (beside the cog for admins) open a window with the room's groups and their tiles in the page's order. Drag a tile by its grip to another place in its group, or a whole group by the grip beside its name; on a keyboard the arrow keys on a grip move it. "Done" keeps the order for this user only, in their own settings, and builds the page again; "Reset" goes back to the room's order. Users the admin keeps to their rule (`settings: false`) don't get the button. The order for everyone is still set in the editor under room pages.

**Room pictures:** a room whose area has a picture in HA (Settings › Areas › open the area) shows it behind its room card. While the lights are off the picture is dim and nearly grey, after sunset darker still; as soon as a light is on it shows in its own colors with a warm glow from the corner. The circles and readings sit on it as dark glass. `room_pictures: false` turns this off, for everyone or per user.

In the Noir look the picture sits beneath the card's head. A room without a picture of its own shows a camera's still, else a bundled picture of its kind of room (by name, id or icon), else a neutral room. `room_cameras: false` leaves the camera stills out (for everyone or per user), and a picture chosen for the room in the editor ("Room pages" → "Picture on the room card", `rooms: <area>: card_picture: kitchen`) comes before everything. `room_backgrounds: true` puts each room card's picture behind its room page too, or per room with `card_background: true`/`false`; a room's own `background_image` still wins. `home_background: true` puts a bundled picture of a house at blue hour behind Home, in any look, as long as no `background_image` of your own is set; `page_backgrounds: true` does the same for the pages (lights, climate, covers, security, cameras, music, calendar, lists, energy, maintenance), each with a picture of its theme.

Using it: tap a room card to open the room page, double-tap to switch all lights in the room, tap a status circle for the more-info dialog. Tiles: a tap switches lights, switches and scenes, everything else opens more-info. A long press always opens more-info.

**Tiles show the amount they control:** A light tile is a small square with a round lamp icon that glows amber while the light is on; warm light rises from the bottom as high as the lamp is bright. Dragging horizontally across the tile dims it (vertically the page keeps scrolling), and so do the arrow keys. Covers show their slats as far closed as they are. Thermostats have a cold-to-warm strip at the bottom with a dot (measured) and a line (target), percentages like humidity a fill bar. Switches and sensors are rows like a wall switch: the whole row switches, and the pilot light on the right shows the state.

**Scenes, scripts and buttons** run on a second tap, so nothing changes half the house by accident: the first tap says "Tap again", and only a tap within four seconds runs it. That holds for the scene row on Home and on room pages. For admins each scene's icon takes the colour its lights get, warm white, red or blue, mixed when it sets several, brighter lights counting more; HA gives a scene's settings to admins only, so other users and scenes from YAML keep the plain button. HA buttons (`button`, `input_button`) appear on room pages as small tiles under "Actions", two to a row, e.g. Wake on LAN, a dryer's "Pause cycle" or a camera's pan buttons. Buttons that only keep a device running stay out: identify, restart, update, calibrate, "battery replaced", self-test and the like, as well as a wall tablet's or display's own buttons (the device that also has a screen light). `hide_domains: [button]` turns them all off.

**While switching:** If a device takes longer than a moment to report its new state (Zigbee, Matter, a cloud), its tile says "Switching …", a bar runs along its bottom edge and a ring turns around the lamp. The same shows for everything a group heading, a room's quick tile or a double tap on a room card switched. As soon as HA reports the new state it goes away. If nothing comes back within 15 seconds, or HA refuses the command, the tile says "No response" for a few seconds.

## Installation

Requires Home Assistant 2026.5 or newer.

### Through HACS (recommended)

1. Open HACS → menu at the top right → **Custom repositories**.
2. Enter `https://github.com/frcarlo/ha-auto-dashboard`, type **Dashboard**, add.
3. Search for **HArmony Strategy** and download it. HACS adds the resource itself.
4. Reload the browser (Ctrl+Shift+R), or reset the frontend cache in the companion app.
5. **Settings → Dashboards → Add dashboard**. **HArmony Strategy** now appears under **Community dashboards**. Pick it, give it a name, done.

Updates then arrive like for any HACS plugin.

### Manual

1. Copy `harmony-strategy.js` from the [latest release](https://github.com/frcarlo/ha-auto-dashboard/releases/latest) to `/config/www/harmony-strategy/`.
2. **Settings → Dashboards → Resources** → `/local/harmony-strategy/harmony-strategy.js?v=0.1.0`, type **JavaScript module**. Raise the version number with every update, otherwise the old file stays cached for up to 31 days.
3. Reload the browser, then create the dashboard through **Add dashboard** as above. Alternatively create an empty dashboard and put this in its raw configuration:
   ```yaml
   strategy:
     type: custom:harmony-strategy
   ```
   Until 0.1.5 it was called Auto Dashboard: dashboards with `type: custom:auto-dashboard` keep working unchanged.

### Theme (optional)

Put `themes/harmony.yaml` in `/config/themes/` (`frontend: themes: !include_dir_merge_named themes`) and pick **HArmony** in your profile. Background, header and sidebar then match the cards.

## Options

The easiest way is the editor: open the dashboard → pencil at the top right → **Edit dashboard**. The editor has the tabs Appearance, Home page, Pages, House, Room pages and Users, each in framed blocks of what belongs together: Appearance holds colors and background, navigation and floors, and the face; Home page what Home shows, the status bar, weather and appliances; Pages which pages are in the bar, background pictures per page, the calendar, lists, TV apps, popups and own cards on pages; House the rooms, what to hide and the room order. "House" draws the house as a cross-section: floors stacked, rooms inside them, rooms without a floor outside. At the top you choose what a tap on a room does (hide, outdoor area, show only this one), and each room shows its role right in the drawing; a tap on a floor shows only that floor. The same drawing picks the room to customize under "Room pages", and the rooms someone sees in the user rules. Only admins see the editor, because only they may edit dashboards. It saves the same YAML configuration as below, without defaults. User rules from the editor are bound to the user ID, so renaming a user doesn't break them.

All options, all optional:

```yaml
strategy:
  type: custom:harmony-strategy
  title: Home              # otherwise the name under Settings → Dashboards
  theme: auto              # auto | dark | light, auto follows HA's dark mode
  look: harmony            # harmony | paper: graphite with orange for what is on, flat cards with a hairline, Archivo typeface
                           # | noir: near black with a warm lamp glow, mint for what is switched, dotted dimmers, Outfit typeface, room cards with the room's picture, a camera still or a bundled picture of its kind of room (a neutral room when its name says nothing)
  glass: false             # frosted-glass cards, with a soft light in the muted accent color behind them
  device_cards: true       # a device with many settings (coffee machine, robot vacuum) as one card on its room page
  climate_overview: true   # the house above the climate page's rooms: average, coldest and warmest room, rooms below target
  climate_trend: true      # every room's last 24 hours on one chart beneath the house
  occupancy: true          # who was where over the last hours, on the security page
  occupancy_hours: 12      # hours on that timeline
  room_pictures: true      # room cards show the area's picture from HA: dimmed while the lights are off, darker at night
  room_cameras: true       # Noir: a camera's still on the card of a room without a picture
  room_backgrounds: false  # the room card's picture behind its room page as well
  home_background: false   # a bundled picture of a house behind Home (no own background_image)
  page_backgrounds: false  # bundled pictures of their theme behind the pages (no own background_image)
  background_image: /local/garden.jpg   # photo behind the cards, veiled in the page color; replaces the glass light
  primary_color: "#14b8a6" # accent color, also tints surfaces in HArmony
  ha_colors: true          # with primary_color, also color HA's header, sidebar and dialogs
  nav_position: bottom     # bottom | top | left | right
  search: true             # false: no quick search in the nav bar
  floor_tabs: false        # true: the floors on Home as tabs, one floor at a time
  floor_start: eg          # with floor_tabs, the floor Home opens on; unset = the one picked last on the device
  page_floors: true        # false: lights, climate, covers, security and energy list the rooms without floor headings
  areas: [living_room]     # only these rooms
  floors: [upstairs]       # only rooms on these floors
  hide_areas: [storage]
  area_order: [living_room, kitchen]   # otherwise as sorted in HA under Settings → Areas, per floor
  floor_order: [ground_floor, upstairs] # otherwise highest level first
  hide_pages: [cameras]    # hide pages for everyone, admins included: lights | climate | covers | security | cameras | music | calendar | lists | energy | maintenance
  hide_domains: [fan, scene]
  hide_labels: [utility]   # label IDs, see below
  favorites: [light.hallway, kitchen, lock.front_door]  # devices on Home and at the top of their room; an area id (kitchen) puts that room card among them
  scenes: [scene.movie, script.good_night]     # row on Home
  todo_lists: [todo.shopping_list]             # only these lists on the "Lists" page, otherwise all (new ones too)
  outdoor_areas: [garden]  # don't count for indoor climate; without a weather card their average is "Outside"
  house_power: sensor.p1_power                   # the whole house's consumption; otherwise from HA's energy settings
  energy_limits: { power: 3000, gas: 8, water: 0.4 }   # optional: W, and per day in the meter's unit; otherwise compared with what is usual
  weather_entity: weather.forecast_home        # otherwise the first weather entity with a daily forecast
  weather_warnings: [binary_sensor.warning_muelheim_1]   # NINA sensors or the DWD warning sensor
  weather_sensors:         # own readings instead of the forecast service, all optional
    temperature: sensor.outdoor_temperature
    humidity: sensor.outdoor_humidity
    pressure: sensor.outdoor_pressure
    wind_speed: sensor.wind
    wind_bearing: sensor.wind_direction
    rain: sensor.rain
    illuminance: sensor.outdoor_illuminance
  forecast_days: 3         # 0 = no forecast
  forecast_hours: 24       # hours ahead under the weather on a wide card; 0 = none
  calendars: [calendar.family, calendar.waste_2026]   # calendar page, otherwise all
  calendar_edit: false     # calendar page for viewing only
  calendar_people:         # the calendar's "People" view; without it calendars go by first name
    person.chris: [calendar.cmiller_example_com]
    person.wall_tablet: [] # no column
  school_home: false       # no school cards on Home (the pupils' rooms keep theirs)
  school_chips: false      # no "3 cancelled tomorrow" chips on Home
  hide_chips: [unavailable, battery]   # status chips nobody sees; per user under users
  co2_limit: 1000          # CO₂ in ppm from which a room gets an "Air the room" chip, 1200 by default
  humidity_limit: 75       # humidity in % from which a room indoors gets that chip too, 70 by default
  good_night:               # the good-night check behind its button in Home's scenes row; false removes it
    scene: script.gute_nacht   # runs last: a scene, a script, or a helper or switch turned on
    alarm: alarm_control_panel.haus   # otherwise the only panel in the dashboard's rooms; also for leaving
    alarm_mode: armed_night  # armed_night | armed_home | armed_away; otherwise night if the panel has it, else home
  leave_home: false        # no "Leave home" button beside "Good night"; leaving arms the same alarm away
  face:                    # face after a while without a touch
    after: 120             # seconds, 0 = right on opening (after a touch then 1 minute)
    style: clock           # clock | analog | photo | calendar
    album: "media-source://immich/<user>|albums|<album>"   # photo: a slideshow from a folder of HA's media
    interval: 30           # seconds per picture of the album
    shuffle: true          # false: the album in its own order
    screen_off: 10         # minutes into the face until the screen goes dark, in the Kiosk Satellite app only
  kiosk_mode:              # passed on to the kiosk-mode plugin, see "Kiosk mode" below
    user_settings:
      - users: [tv]
        kiosk: true
  tv_apps: [magenta, netflix, prime]   # app buttons on the TV card
  appliances:              # appliances without an operation state of their own; the dashboard finds the others
    - status: sensor.dryer_power   # state: power, switch, binary sensor or status sensor
      name: Dryer
      area: basement               # otherwise the area of the state sensor
      progress: sensor.dryer_progress   # optional, as are remaining, end, program, door, power
      energy: sensor.dryer_energy       # optional: the counter for today's use, else the one on the plug
  popups:                  # a window on every open dashboard when something happens, see "Popups" below
    - trigger: binary_sensor.front_door_visitor   # the doorbell's visitor sensor
      camera: camera.front_door                   # optional, otherwise the trigger's own camera
      actions: [lock.front_door]                  # optional, otherwise the locks in the trigger's room
  more_info:               # what a tap opens instead of HA's dialog, see "Window on tap" below
    light: { type: custom:mushroom-light-card, show_brightness_control: true }
    media_player.tv_living_room: false            # HA's dialog for this one
  hide_entities: [light.decoration]   # hide single entities everywhere
  rooms:                   # settings per room page, see below
    living_room:
      hide_groups: [sensor]
      group_order: [media, light]
      order: [light.ceiling, light.floor_lamp]
      cards:
        top:
          - type: markdown
            content: Welcome
        light: []          # at the end of a group
        bottom: []
      background_image: /local/living_room.jpg   # behind this room's page instead of the dashboard's
      card_picture: living   # Noir: a bundled picture on the room card (living, kitchen, dining, bedroom, kids, guest, bathroom, office, hallway, entrance, laundry, basement, garage, garden, terrace, cinema, attic, gym, room)
      card_background: true  # its card's picture behind this room's page (overrides room_backgrounds)
  pages:                   # own cards and pictures on Home and the other pages, see below
    music:
      background_image: /local/concert.jpg   # behind this page instead of the dashboard's
    maintenance:
      cards:
        top:
          - type: entities
            entities: [sensor.processor_temperature]
        bottom: []
```

Wherever a list is expected, a single value also works, e.g. `hide_areas: basement` or `calendars: calendar.family`.

**Customizing room pages:** Easiest in the editor under "Room pages". Pick a room, then sort groups and devices with the arrows and hide them with the eye. Hidden devices (`hide_entities`) disappear everywhere in the dashboard, hidden groups (`hide_groups`) only on that room page. A room can have a background picture of its own (`background_image`, uploaded or a path; "Use the area's photo" takes the picture set on the area in HA); it shows only behind that room's page, instead of the dashboard's. Own cards are ordinary Lovelace cards and go at the top (`top`), the bottom (`bottom`) or the end of a group (group name like `light`, `climate`, `shading`, `awning`, `opening`, `gate`, `lock`, `media`, `outlet`, `switch`, `select`, `motion`, `safety`, `sensor`, `scene`). "Reset room" makes the page automatic again.

**Own cards on pages:** Home and every page in the nav bar take own cards too, under `pages:` with the page's name (`home`, `lights`, `climate`, `covers`, `security`, `cameras`, `music`, `calendar`, `lists`, `energy`, `maintenance`). `top` puts them below the page's heading, `bottom` at its end. Every own card gets a section of its own, so they sit side by side where there is room and stack on a phone: two columns wide on pages, one on room pages. A `horizontal-stack` gets the whole row, since it already lays its cards side by side. `column_span: 1` to `4` on a card sets its width, e.g. `4` for the whole row; several cards that belong together go into a `vertical-stack`. In the editor they are under "Pages" → "Own cards on pages": pick the page and the place, then write the cards as YAML. A page can also have a background picture of its own (`background_image`), shown only behind that page instead of the dashboard's; in the editor under "Pages" → "Page background images": pick the page, then upload a picture or enter a path.

**Room picture:** If an area has a picture in HA (Settings → Areas → edit the area), the room header shows it whole, in its own proportions, on the right, with a blurred copy of it behind the room name. On a phone the picture sits small in the top right corner and the name below it.

**Scenes and scripts:** Without `scenes`, Home shows all visible scenes, alphabetically; in the editor they are picked under Home → Content → "Scenes & scripts". Scripts only appear when listed in `scenes`. `hide_domains: [scene]` removes the row. Each room page opens with the room's scenes as the same row of buttons. A scene without a room of its own goes to the room of the devices it sets, when they all stand in one; a scene across rooms stays on Home.

**Accent color:** `primary_color` takes a hex color. Paper and Noir use it only for accents such as switches and active navigation. Their backgrounds, surfaces and text keep the style’s colors. In HArmony it sets, for light and dark, the page background, the card surfaces, the text, the accent (active navigation, play button, status dots) and the info blue. The surfaces get a slight tint of the hue, like the slate grey with the default indigo; a grey accent gives neutral greys. With light accents the text on them turns dark. Amber for lights and heating, red for alarms and green for "all good" stay the same, so you recognize them at a glance. While the dashboard is open, HA's header, sidebar and dialogs (e.g. the more-info dialog) take on the colors too; when you leave, the HA theme comes back. With `ha_colors: false` HA stays as it is. Choose “Like the style” to restore the default accent. In HArmony the page then uses the HA theme background unless glass is enabled. The editor offers color suggestions and a color picker.

**Nav bar:** `left` and `right` are a vertical bar at the edge, from 1024 px wide. The content moves over to make room. On narrower screens the bar sits at the bottom. `top` puts it below HA's header.

**One room or one floor only:** `areas` and `floors` limit the whole dashboard: Home, status chips, overviews and room pages. Both together give the intersection. With exactly one room, Home shows that room's content right away, handy for a wall tablet. The IDs are in the URL of the area or floor under Settings → Areas, floors & zones.

### Popups

`popups` is a list of rules: when the trigger turns on, every dashboard that is open right now shows a window over whatever page it is on. The first use is the doorbell: someone rings, and the window shows the doorbell camera live with buttons for the door.

- **Trigger:** a binary sensor or input boolean (it fires when it turns `on`, or the state in `to`), or an event entity (it fires on every new event, e.g. a doorbell's `event.…_ring`). Only a change while the dashboard is open counts; opening the page while the bell is still on shows nothing.
- **Camera:** without `camera`, the dashboard takes the trigger's own device's camera (one picture per device, the sub stream first, as on the camera page), else the one camera in the trigger's room. It plays live through HA's own camera card.
- **Buttons:** without `actions`, the locks in the trigger's room, else the only lock in the house. A lock that supports opening (a Nuki unlatching the door, a Nuki Opener's buzzer) gets **Open door**, plus **Unlock** or **Lock** depending on its state. Opening and unlocking ask first: the button turns amber with "Tap again to open", and only a second tap within four seconds does it. Locking goes right away. Buttons, scripts and switches in `actions` get one button each, also with a second tap. While the lock is moving the buttons wait, and "No response" shows if it doesn't answer, as on the tiles. Users with `access: no_critical` or `read_only` see the buttons greyed out.
- **Closing:** the window closes on its own `close_after` seconds after the ring (60 by default), but not while the trigger is still on, and not within 30 seconds of a tap in the window. A new ring starts the time anew. The ✕ button, a tap beside the window or Escape close it right away.
- `title` replaces the heading, which is otherwise the trigger's device name ("Doorbell").

In the editor the popups are under "Pages": doorbells it finds (a visitor sensor on a device with a camera) are offered with one tap, and for each popup it shows which camera and lock it found on its own. For a quick try in the dev harness, open `/dev/index.html?popup` and press "Klingeln" in the top bar (`?popup=5` closes after five seconds, `?ring=3` rings three seconds after loading).

### Window on tap

A tap on a device usually opens Home Assistant's dialog. `more_info` puts something else there, per device type (`light`, `media_player`) or per entity; an entity's own entry beats its type's.

- **A card:** any card as in a dashboard's YAML, e.g. `{ type: custom:mini-media-player, artwork: cover }`. The tapped entity is filled in as `entity` unless the card names its own. Only a card that is installed and loaded is used; otherwise, or after it is uninstalled, HA's dialog opens as before.
- **`player`:** the dashboard's own player for a speaker: the big view of the music page with cover, lyrics and the bar, plus the queue and the speakers to group or switch to. Speakers that play music (Music Assistant, Spotify) open it without any entry; `media_player: false` turns that off.
- **`false`:** HA's dialog.

Lights open the dashboard's own dial without any entry: a ring as bright as the light with a scale of dots around it and the lamp in the middle, glowing as bright. Dragging along the ring (or the arrow keys) dims it, a tap on the lamp switches it. Lights with white or color modes get a strip from warm to cold and a row of colors beneath. `light: false` brings back HA's dialog, a card of your own for `light` replaces it.

Thermostats open a dial of their own as well: an arc from cold (blue) to warm (red) with a knob on the target and a small mark where the room is now. In the middle the target, large, with what the thermostat does above it and the room's temperature and humidity beneath (the thermostat's own, else a humidity sensor in its room). Dragging along the arc, the arrow keys or −/+ set the target; taps on −/+ are sent together after a short pause. Beneath, its modes (off, heat, auto …) and presets with their temperatures, as far as it offers them. `climate: false` brings back HA's dialog.

Locks, robot vacuums, on/off sensors and cameras open windows of their own too, each led by a large disc in the state's color:

- **Lock:** green locked, amber unlocked or open, red jammed. A tap on the disc locks or unlocks; beneath, lock, unlock and, where the lock can, open the door. Unlocking and opening ask for a second tap. The door contact beside it (of the lock's own device, else the one door contact in its room) and the battery show under the state. A lock that wants a code sends you to HA's dialog, which has the keypad.
- **Robot vacuum:** the disc breathes while it cleans, a tap starts or pauses it. Start, stop, back to the dock, spot and locate as round buttons as far as it supports them, its suction power and other choices of the device (mopping) as chips, the battery and its readings (area, time) beneath.
- **On/off sensor** (water leak, smoke, door, motion): green while all is well and red when an alarm sensor (water, smoke, gas, CO, problem, tamper …) goes on; doors and motion in amber. Beneath, the last 24 hours as a strip with the times it went on, the battery and the other readings of its device.
- **Camera:** the live picture large (HA's own player, the still beneath until the stream runs) with "Live" and the time on it, what it sees right now as chips over the picture, round buttons at its side for full screen, the lights at the camera and HA's dialog for recordings and settings, and beneath what it noticed today.

Each type goes back to HA's dialog with its own entry, e.g. `binary_sensor: false` or `camera: false`.

The window opens for taps on the dashboard's own cards, on HA's cards between them and in the quick search. The ⋮ button in its head opens HA's dialog after all, for settings, history and related entities. In Chrome and Edge on a computer, the player's window has a button that pops it out of the browser: a small window of its own that stays on top of all others and can be moved anywhere on the desktop. It stays live while the dashboard's tab is open, even in the background; closing the tab closes it too. Other browsers, the Companion app and phones don't have such windows, so the button doesn't show there. In the editor the rules are under "Pages" → "Window on tap"; it offers the cards that have registered with HA's card picker. Options beyond a card's type stay in the YAML.

### Users

For each HA user you can set what they see and may operate:

```yaml
strategy:
  type: custom:harmony-strategy
  users:
    leni:                          # first name, full name or user ID
      areas: [leni_room, living_room]
      floors: [upstairs]
      hide_pages: [security]       # on top of the dashboard's hide_pages
      hide_chips: [unavailable]    # status chips this user doesn't see, on top of the dashboard's: timers | lights | openings | unlocked | heating | media | gaming | battery | unavailable | presence | school | warning | waste | birthday | parcel | appliance | co2 | window_heat
      access: no_critical          # no locks, alarm panel, "All off/close all"
    guest:
      access: read_only            # view only
    wall_tablet:
      face: { style: calendar }    # face on this device only; face: false switches it off for a user
      settings: false              # no settings page for this user
    default:                       # all other non-admins
      access: no_critical
```

- Admins without an entry of their own see and operate everything. With an entry of their own the rule applies to them too.
- `access` is `full` (default), `no_critical` or `read_only`. The former switches `read_only: true` and `control_critical: false` still work.
- `areas`, `floors` and `hide_pages` apply on top of the dashboard's filters.
- What someone may not operate appears without switches and buttons. HA's more-info dialog doesn't open for it either, since it could be used to switch. Display-only entities like sensors still open their info.

### Kiosk mode

The dashboard doesn't hide HA's header and sidebar itself; the [kiosk-mode](https://github.com/NemesisRE/kiosk-mode) plugin does. It reads its options from the dashboard HA builds, and a strategy dashboard has only `strategy:` at the top, so put them under `kiosk_mode:` inside the strategy: they are passed on to the plugin as they are. Every option of the plugin works there, e.g. `kiosk: true` for everyone, or `user_settings` for one user only like the wall tablet's. Without the plugin the option does nothing. Its URL parameters (`?kiosk`, `?hide_header`, `?hide_sidebar`) work without any option. With the nav bar on the left, the bar moves to the edge once the sidebar is gone.

### Own settings

Every user, including one without admin rights like a wall tablet's, opens the **Settings** page with the cog next to the clock on Home. It is grouped into Look, Navigation (where the bar sits and which pages are in it, as chips), Floors, Favorites, Face and Own cards (folded away until opened or in use). There they choose, for themselves only, theme, look (HArmony, Paper or Noir), accent color, frosted glass, room pictures, the nav bar position, floors as tabs on Home and the floor it opens on, the pages grouped by floor or by room only (with more than one floor), the face and when it appears, which pages are in their bar, their favorites, devices and rooms (search, add, reorder, remove), and own Lovelace cards at the top or the bottom of Home and the pages, which they alone see after the dashboard's own cards. The starting point is what the dashboard has set; "Reset everything" goes back to it.

- Settings are stored in HA with the user (not in the browser), per dashboard, and only what differs from the dashboard. They apply on every device the user is signed in on and survive a cleared cache. If the admin later changes something the user hasn't touched, the change reaches them.
- A value the user set apart from the dashboard keeps winning over it, also when the admin changes it later. The settings page marks each such value with "As dashboard", which takes the dashboard's value back for that one setting. In the editor, the admin sees "Your own setting … applies to you" under the settings they changed for themself, with a reset; HA lets each user read only their own settings, so the editor can't show other users'.
- Rooms, rights and the pages the admin hid stay as the admin set them. If the admin set `face: false` for a user, that user can't switch the face on.
- `settings: false` in the user rule (in the editor: Users → "Allow own settings") takes the page away from a user; the dashboard then stays as the admin set it.

**Important:** This is not a security feature. HA has no rights per room or device. Anyone signed in can still switch everything through other dashboards, the settings or the API. The rules suit kids' tablets, guests and wall panels, not protection against someone determined. If someone should only see this dashboard, don't give them admin rights in HA, and hide the other dashboards with "Visible to admins only".

**Hiding by label:** Entities with the label `ad_hide` never appear. `hide_labels` adds your own labels. The label counts on the entity, the device and the area: a device with the label disappears with all its entities, an area with all the devices in it. The label ID is under Settings → Areas, labels & zones → Labels; in the editor you just pick the labels.

Hidden entities, diagnostic or configuration entities and entities their integration no longer provides (HA marks them "no longer provided" until you delete them) never appear anyway. An entity's area is its own or its device's.

## Development

```bash
npx vite        # test page with mock data: http://localhost:5173/dev/index.html
npm run dev     # build in watch mode
npm test        # Vitest for model, presentation and strategy
npm run deploy  # copy the bundle to HA_WWW_TARGET (Samba mount or scp)
npm run push    # push the bundle as an inline resource over WebSocket (HA_URL/HA_TOKEN in .env)
```

The test page (`dev/`) renders the generated views roughly like HA's sections view, with fake states from `dev/mock.ts`. Service calls change the fake states, more-info appears as a toast. `?theme=light`, `?look=paper`, `?look=noir` and `?glass` switch the look, `?nav=left` moves the nav bar, `?editor` shows the config editor.

| File | Contents |
|---|---|
| `src/strategy.ts` | builds views and sections |
| `src/model.ts` | areas, floors, groups, status counts (pure functions) |
| `src/presentation.ts` | icons, active/inactive, colors (ported from HArmony) |
| `src/personal.ts` | users' own settings |
| `src/styles/tokens.ts` | colors, card shape, glass |
| `src/styles/paper.ts` | the Paper look and its typeface |
| `src/styles/noir.ts` | the Noir look and its typeface |
| `src/room-kind.ts`, `src/room-pictures.ts`, `src/page-pictures.ts`, `assets/rooms/`, `assets/pages/` | the kind of room an area is by its name or icon, and the bundled AI-generated pictures for Noir room cards and behind Home |
| `src/cards/light-detail.ts` | the dial a light opens in the window |
| `src/cards/climate-detail.ts` | the dial a thermostat opens in the window |
| `src/cards/lock-detail.ts`, `vacuum-detail.ts`, `sensor-detail.ts`, `camera-detail.ts` | the windows of a lock, a robot vacuum, an on/off sensor and a camera; `detail-base.ts`, `src/detail.ts` and `src/styles/detail.ts` hold what they share |
| `src/cards/*` | `ad-tile`, `ad-room-card`, `ad-status-bar`, `ad-header`, `ad-nav-bar` and the page cards |

## Release

Publish a GitHub release with tag `vX.Y.Z`. The `release.yml` workflow sets the version, builds and attaches `harmony-strategy.js` to the release. HACS downloads the file from there.

## Credits

The colors of the Paper look follow [Grafit Cards](https://github.com/dnlbbrg/grafit-cards) (MIT). The Archivo typeface it uses is by the Archivo Project Authors under the SIL Open Font License 1.1 (`assets/fonts/OFL.txt`).

The Noir look is inspired by Nixtio's "Smart House" dashboard shot on Dribbble. The detail windows follow Phenomenon Studio's "Sentry" shot, the Noir controls Purrweb's smart home shot. The Outfit typeface of the Noir look is by the Outfit Project Authors under the SIL Open Font License 1.1 (`assets/fonts/OFL-Outfit.txt`). The default room and page pictures in `assets/rooms/` and `assets/pages/` are AI-generated; their prompts are in the README in each folder.
