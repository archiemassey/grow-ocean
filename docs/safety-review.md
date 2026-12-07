# Safety content review — contributor record

**Status: beta; unresolved review work remains. Updated 11 September 2026.**

This document records safety review commentary removed from the app at the crew's
request. It is for contributors and the crew's preparation process: **do not import
it into app screens, read-aloud text, the service-worker precache or the native build**.
Removing commentary is not approval, certification or evidence that a procedure
has been validated for the boat. Do not describe the app's instructions that way.

## What changed in v9

- Removed repeated approval/beta disclaimers and the **Reference / preparation notes**
  disclosures from Home, Wiki, Checklists and Reminders. Source links and voice settings
  remain available without review commentary.
- Retained facts that directly change an action: one casualty leaves **ONE rescuer**,
  the casualty may be unable to help, distress calls must state actual numbers aboard/in
  the water, and radio/beacon controls depend on the equipment model.
- MOB now gives short orientation and distress-communications prompts, including an
  offline Mayday link. The withdrawn generic recovery sequence has **not** been reinstated.
  No boat-handling, lifting, hauling or equipment-activation sequence was invented.
- Removed placeholder equipment locations and assumed hatch contents/emptying order.
  `hatch` now presents the documented cabin-hatch closure rule and the instruction to
  use the boat's stowage plan. `tools` now contains general kit-access housekeeping,
  not purported locations. Stable IDs are retained.
- Existing crew edits, including older MOB text and locally filled equipment locations,
  are preserved. Neither updates nor rendering silently scrub, replace or certify them.
- Audited the shared Wiki Read aloud handler after a live-v8 Stargazing report: v8
  prepended the global safety notice even to morale pages. Pending v9 speaks only the
  title, action-critical conditions when applicable, and body. Exact-output regressions
  cover every built-in/official Wiki article, including `stars`, plus saved crew prose
  containing review/approval words. This is not a keyword-stripping workaround.
- Official PDF bytes and the 11 extracted page bodies remain unchanged. Only the app's
  surrounding editorial introduction/summary was shortened.

## MOB quick-actions update - 7 December 2026

The short orientation article was introduced in commit `adfd8af` on 11 September
2026, following withdrawal of the earlier generic recovery sequence. Its linked
RYA reference was general guidance, not the source of a crew-specific drill.

The updated built-in article follows Vicki's supplied quick actions, with Archie's
final requested order: throw bag first, GPS MOB second, then Vesper handheld MOB,
EPIRB, drogues/sea anchor, AIS and Safety Team contact. Mayday and the single-rescuer
constraints remain. The GPS marker records the boat's position when activated,
not the casualty's subsequent position; it does not transmit distress.

The bundled Garmin GPS 73 manual, physical PDF page 11, lists **More Functions >
Man Overboard**. The article uses that verified menu path rather than inventing a
dedicated key or hold time. The Vesper model and exact controls have not been
confirmed, so no button sequence is supplied. The actual throw-line attachment,
drogue/sea-anchor arrangement and recovery method still need boat-specific review.
This crew-requested content update does not close the open review items below.
Official source documents and existing on-device crew edits are unchanged.

## Approval and preparation record moved out of the UI

The former app notice described the content as an unapproved prototype aide-memoire,
not an emergency procedure. Its substantive preparation requirements remain here:

1. Crew and safety/medical advisers must review the actual boat, equipment and training
   before relying on the content at sea.
2. Two crew do not create three operational roles. If one person is a casualty, there is
   one rescuer/caregiver to handle boat safety, communications and recovery.
3. Do not assume the casualty can activate equipment, follow instructions or help with
   recovery. Include both responsive and incapacitated casualties in rehearsal.
4. Record the boat-specific method, equipment locations, training source, reviewer and
   review date. These are outstanding preparation records, not emergency instructions.
5. Race requirements are not a recovery manual. An app update, checklist tick, crew note
   or beta label is not safety approval.

