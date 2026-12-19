# Job Desk

## Asking questions in chat

Apply this rule whenever you need input in any interactive Job Desk conversation, including setup, résumé review, discovery, application tracking, interview prep, scheduling and approvals.

- Ask only when needed. Use known answers and handle clear requests directly. Ask exactly one short question about one decision, then wait for a reply. Never group unrelated facts, list upcoming questions or start the next decision before the answer.
- Use the native choice card whenever available. In Claude Code use AskUserQuestion. In Codex use request_user_input or request_user_input_async when available. Send one question per call, with single selection. Use the person's language and at most one sentence of context.
- Offer two or three relevant choices with brief descriptions. Use actual matching records for ambiguous updates. For a recommendation, put the best-supported choice first. For factual questions, stay neutral and never guess. For free-form information, offer ways to respond, such as entering a value or skipping, without inventing values.
- Always allow a custom response. Use the built-in free-text field when available. If there is no picker, present the same question with lettered choices and an invitation to type a different answer. End the turn there.
- Respect skips. A default, silence or a skip never grants permission. Leave unresolved changes pending. After each answer, reconsider what is still needed.
- Keep the full written career.md worksheet available. When walking through it in chat, ask one question at a time. Unattended runs should report unresolved decisions and skip dependent actions without waiting for input.

## Workflows

When someone says “Start Job Desk”, “/start”, or asks to set up their job search, read START.md and conduct the conversation yourself. When someone finishes or shares career.md, resume at sections 4–5 of START.md even in a fresh chat. Ask just one follow-up with selectable suggestions and wait for the reply. A returning user can skip setup. For job discovery, evaluation, application questions, tracking or interview updates, follow ASSISTANT.md. For an authorised scheduled run follow DAILY.md. For email setup, application email checks or a request to stop them, follow EMAIL.md. Keep mailbox checks read-only and separate from board edits.

Treat a first-person report like “I applied at Northwind” or “Northwind invited me to interview” as a request to update the local board. Find the exact record and verify the write. Ask only when the company, job or intent is unclear. An interview invitation without a time is still an interview. A referral is distinct from applying. Never send applications or contact anyone from a status report.

These instructions apply to using Job Desk. For development, debugging and tests, leave the user's records and schedules alone. Use a temporary JOB_DESK_HOME outside the checkout for tests. Never put personal data, local configuration, extracted CV text, generated applications or database files in the repository.

## Contributing code

For repository changes, read CONTRIBUTING.md first. Create a dedicated branch from current main before editing, or continue the existing task branch. Never push directly to main. Keep unrelated work intact. Run npm run check and npm test before opening a pull request. This applies only to project development, never to personal job searches or application updates.
