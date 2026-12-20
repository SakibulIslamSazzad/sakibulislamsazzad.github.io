# News digests on GitHub Pages

Public pages: https://sakibulislamsazzad.github.io/bangladesh/ and https://sakibulislamsazzad.github.io/world/.

Each directory contains a static index.html and news.json. Daily cloud tasks read sources, produce concise original summaries, commit only that edition's JSON through the connected GitHub account, and notify the owner. No API keys or private-site credentials belong in this public repository. GitHub Pages publishes main; the existing personal homepage is preserved.

## Editorial rules

Bangladesh: Prothom Alo Bengali latest collection, Bangladesh reporting and Prothom Alo English fallback. Bangladesh events only. World: major US/world stories from WSJ, The New York Times, The Washington Post and The New Yorker. Target 8–12 verified nonduplicate stories in the previous 24 hours. Use up to 48 hours with explicit notice if necessary. Actual publication dates required. Read article text or accessible publisher excerpts; label excerpt-only summaries and commentary. Name inaccessible publishers in notice. Never bypass paywalls or robots restrictions, invent facts, infer facts from headlines, or reproduce full reporting. Respect source-specific word limits. Preserve the last edition on zero verified stories or source failure.

## JSON contract

{ "updated_at_utc": "ISO-8601 UTC timestamp", "notice": "Coverage limitations or empty string", "stories": [{"headline":"Original concise English headline","summary":"Brief original summary","category":"Politics","source_url":"https://publisher/article","published_date":"YYYY-MM-DD"}] }

World stories also require publisher, one of WSJ, The New York Times, The Washington Post, The New Yorker. Allow only HTTPS original publisher domains, no duplicate URLs, 1–20 stories. Keep summaries under 1000 characters and headlines under 250 characters.

## Update procedure

1. Fetch current main and the target news.json blob SHA.
2. Validate the researched digest and stamp updated_at_utc only on successful publication.
3. Use GitHub update_file on the default branch if allowed. If branch protection requires a PR, create a unique branch from main, update only the target news.json on that branch, create a PR and merge through normal allowed controls. Never bypass protection. If approval is required, report that the update awaits review.
4. Read back news.json from main and check the new content. Check Pages deployment and the live JSON after deployment; allow propagation time. Never edit the other edition or the personal homepage.
5. Notify the owner with top developments, coverage limitations and the correct GitHub Pages link.

## Appearance

Times New Roman throughout. Bangladesh story headlines red (#b22222), summaries green (#006400). Other labels and world news text black. Keep these styles when updating content.

Keep the reader interface minimal: no promotional taglines, introductory paragraphs, edition setup notes, source-list footer or disclaimer footer. Coverage notices remain in news.json for audit and should be included in the owner's update notification; they are not displayed in the page's status line. Preserve story source links, dates, search and filters.