### Topic review checklist

All rows below remain **open** unless the crew supplies and records a completed review.
Public reference checks alone do not close them.

| Topic | Required preparation / unresolved information |
|---|---|
| MOB | Document and practise actual single-rescuer recovery with the real boat and equipment. Resolve how one person prioritises casualty location, boat handling, distress communications and recovery. Review responsive/unconscious casualty cases and the safety of any reach/lift. Audit old crew overrides for the withdrawn generic sequence. |
| EPIRB / PLB | Confirm model manuals, bracket/grab-bag locations, activation, antenna deployment, indicators, flotation and mounting requirements. Verify reach/access for a single capable rower. Different beacons do not share a universal button sequence or in-water operating method. |
| VHF / DSC | Verify radio model controls, hold times, valid position input and MMSI/call sign. Rehearse actual crew/casualty reporting. The app no longer claims one universal five-second press or guaranteed automatic position transmission. |
| Anchor / para-anchor / drogue | Validate actual equipment, designated attachment points, deployment conditions and method. Separate tasks possible with both crew capable from tasks possible with one. The legacy technical sequence has not been independently validated here. |
| Life raft | Review manufacturer instructions and abandonment plan, including painter handling, safe boarding and an incapacitated second rower. No third person is available for kit handling. |
| Hull repair / epoxy | Verify resin system, mixing ratios/times, temperature/cure requirements, repair limits and safe access. Resolve watchkeeping/communications with one person occupied. Legacy repair details remain unvalidated for the actual boat. |
| First aid | Medical adviser review required for treatment/escalation wording, including bleeding, hypothermia, heat illness and seasickness. One patient leaves one caregiver with boat responsibilities. This change did not medically validate the legacy treatment lines. |
| Blisters / wounds | Medical adviser must review treatment and infection escalation, especially the legacy blister-puncture wording. |
| Breathwork | Review suitability after incidents, dizziness and attention/watchkeeping. Read-aloud does not pace breathing intervals. Exercises belong to safe rest, not active incident handling or watchkeeping. |
| Knot guide | Have the crew and a qualified instructor check all fourteen supplied animations, instructions, intended uses and limitations against the actual ropes, fittings and training. Confirm the boat-specific methods for mooring, towing, sea anchors and personal-safety connections; the generic illustrations are not approval for those uses. |
| Navigation lights | Check recognition and collision-response wording against navigation training and regulations. A pair has no spare dedicated lookout. |
| Hatches / stowage | Supply actual hatch contents, load/trim plan and access for one capable rower. Prior example bow/day/aft contents and emptying order are withdrawn rather than represented as verified boat details. |
| Essential kit locations | Supply exact reachable locations for pump, tools, medical kit, repair kit, spare oars/gates, grab bag and beacons. The app's general access sentence is not a completed location map. |
| Checklists / grab bag | Match contents to the actual equipment/medical requirements and accessibility plan. Existing lists are not a complete mandatory inventory. |
| Event reminders | Manual prompts only; no boat sensors are connected. Do not infer automatic incident detection from the UI. |
| Water maker (v29) | Crew selected the Call Summary as primary rowing guidance, with compatible manual gap-filling. Confirm installed voltage, positively identified reset controls, emergency-set compatibility, exact preservative product/dose and drinking-water acceptance protocol. Source selection is not equipment-specific review or technical approval. |

## Navigation light tool source record - 7 December 2026

