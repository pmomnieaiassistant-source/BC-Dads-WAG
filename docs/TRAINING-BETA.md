# Training 2.0 — shared exercise guides beta

Training 2.0 merged into main as frontend 10.34 / backend 10.32 at the owner's request. Existing access flags are unchanged.

## What is included
- Shared exercise registry, 18 curated starter records and 5 schematic illustrations.
- Alias matching, stable IDs stored in new/edited sessions, and lazy guide image retrieval.
- AI-generated description drafts for new movements using the existing Anthropic configuration; admins can review text and upload images.
- Metadata on newly AI-imported or described sessions: duration, difficulty 1–5, category, intensity, equipment and muscles.
- Exercise guide question marks on session previews, strength sets, circuits and timed workout views.
- Exercise Library under the Sessions screen and Planner menu. Link my existing workouts backfills the signed-in member's saved sessions.

## Data and deployment
The Exercise_Library and Exercise_Images tabs are created only when records/images are saved. Seed guides are available without a sheet migration. Do not change existing member access flags or production data. Test with a copied spreadsheet and separate Apps Script deployment using the beta source (Code.gs, Program.gs and ExerciseLibrary.gs), plus a separately hosted beta frontend with the test API URL. Do not run the production clasp workflow against the beta branch. Preserve existing profile-picture privacy and all workout records.

## Acceptance testing
Use a fixture with goblet squat, KB goblet squat, one-arm KB swing, KB swing, pushups and plank. Verify aliases reuse the same card and that distinct variants do not merge. Save two sessions and check exerciseRefs and the shared registry. Confirm image bytes appear only on individual guide fetches, not normal program state/index. Verify a regular member cannot edit shared images or review guides. Try AI import and offline/no-AI fallback; ensure workout saves still succeed. Test timer overlays on iPhone, including opening and dismissing the help card while the timer is running.

## Deliberately separate work
New unfamiliar exercises get AI text drafts when available; illustrations not in the starter set require an admin image upload or a future reviewed image-generation pipeline. The continuous workout runner is included in version 10.33-training-beta. It uses timed and manual steps, side cues, a repeat grid and bonus choices. Existing in-progress workouts retain classic controls. Specialty formats such as AMRAP and ladders use grouped timers and manual scoring. Test each independently before rollout. Production deployment uses the existing main-branch workflow; real-device acceptance testing remains outstanding.

## Continuous runner notes
The timer uses absolute deadlines and catches up after sleep, stopping at manual rep or bonus choices. A rep-based EMOM slot remains on its fixed deadline after early confirmation or skip. Missing confirmations are recorded separately. Explicit per-side time is preserved outside fixed intervals; one-sided timed stretches without explicit per-side duration split their prescribed total. The initial preparation is five seconds; later transitions have no invented prep delay. Existing active workouts use the old engine. Bonus rounds are bounded to 20; pyramid/partial-cycle intervals are not extended. The app avoids automatic version reload while a workout is active. Browser haptics and wake lock are best-effort; real device testing remains required.

## Feed replay
Completed in-app training posts show IN-APP TRAINING instead of LOGGED. When the shared template still exists and the viewer has Sessions or Planner access, Do this workout opens the shared template for preview and Start. It does not copy another athlete's actual weights, notes, results, or bonus rounds. A deleted template cannot be replayed. Existing active workouts are never overwritten. Session history and comments remain shared.
