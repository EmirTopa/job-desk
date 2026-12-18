# Job Desk user guide

[Back to the quick start](../README.md#quick-start)

## Run locally

Use a recent Node.js release with built-in SQLite (22.16 or later, preferably 24 LTS). The base tracker runs without installing dependencies. For local AI matching, run the setup commands below before starting the app.

```sh
npm start
```

Open [Job Desk](http://127.0.0.1:4179). The first run starts empty. Add a job or import a Job Desk JSON export or a saved standalone board HTML file. Import only works on an empty database. The importer reads the embedded records without running the HTML. It assigns fresh IDs and retains supported job fields and status changes.

Install dependencies with `npm ci --ignore-scripts` before running `npm test` with fictional records. Restart the server after changing the frontend.

## Data and privacy

The database is in `~/.job-desk/jobs.sqlite`. Set `JOB_DESK_HOME` to choose a separate directory outside the checkout. The server listens on IPv4 loopback only. Use it on a trusted, single-user machine. Local processes can read and update the API. Storage and backups are unencrypted. Never publish them, JSON exports or screenshots of a populated board.

Backup creates a SQLite snapshot under `backups/` in the data directory. A daily snapshot is taken before the first write to a populated database each day. Snapshots remain until you remove them. To recover, stop the server, copy a snapshot into a **new empty directory** as `jobs.sqlite`, set `JOB_DESK_HOME` to that directory and restart. Check the recovered records before retiring the original directory.

The currency selector defaults to EUR. The browser requests public ECB rates for USD, PLN, GBP and CHF from [Frankfurter](https://frankfurter.dev/) on startup, hourly when visible and on manual refresh. The request contains no job data. BAM uses a fixed rate. Cached rates and a bundled snapshot work offline. Hover over a conversion for the original amount. Salary sorting estimates annual figures using 12 months or 2,080 hours.

## Local API

Send `X-Job-Desk: 1` on all requests and `Content-Type: application/json` on writes. A third-party browser origin cannot access the service. Use a local client for integrations.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /api/jobs | Current version and jobs |
| GET | /api/version | Version for polling |
| POST | /api/jobs | Add a role, e.g. `{"c":"Example Studio","r":"Designer","s":"Review"}` |
| PATCH | /api/jobs/{id} | Update fields with the current revision, e.g. `{"revision":1,"s":"Applied"}` |
| POST | /api/import | Import a JSON array into an empty database |
| POST | /api/backup | Create a snapshot |

The browser refreshes changed records every 2.5 seconds when visible and outside a dialog or drag. On HTTP 409, reload the record and reconcile edits. Duplicate listing checks use exact URLs for individual writes. Response and interview rates are estimates based on tracked statuses. The interview schedule recognises day, English month and time in the reminder, e.g. `21 Dec 2027 · 14:00 UTC`.


## Your profile

The website opens directly to the dashboard. Guided onboarding happens in chat. Select Profile (or your saved name) to edit experience, skills, target roles, locations, eligibility, working arrangements, exclusions and pay preferences. Only Save profile commits changes. The preferred currency sets the board display. Other preferences are stored for future matching and do not remove jobs.

Attach a PDF up to 5 MB. Local résumé checks and CV comparisons can extract text from your PDF. Download it from Profile or the Application tab on a job. Removing a CV takes effect when you save. Earlier SQLite backups may retain previous copies. The profile and CV are local, unencrypted and excluded from job JSON exports. Anyone with access to local processes on this account may be able to read them. Use a separate data directory for each user.

GET /api/profile returns profile metadata and a revision. PUT /api/profile replaces the profile using its current revision (0 on first save). Omit cv to retain the existing file, send a base64 PDF to replace it or null to remove it. GET /api/profile/cv downloads the PDF. These endpoints require the same local client header as the job API.

## Discover jobs

Open Discover to request the latest public sample from [Himalayas](https://himalayas.app/api) and [Arbeitnow](https://www.arbeitnow.com/blog/job-board-api). This requests up to three 20-job remote pages and up to three Arbeitnow pages, plus watched company boards. Search Himalayas submits only your typed keywords for one search page. The other search field filters the loaded jobs locally. No CV, profile or application records are sent to either site. The server keeps feeds and queries in memory for an hour, with a fallback up to 24 hours if a source fails. Refresh reuses this cache. Check the source listing before applying. Review the providers’ usage terms before commercial deployment.

The browser ranks listings locally. Use comma-separated roles, skills, regions and exclusion phrases. Exclusions hide matching listings unless Show excluded is enabled. The score normalises available preferences, weighting title overlap (40), skill overlap up to four skills (25), location (16), pay (15), seniority (12), work setup (12) and employment type (8). Unknown conditions receive partial credit. Titles fall back to the professional headline, and regions to your location. This is a preference score, not a hiring probability. Work authorisation, sponsorship, regional restrictions and net pay require confirmation. The preference score is independent of the optional CV comparison.

Review and To apply save an individual role to the corresponding board column, with its source, description and current score. Job exports include these saved details. Discover suppresses tracked URLs across all stages and ignores common tracking parameters. Cross-postings with unrelated links may still appear. No applications are submitted.

## Local AI matching

Install the locked dependencies, then fetch the quantised [MiniLM model](https://huggingface.co/Xenova/all-MiniLM-L6-v2) once. Restart Job Desk after setup.

```sh
npm ci --ignore-scripts
npm run setup:ai
npm start
```

Setup checks SHA-256 hashes and stores the pinned model in `~/.job-desk-models` outside the checkout. Inference runs locally on the CPU in a worker with remote model downloads disabled. No AI subscription or separate inference server is required.

Select **Compare with CV** on a listing or saved job, or compare the filtered results in Discover. Batch comparisons process four roles at a time. Stop finishes the current group. CV relevance orders compared jobs by the share of selected statements with supporting text. The original preference score and exclusions stay in effect. Comparison evidence is private and excluded from job exports.

Job Desk compares up to ten selected English listing passages with up to 80 CV passages from the first 12 pages, 24 experience passages, skills and headline. It uses cosine similarity between sentence embeddings. A shared skill category adds 0.09 for pairs with similarity of at least 0.25. A pair needs 0.39 to count. Each passage can support one statement. The panel shows up to three examples with their sources. A title-only comparison has no ranking weight. These are heuristic similarities, not proof of qualifications or estimates of hiring odds. Check all dates, tools, credentials and requirements yourself. Saved jobs use their skill tags and notes, so include the role description there.

Use text-based PDFs. Image scans have no OCR. If extraction fails, paste experience into Profile. CV and profile evidence is cached in memory for comparison. Worker memory is released after five minutes of inactivity. Reloading clears browser comparisons. A profile revision invalidates previous matches.

To exercise the installed model in the test suite, set `JOB_DESK_TEST_AI=1` and run `npm test`. The other tests need the installed packages and run without the model.

### Follow companies and skip openings

Tell your assistant “Watch these companies for new openings” and give names or public careers links. It can save up to eight verified public boards from [Greenhouse](https://developers.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api). No companies are preselected. Refresh Discover to include them in the latest feed. Employer sites receive requests for their public board, without your keywords or profile. Other sites require an assistant with web access.

Skip hides a listing across the dashboard and assistant. Select Skipped to restore it while it is still in the feed. First seen means the first scan of a link across both interfaces, even if you never opened it. Last 7 days uses published dates where available. Possible reposts share a company, title and location with another URL. Check them before applying. Missing listings never change application status.

The local database keeps normalised public listing keys and role signatures for 90 days after the last sighting. Skips and watched companies persist until you change them. Search terms and full job descriptions are not stored in this history.
