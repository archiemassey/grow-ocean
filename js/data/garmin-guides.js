export const GARMIN_ARTICLES = [
  {
    id: 'inreach-mini-2',
    title: 'Garmin inReach Mini 2 - basic guide',
    category: 'Garmin devices', priority: 2, voice: true,
    summary: 'Setup, satellite messages, tracking, navigation and emergency SOS.',
    ref: 'https://www8.garmin.com/manuals/webhelp/GUID-802DEF62-EBB2-463C-8C51-C58FB29F89E3/EN-US/GUID-8C1A4336-88EA-4F5F-85BA-261FC173CF7B-homepage.html',
    manual: {
      file: 'references/inreach-mini-2-owners-manual.pdf',
      filename: 'Garmin inReach Mini 2 Owners Manual.pdf',
      source: 'https://www8.garmin.com/manuals/webhelp/GUID-802DEF62-EBB2-463C-8C51-C58FB29F89E3/EN-US/inReach_Mini_2_OM_EN-US.pdf',
      revision: 'October 2026, v8',
      pages: 28,
      sha256: '54749c9850726dfdcf2284b422088f1d50a0d8a87c6a37705ff2254aa3b2c0ac'
    },
    body: `<h3>Before departure</h3>
      <p>Charge the device. Hold Power to switch on. Follow setup in Garmin Messenger to
      pair and activate it. To pair later, use Settings &gt; Phone &gt; Pair Phone.
      Set your contacts and check-in recipients, then sync.</p>
      <p><strong>Messaging, satellite tracking and SOS require activation and an active
      satellite subscription.</strong> Go outside with a clear sky view and the antenna
      pointing up. Let the device acquire satellites.</p>
      <p>Test before leaving: from Home, press OK &gt; Service Plan &gt; Test Service &gt;
      OK &gt; Begin Test. Wait for confirmation. <strong>Never send a real SOS as a test.</strong></p>
      <h3>Send and receive</h3>
      <ul>
        <li><strong>Check-in:</strong> Home &gt; OK &gt; Check In. Choose the message,
        press OK, then OK to send to your configured recipients.</li>
        <li><strong>Text:</strong> Home &gt; OK &gt; Send Message. Choose recipients
        or Type Contact, then Next. Choose quick text or Type Message, select the
        finish-message icon and press OK.</li>
        <li>Keep the antenna clear until sending completes. Use the Message Check
        widget to check for incoming messages.</li>
      </ul>
      <h3>Track and navigate</h3>
      <ul>
        <li>Home &gt; OK &gt; Start Tracking records an activity and sends tracking
        points according to your settings. To finish, choose Stop Tracking, then Save or Discard.</li>
        <li>Save a position: Home &gt; OK &gt; Mark Waypoint.
        Navigate using Navigate &gt; Waypoints &gt; choose waypoint &gt; OK &gt; Go.</li>
        <li>Return along recorded points: Navigate &gt; TracBack &gt; choose the
        time interval, scroll to the point to return to, press OK &gt; Follow Path.
        Straight Line does not follow your travelled path.</li>
        <li>Home &gt; OK &gt; Stop Navigation ends guidance, not tracking or SOS.</li>
      </ul>
      <h3>SOS - real emergencies only</h3>
      <p>Lift the protective cap and hold SOS. Let the countdown finish. Keep a clear
      sky view and reply to Garmin Response if able. Rescue is initiated even if
      you cannot reply. SOS can be started with the device off if battery power remains.</p>
      <p>To cancel an already-sent SOS, lift the cap, hold SOS, select Cancel SOS
      and confirm Cancel SOS. <strong>Wait for confirmation from the emergency
      response service.</strong> Stopping navigation, stopping tracking or leaving
      the screen does not cancel SOS.</p>
      <p>To switch off normally, briefly press Power and choose Power Off.</p>
      <p class="ref">Source: Garmin Owner's Manual, October 2026 v8.
      Setup and testing: pages 4-7 and 13; messages: pages 7-8; tracking and SOS:
      pages 10-12; navigation: pages 14-16. Open Original PDF &amp; voice settings below for the full manual.</p>`
  },
  {
    id: 'gps73',
    title: 'Garmin GPS 73 - basic guide',
    category: 'Garmin devices', priority: 2, voice: true,
    summary: 'Batteries, position, waypoints, tracks and MOB navigation. No distress transmission.',
    ref: 'https://www8.garmin.com/manuals-apac/webhelp/gps73/EN-SG/home.html',
    manual: {
      file: 'references/gps73-owners-manual.pdf',
      filename: 'Garmin GPS 73 Owners Manual EN-PH.pdf',
      source: 'https://static.garmin.com/pumac/gps73_OM_EN-PH.pdf',
      pages: 16,
      sha256: 'b6ba2483cbb809ed20255ef4b57c71c6bbe13c3fbfed1a2d5015d5b14e0f3a3f'
    },
    body: `<h3>Power and position</h3>
      <p>Fit two AA batteries, matching the polarity marks, and close the cover.
      Garmin recommends NiMH or lithium batteries. Set Setup &gt; System &gt;
      Battery Type to match. Use Power to switch the device on or off.</p>
      <p>Go outside with a clear sky view and wait for a usable position.
      The Satellite page shows your position, accuracy and satellite signals.
      Check these before saving a position or navigating.</p>
      <h3>Save a position and navigate</h3>
      <ul>
        <li><strong>Save where you are:</strong> press MARK, edit the name or other
        fields if needed, then select Done.</li>
        <li><strong>Go to a saved waypoint:</strong> from the main menu, choose
        Where To? &gt; Waypoints &gt; choose waypoint &gt; Go.</li>
        <li><strong>Stop guidance:</strong> hold PAGE and select Stop Navigation.</li>
      </ul>
      <h3>Record and use a track</h3>
      <p>Enable recording under Setup &gt; Tracks &gt; Track Log.
      View your recording at Track Manager &gt; Current Track &gt; View Map,
      or save it with Track Manager &gt; Current Track &gt; Save Track.
      To navigate a saved track, choose Where To? &gt; Tracks &gt; choose track &gt; Go.</p>
      <h3>Man overboard (MOB)</h3>
      <p>Select More Functions &gt; Man Overboard to mark the position and start
      navigation back. <strong>This does not transmit a distress alert or call
      for rescue.</strong> Use your separate emergency communications and your
      practised recovery procedure.</p>
      <p>The compass uses GPS course over ground, not the direction the bow points.
      Do not rely on it as a stationary heading compass. Navigation does not account
      for currents or tides; keep a lookout and check the route is safe.</p>
      <p class="ref">Guide source: Garmin's GPS 73 online manual (EN-SG),
      sections Installing AA Batteries, Keys, Satellite Page, Waypoints, Tracks,
      Stopping Navigation and Additional Main Menu Tools. Menu wording may differ
      from the supplied EN-PH edition. The full secured EN-PH PDF in Original PDF &amp; voice settings below is unchanged.</p>`
  }
];
