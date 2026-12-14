---
name: vietsage-camera
description: Implement or troubleshoot VietSage corridor camera regions, room mapping, presence events, vacant-room alerts and station reconnects using the agreed product rules.
---

# VietSage Camera Workflow

Use for VietSage camera work. Read the relevant repository AGENTS.md and current source before editing. Locate the station and web/API repositories from the user's workspace. This skill supplies agreed product behavior. Current user instructions take priority.

## Product Rules

- Cameras observe corridors and room entrances. Each camera may cover multiple rooms.
- Define a named four-corner convex region for each room entrance. Allow vertical, horizontal and angled regions, with validation against overlapping or invalid shapes.
- Seeing a person's foot position inside a region records one visit deemed entering its mapped room. Direction, line crossing and disappearance beyond a threshold are unnecessary.
- Count once per tracked person per region during a visit. The current rearm policy requires observing the person outside that region for at least one second. Preserve a visit across brief occlusion or a matched tracker-ID change. Missing frames alone produce no event.
- Keep a stable logical door ID per region. Current IDs have the form `door_<32 lowercase hexadecimal characters>`. Renaming or editing a region retains its ID. Deleting one region preserves other mappings.
- Display the same region label on camera overlays, the station list and web room-assignment rows. Current labels use `Vùng` followed by the first eight hexadecimal characters in uppercase, alongside the region/camera name. Full IDs remain the authoritative mapping keys.
- Assign each logical region independently to a room belonging to the hotel. Reflect the confirmed room name on the station after synchronization.
- Retain each visit and deduplicate retries using the same per-hotel event ID. Door regions have no one-event-per-day cap.
- New region visits use `IN` as the agreed business convention. Preserve legacy event history. Display visits rather than directional totals, and omit occupancy estimates because visits do not establish how many people remain inside.

## Alerts

- Send an alert only for a recorded visit associated with a room confirmed Trống (AVAILABLE).
- Suppress alerts for cleaning, blocked/locked, maintenance, out-of-service, occupied and effective reserved rooms.
- Check room/stay/reservation/block/housekeeping evidence and hotel timezone. Recheck eligibility before Telegram delivery. Late events require evidence supporting vacancy at the event time and delivery time.
- Preserve the event journal when an alert is suppressed.
- The current schema lacks complete room-status history. A room update after the event invalidates continuous-vacancy evidence and suppresses that alert. Disclose this conservative behavior when relevant.
- Acknowledge the event before attempting its queued Telegram image. Verify hotel, station, event, region, room and timestamp on delivery.

## Local Runtime and Validation

- Save a region only through the explicit save action. Reconnect uses saved regions and mappings. An unfinished draft may be discarded on disconnect.
- Keep RTSP credentials encrypted in machine-local configuration. Exclude verification codes, URLs containing credentials, images, runtime databases and logs from dotfiles or source control.
- Distinguish camera/RTSP, relay, decoder, worker, app-state and file-watcher failures. Ensure bounded shutdown and retry without holding process locks across an unbounded wait. Honor manual Stop.
- The station currently backs off through 1, 2, 4, 8, 16 and 30 seconds and resets backoff after 30 seconds of stable video. Region visit totals survive reconnect. Read current source before changing these timings.
- Follow station-required Rust checks and the web/API's focused checks. Test repeated observations, independent regions, multiple people, confirmed exit/reentry, brief loss, mapping identity, retries and alert suppression as affected.
- Finish source edits before live-camera checks. Record duration, decoded frames, errors and whether the app restarted. Build/reload evidence differs from a physical camera or Wi-Fi outage test.
- Publish application code or releases only when authorized separately. Syncing this skill distributes guidance and does not distribute pending app commits.

## First Use on Another Machine

1. Pull and render agent-dotfiles, then verify this skill is installed for the active runner.
2. Read current station and web repository rules and inspect their revisions. Fetch the intended application changes through the user's normal Git workflow when authorized.
3. Configure that machine's own camera/network details through the station UI. Saved RTSP credentials and region configurations are local to each station.
4. Revalidate room mappings and the appropriate scoped checks before claiming the integration is ready.
