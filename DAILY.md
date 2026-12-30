# Daily Job Desk search

Follow [Asking questions in chat](AGENTS.md#asking-questions-in-chat) for all interactive questions. Use one native choice card at a time and wait for the reply. If unavailable, offer lettered choices and a custom reply in chat.

## Schedule setup in chat

Only configure a recurring task when asked, including an affirmative answer during onboarding. A request to run one search does not authorise recurrence. Confirm unresolved time, time zone, result cap and what information may enter the assistant context. Confirm whether any enabled web searches may run daily. If declined, record that restriction in the recurring prompt and skip web searches for that task. Tell the person a scheduled agent consumes their provider's allowance. Keep CV excerpts, identifying data, personal history and salary figures out of task instructions.

Check the host's supported scheduling tools and existing tasks covering this search. Reuse an equivalent task. Resolve overlapping or conflicting schedules with the person before changing them. Never disable another task silently. Use one host, not two. The task must access the same local checkout, user account and JOB_DESK_HOME as the dashboard. An isolated cloud run or another OS account will not see the same SQLite file. No separate dashboard server needs to stay open.

During interactive setup, offer [read-only email updates](EMAIL.md) as a separate choice unless already answered or declined. Never query mail to check availability. Follow the daily permission procedure there. The default prompt below is jobs-only. Existing tasks without explicit email permission remain jobs-only.

With a compatible scheduler, set one daily recurrence for the agreed time and zone, choose the project's absolute working directory, and use the prompt below with the agreed cap. Verify the enabled state, time zone, directory and next occurrence using the host's task record. Report only the details verified. If you cannot schedule or cannot reach local storage from the scheduler, explicitly say “No daily task was created.” Give the prompt and the requested schedule for use in a compatible local host. Do not install background services as a workaround.

## Recurring prompt

> Run the daily search in this Job Desk checkout. Read the Run section of DAILY.md and ASSISTANT.md. Add up to five qualified, previously untracked openings to Review. Report results and follow-ups. Do not create or edit schedules, submit applications or send messages.

### Save host evidence locally

Use `node desk.js schedule` with {} to inspect the workspace, revision, requested settings, cached result and age. After agreement record `{"action":"request","revision":0,"time":"08:00","zone":"UTC","cap":5}` with the actual values. This only saves a request. Run the host checks above before changing any task. Verify local identity in the task context, including working directory and data home. Never copy a workspace identifier onto an unverified task.

After listing relevant tasks and again after a change, pass `action: observe`, the current schedule revision and a tasks array. Each task needs its host id, verified workspace, enabled boolean, time (HH:mm), IANA zone and numeric cap. Include nextRun (ISO instant) and outcome (success, failed, partial, skipped or unknown) when available. Set planConfirmed true only after confirming the task uses the current source plan, profile and rules. Never store prompts, paths or result bodies. Use an empty array only for confirmed absence. Resolve duplicates or unknown ownership before making changes. Reuse the matching task ID on approved updates. If access or verification fails, record action unavailable or failed with the latest revision. Cached evidence becomes stale after a day or a plan conflict. Never describe it as a fresh host check.

## Run

1. Run `node desk.js status` from the configured checkout. If `setup.targetedSearchReady` is false, stop with a setup warning. Never initialise a fresh profile or launch onboarding in an unattended run.
2. Run search with `{"preferNew":true,"limit":30}` and no keywords to rank the latest feeds and watched companies locally. Read sources and boards for the saved plan. Follow “General web searches” in ASSISTANT.md only when the saved plan enables web searches and this schedule permits them. Never ask questions during a scheduled run. Report missing web access or outdated preferences. Use a single cap across feeds and web results. Compare possible reposts with tracked jobs by employer, title, location and requisition ID. A previously seen result may never have been reviewed. Never mark an application closed because a feed omitted it. Never send personal details to sources. Report unavailable feeds and avoid claiming a complete scan if one failed.
3. Use the same structured rules, evidence groups and coverage report as interactive discovery in ASSISTANT.md. Evaluate requirements and transferable skills using ASSISTANT.md. Use comparison summaries if set up. Use private text only with explicit authorisation for recurring runs. Respect deal breakers. Confirm location restrictions and live listing status when possible. Leave uncertain details labelled.
4. Follow “Prefer employer application links” in ASSISTANT.md for each shortlisted role. Save the source in url and the verified application destination in apply when available. Check tracked roles and URLs, including archived jobs, before adding anything. Add up to the agreed limit to Review with the source link, dated assessment and concerns. Record fewer or zero if warranted. Never move existing cards based on guesses or repeat an ambiguous write.
5. Only if the saved task explicitly includes the standalone permission line defined in [EMAIL.md](EMAIL.md), follow its read-only check and include a separate private application update summary. Otherwise do not access mail. Continue even if email fails. Never use email to change the board.
6. Run queue for due follow-ups. Group identical roles. Return a concise digest of additions, links, fit, concerns, due actions and source failures in the task result. Never change an application status based on elapsed time or send messages.
