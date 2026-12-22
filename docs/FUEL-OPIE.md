# Fuel Log and Opie

Use the signed-in Google Drive connection for the existing BC Dads WAG [Whoop] workbook. No new service, public link, or app sign-in code is required. Only use the member's own records. Match their display name to participant_id in Participants columns A and B. Stop if the match is ambiguous. Never read sign-in keys. Anyone who can read the source spreadsheet can see these records.

## Answer a question

Filter on participant_id first. Use bounded reads and skip image columns unless needed.

- Fuel_Log uses B for participant_id. D and E are journal day and time. H contains JSON items, I calories, J summary, M status and R metadata including meal chat. Exclude deleted rows. A journal day starts at 04:00 local time. Item nutrients are totals for the quantity eaten. Added sugar is part of total sugar. Missing means unknown.
- Fuel_Whoop uses A for participant_id, B for month and C for daily JSON. Average positive burn readings in the preceding fourteen calendar days, excluding today. With fewer than three readings Fuel falls back to profile estimates.
- Fuel_Journal uses A through E for participant_id, kind, id, data and updated_at. The data field is JSON. Read profile/me, weight, complete, report and trial as needed. For kind coach, master holds strategy and each Sunday date holds a separate week's chat, draft and approved plan. Only approved proposals apply. A temporary weekly override expires the next Sunday. Use the most recent non-temporary approval or saved carry after expiry. More recent manual profile changes override weekly macro and alcohol settings. Check which days are marked complete before comparing averages.

## Propose a change when requested

Append one new Fuel_Journal row through the connected Sheet, with the member's participant_id, kind opie, a unique alphanumeric or hyphenated id of 8–80 characters, a JSON object as plain text and the current ISO timestamp. Example data follows.

    {"scope":"master","text":"Slow down my caffeine adjustments."}

Choose scope week for a change to the current week. Use master for long-term feedback. Include the intended date in time-sensitive messages. Do not overwrite the coach, profile, or other journal rows. Verify the new row by id. The request appears in Plan after refresh. Opening it lets the member review the message, send it to Fuel, then review and approve the resulting proposal. A handled flag means the message has been submitted, not that the proposal was approved. Avoid sending duplicates.