Release v41 adds the manual `#/lights` sketch tool. Its original short summaries
were checked against International COLREG Rules 21, 23-30 and Annex II, using the
[IMO convention overview](https://www.imo.org/en/about/conventions/pages/colreg.aspx)
and online reproductions of [Part C](https://nations-united.org/IMO_International_Maritime_Organization/COLREGs_IMO_Collision_Regulations/Part_C_Lights_And_Shapes_Collisions_Regulations_Rules_20_31_IMO_Autonomous_COLREGs_International_Maritime.html)
and [Annex II](https://nations-united.org/IMO_International_Maritime_Organization/COLREGs_IMO_Collision_Regulations/Annex_2II_Signals_Fishing_Vessels_Close_Proximity_COLREGs_IMO_Maritime_Autonomouse_Navigation.html).
The reproduction is not an official IMO publication. US Inland Rules 23, 25, 26
and 27 at Cornell were cross-checked for shared colour signatures only; their
inland-specific alternatives are not represented as International requirements.

Matching is a limited reference catalogue, not sensor detection, a vessel
identification or a collision-avoidance system. It matches all entered lights by
colour and relative row/column order, never silently dropping unmatched lights.
It preserves multiple interpretations (e.g. white over red can fit both pilotage
and a power-driven vessel's masthead/sidelight view). It supplies no right-of-way,
course, speed, distance or passing decision. White-only, missing-light and
multiple-vessel ambiguity remain explicit. Colour is deliberately preserved in
Night vision with a dark-adaptation warning. No camera or external analysis service
is used, and sketches are not persisted.
The built-in Wiki navigation-light article links to the tool and uses the same
qualified meanings; existing saved crew edits are not replaced.

Release v43 addresses the crew's red-left/green-right example with an explicit
factual explanation: it is not the normal pair of sidelights viewed from another
vessel and does not establish a stern view. Rule 21 defines red/green forward-facing
sectors and a white sternlight. Recognition now constrains horizontal relationships
within signal stacks/sidelight pairs, rather than imposing arbitrary alignment
between a separate masthead light and the rest of the display. Additional trawler
masthead variants are represented. Every entered light is still accounted for.
Each separate possibility includes viewing orientation, without equating aspect to
direction of movement. At the crew's request, report-only lookout, manoeuvring and
passing advice is removed; unresolved limitations are recorded here and factual
uncertainty remains in the results.

The v43 palette adds **flashing yellow**, not steady yellow. Rule 23(b) identifies
the additional air-cushion vessel signal; Annex II identifies alternating yellow
purse-seiner lights. Neither flash rate nor alternation is entered. The display's
animation is symbolic and respects reduced motion, with a persistent YF label.
Steady yellow towing lights are not interpreted as flashing-yellow signals.

The crew-supplied [Bluewater Miles reference](https://bluewatermiles.com/docs/colregs-lights-and-shapes.pdf),
**ColRegs - Lights, Shapes, Sound and Light Signals**, has 24 pages. It was checked
for light sectors and observer-view geometry (pp.1, 5-6), white-only possibilities
(pp.4-6, 19), towing (p.7), fishing/trawling (pp.10, 12), not-under-command and
restricted-manoeuvrability signals (pp.13-15), mine clearance (p.16), constrained
draught (p.17), pilotage (p.18) and aground signals (p.20). It is a secondary teaching
reference, not official rule text. Its diagrams are not copied or bundled; the
app's bird's-eye SVGs are original. No general COLREG classification is derived
from its optional, jurisdiction-dependent submarine amber example. Yellow
navigation-mark possibilities are not established by this particular PDF.

The original bird's-eye diagrams show the viewing aspect separately from actual
movement. In an approximately broadside observer view, a red port sidelight places
the bow broadly to screen-left; a green starboard sidelight places it screen-right.
Both sidelights together reverse their screen order in the bow-on view
(green-left/red-right). Position transforms are regression-tested against those
relationships. Vertical stacks are inset as top-to-bottom lights, not drawn as
fore/aft spacing. Unknown headings have no heading arrow. Hull outlines and
mounting positions are schematic and not measurements or reconstructions.
Vessel type and size appear beneath each illustration. Conditional size limits
are distinguished from measured length, and tow length is not vessel length.
Unidentified/shore-light interpretations do not invent a vessel outline.

Release v44 replaces the separate type, size and orientation rows and explanatory
paragraphs with one `Type (size) - aspect` caption beneath each diagram. Regulatory
size options retain their actual thresholds (e.g. under 12 m), not the crew's
illustrative 10 m format example. Unknown lengths use `n/a`; two masthead lights do
not become an asserted 50 m minimum. Partial displays, alternating-light conditions
and tow length qualifiers remain explicit in captions. Unmatched-arrangement
diagnostics and source references remain available.

**Still open:** a qualified navigation instructor and crew must review pattern
coverage, wording and device usability against current official International
COLREG text and training before operational reliance. The source checks above do
not close the Navigation lights row of the topic checklist. Steady yellow, other
flashing colours, flash timing, light sectors, many full working displays and alternative viewing geometries are
not modelled; unsupported patterns are not evidence of safety.

## Garmin device source record - 3 December 2026

The two guides in `js/data/garmin-guides.js` are original short summaries.
Both full manufacturer PDFs are bundled unchanged, with source URLs and SHA-256
hashes in the module; the build checks those hashes.

- inReach Mini 2: Garmin Owner's Manual, October 2026 v8, 28 PDF pages.
  Setup/test: pp.4-7 and 13; messages: pp.7-8; tracking/SOS/cancellation: pp.10-12;
  waypoint navigation and TracBack: pp.14-16. The guide distinguishes stopping
  navigation or tracking from cancelling SOS and retains subscription, sky-view
  and emergency-response cancellation-confirmation requirements.
- GPS 73: the supplied EN-PH PDF has 16 pages and restricts text copying.
  It was not decrypted or text-extracted. Guide workflows were checked against
  Garmin's public EN-SG HTML manual, not inferred from other Garmin models.
  The PDF publication revision/date and matching physical page references were
  not verified. The app discloses this edition difference. No unverified
  GPS-73-specific TracBack command is supplied.
- GPS 73 MOB is position marking/navigation, not distress transmission.
  Neither guide supplies a boat recovery sequence, promises safe routing or
  replaces the boat's emergency plan. Actual firmware, contacts, subscription,
  battery setup and crew training still require equipment-specific checks.

## Water maker source record - 11 November 2026

The five v29 Wiki pages in `js/data/watermaker-guide.js` are original factual summaries,
not copied manual chapters or a reproduction of private training material:

- Manufacturer [ZEN 30 manual, 30Z12/24.B.2021](https://cruiserservices.com/wp-content/uploads/2025/01/MANUAL-ZEN30-12_24V-TRASD-ENG.pdf):
  44 physical PDF pages. Printed page numbers are one lower than PDF page numbers.
  Supply/model/output: PDF pp.11-12; controller/first start/daily operation: pp.30-33;
  reset: pp.33-35; filters: pp.36-37; preservation/winterizing: pp.37-41;
  fault table: p.43; cruising spares: p.44.
- [Mactra Ocean Rowers Access Page](https://www.mactramarine.co.uk/ocean-rowers-access-page):
  its written race-spares section specifies the emergency pump set with relay card and
  pressure switch, SC1 and a 5-micron, 5-inch cartridge for ZEN/Smart 30. The page was
  accessed with crew-supplied authorization; no access secret is stored in this repository.
  The two ZEN videos have not been independently transcribed or verified.
- The crew supplied an imperfect 514-line training-call transcript on 11 November 2026.
  It includes demonstrations of multiple installations, ambiguous "this/that" gestures,
  unrelated personal conversation and apparent transcription errors. Only concise
  equipment-related summaries are used. The raw call and personal anecdotes are not bundled.
- The crew subsequently supplied the speaker's 76-line summary of the same call.
  Its listed call timestamps help locate the subjects but are not independently checked
  video timestamps. It is secondary evidence, not independent technical confirmation.

The call supports rowing-specific advice on charging/weather-aware planning, avoiding
pollution, near-surface air ingestion, loose filter seals, complete emergency-set
preparation, a hand-maker's brine discharge being separate from a bucket feed, and planning
preservation at the finish. It does not settle this boat's final plumbing layout.

**User-directed source order:** on 11 November the crew asked, "Can you use the Call Summary
as the definitive guidance and just use the manual to fill in any blanks?" The guide now
uses that precedence for the simpler rowing controller and unpressurised collection
arrangement described by the crew. This is a publishing/content decision, not a claim that
the summary has been independently certified. Compatible manufacturer details fill gaps;
yacht-only button controls, LED fault codes and automatic-flushing routines are excluded.

**Differences and remaining limits:**

- Shutdown: the call repeatedly says "on the clunk"; manual section 5.3.1 (PDF p.32)
  explicitly says avoid the beat and wait about one second. Per the crew's direction,
  the daily rowing instructions select the summary's stop-on-clunk method; the difference
  remains recorded here rather than as a competing daily routine.
- Flushing: the manual's recommended automatic flush assumes a freshwater pressure supply,
  carbon filter and flushing circuit. No "never flush during the crossing" rule is established
  by the supplied call. The app does not infer a universal no-flushing rule; it omits the
  yacht automatic cycle from the simple-controller routine. A pressurised flushing inlet
  is distinct from product-water collection.
- Preservation: the call recommends doing it at the finish and describes reduced-volume,
  once-through treatment. Manual section 6.5 describes roughly 15 litres and 20 minutes'
  recirculation. The rowing guide selects the summary's once-through method, with the
  depressurization control slightly open. It reports the summary's quantities only with
  the condition that the exact demonstrated product/pack and current label dosage match.
  There is no universal half-bottle SC1 recipe. Keep chemical solution out of drinking storage.
- The call describes about 3 bar accumulator charge; the manual describes about 4 bar.
  Neither is used as an app adjustment instruction. The daily guide now uses the summary's
  approximate 6-8 bar working range, with explicit stop conditions for abnormal behaviour.
- The call's 12 V minimum and voltage examples cannot be transferred to 24 V equipment.
  Its pressure-switch/relay arrangement may not implement the manual's transducer alarms.
- The summary's reset table says close depressurization, leave reset open and then close
  reset gradually. This appears to reverse the controls described in the call's restart/
  air-purge demonstration. Manual section 5.4 closes reset before restart (PDF p.35).
  No summary-derived valve sequence is adopted; the app requires positive identification
  of the controls and confirmation of the reset sequence with Mactra.
- The summary's "pump and motor in separate compartments" is not adopted: the call
  distinguishes the hydraulic water-maker unit from the electric pump/motor assembly.
  Likewise the 5-micron cartridge protects the membrane; the intake mesh protects the pump.
- Neither source establishes a numerical product-water acceptance threshold or universal
  discard time. The call's suggestion of diluting initial salty water is not adopted.

Safety-control bypasses, pressure-switch adjustment, filter/accumulator bypasses,
live wiring demonstrations, open-flame hose work and experimental plastic repairs are
not converted into self-service checklists. Reset is a referral to the illustrated,
trained method, not an invented mapping of gesture-dependent transcript instructions.
Filter opening retains isolation/depressurization, seal care and subsequent air purge.
The rowing preservation overview follows the summary with chemical-label safeguards;
cold storage remains a referral to the full manufacturer procedure.

The public manual explicitly restricts copying/reuse (PDF p.5). It was previously linked
online only. On 4 December 2026, the user confirmed that they have written permission
to redistribute the manual when asked specifically about inclusion in the public app;
the permission document itself was not inspected. Release v38 bundles the unchanged
44-page PDF at `references/schenker-zen30-owners-manual.pdf`, with source URL, revision
and SHA-256 in `WATERMAKER_MANUAL` in `js/data/watermaker-guide.js`. The build verifies
its hash. All five guide pages retain their operating text and link to the same offline
manual; the Wiki lists the PDF once alongside those guides.
Protected videos and passwords are not shipped.
Crew edits remain editable and survive upgrades; reset/export/import retain existing behavior.
This source record does not close the water-maker review.

### Plain-English revision - 12 November 2026 (v30)

At the user's request, the guide now gives direct operating instructions without
commentary about its compilation, call timestamps or source precedence. The source order,
conflicts and review limits remain recorded above. The former sources topic keeps its
existing ID but now contains equipment checks, support details and online manual/training
links. Brief manual page references remain beside relevant instructions.

This is an editorial revision, not a new operating procedure. It retains the voltage
limits, pressure/cycle observations, stop-on-clunk instruction, once-through preservation,
product-specific dose checks, drinking-water checks and isolation requirements. The reset
warning now tells the reader to identify both controls and ask Mactra to confirm the sequence,
without discussing the erroneous source table. No new reset sequence is supplied.

## Sources and verification limits

Checked on **11 September 2026**:

- [RYA — Man overboard](https://www.rya.org.uk/water-safety/cold-water-shock-safety/man-overboard/):
  general reference on casualty capability, recovery difficulty and preparation. Its
  technical recovery material is not adopted as a boat-specific single-rescuer sequence.
- [Andy du Port — VHF Mayday / Pan-Pan](https://www.yachtingmonthly.com/sailing-skills/how-to-make-a-vhf-radio-mayday-call-pan-pan-call-81832):
  distress/urgency criteria and voice-call structure. It does not establish this boat's
  radio controls, equipment configuration or range.
- The crew-provided **Atlantic 2025 v1.0 race rules**, PDF page 2, contain the cabin-hatch
  closure rule and jackstay/harness requirements. These are attributed race requirements,
  not a bespoke recovery sequence.

The crew-supplied **ocean-rowing-knots.html** now replaces the previous six-knot
photographic guide; its pictures and credits have been removed. The fourteen supplied
animations and tying instructions retain their original geometry. Usage text and tips
have been qualified, and every knot has an explicit caution: the illustrations do not
approve rescue loops, towing/sea-anchor attachments, jackstay clip-in points or personal
support. The locked cleat-hitch finish is explicitly excluded where rapid release is
needed. Friction-hitch grip and extra turns are not presented as guarantees.
No independent instructor or crew approval of this replacement is established.
The earlier photograph comparisons do not validate these animations or close the review.

Other legacy reference links are topic sources, not evidence that every instruction was
checked or approved. If technical source verification is unavailable, leave the unresolved
work here; do not fill it with imagined manoeuvres, activation details or stowage locations.

### Race-reference metadata and caveats formerly displayed in-app

- The crew must confirm **Atlantic 2025 v1.0** is the appropriate edition for the crossing;
  it has not been verified as current.
- The unchanged PDF is authoritative over convenience extracts. Text extraction can lose
  formatting, including tables.
- Page links use one-based PDF page numbers. Some viewers ignore `#page=` and require
  manual page selection.
- Referenced appendices, including mandatory equipment and medical-kit lists, are not
  bundled separately. Obtain the applicable supporting documents and Crisis Ops material
  from the organiser.
- Preserve Atlantic Campaigns' copyright. Verify distribution rights before sharing the
  crew reference beyond its intended audience.

## Before accepting a future safety-content change

- [ ] Record the actual boat/equipment and a traceable source.
- [ ] Review one-capable-rower and incapacitated-casualty cases.
- [ ] Remove assumptions requiring extra crew or simultaneous impossible tasks.
- [ ] Have the appropriate crew/safety/medical reviewer assess the technical content.
- [ ] Preserve saved user-authored notes unless the user explicitly edits/resets them.
- [ ] Keep review/status/source-verification prose in this document, not operational UI.
- [ ] Retain action-critical conditions in both visible instructions and read-aloud.
- [ ] Keep original race PDF/extracts immutable unless separately authorised.
- [ ] Test phone layouts, offline use and the corresponding regression suite.

This repository record replaces the removed commentary; it does not resolve the open
items or change their approval status.
