# 2027 New Year's Resolution Challenge

- Enrollment and editing close at midnight on Jan 1 in the app's configured timezone. 1–15 self-defined, weekly-verifiable goals. No stakes. Goals and answers are group-visible in recaps; open answers are private until the weekly deadline.
- Weeks run from Jan 1 in seven-day intervals; the final interval is eight days to include Dec 31. Check-ins open the day after each interval, with three calendar days to answer or revise.
- A confirmed miss permanently breaks a goal; unanswered closed weeks are unverified rather than a confirmed miss. Continue tracking every goal even after a miss. Standings reflect closed weeks only.
- Feed prompts are derived from the authenticated user's open check-in state; weekly public recap cards use deterministic IDs and appear automatically on feed refresh once the deadline passes, like existing challenge recaps. No new trigger, push delivery, or manual posting needed. No money or workout-credit side effects.
- Data is stored in the existing spreadsheet, in the auto-created New_Year_Resolutions tab. No migration or new credentials needed. The existing Apps Script deployment workflow must publish the backend before the frontend can show the challenge.
- Run `node --test tests/resolutions.test.js` and existing tests. Manually verify joining, editing, leaving, check-ins, expired answers and mobile layout with a test account before merge.
