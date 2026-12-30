<div align="center">

<img src="web/favicon.svg" width="64" alt="">

# Job Desk

**Find jobs in chat. Track every application on one local board.**

Claude Code, Codex or another local AI assistant interviews you about your career, finds jobs that fit and helps you answer application questions in your own voice. With a compatible email connector, it can also flag interview invitations and deadlines.

[Quick start](#quick-start) · [Application answers](#application-answers) · [Try it in chat](#try-it-in-chat) · [Daily search](#daily-search) · [Email updates](#email-updates) · [User guide](docs/guide.md) · [MIT license](LICENSE)

</div>

![Job Desk showing fictional applications from first review through interviews and offers](docs/board.png)

> “I applied at Fern Studio yesterday. They just invited me to a portfolio review.”

Your assistant finds the existing card, records both updates and moves it to **Interviews**. If you applied for two roles at Fern Studio, it asks which one. You can switch between the browser and chat without copying anything over.

## Quick start

Install [Node.js](https://nodejs.org/) 22.16 or later with built-in SQLite. We recommend Node 24 LTS.

```sh
git clone https://github.com/EmirTopa/job-desk.git
cd job-desk
```

Open that folder in your assistant and send the first message below.

| Assistant | First message |
| --- | --- |
| Claude Code | `/start` |
| Codex | `$start` or choose **start** from `/skills` |
| Other assistants with local terminal access | “Read START.md and set up Job Desk with me.” |

**Prefer to explore the board first?** Run `npm start` and open [localhost:4179](http://127.0.0.1:4179). The tracker starts empty and runs without extra packages. Guided setup happens in chat.

## Your first session

1. **Share a résumé.** The assistant checks readable text and section order against the [résumé template](RESUME.md). You can use a PDF, paste text or skip this step.
2. **Pick your next role.** Your assistant prepares a private `career.md` with questions about decisions, ownership and results. Answer in your own words, without AI. Rough notes are enough. You can skip questions and return later.
3. **Review suggested edits.** Compare your original wording with suggestions grounded in your answers. You decide what goes into a revised copy.
4. **Set your search preferences.** Choose locations, working arrangements, pay and deal breakers. Your assistant recommends sources based on your profession, region and preferences. Approve the mix, name companies to follow and try a first search.
5. **Set up a daily search.** Your assistant offers to find fresh matches each morning and save up to five for you to review. Choose a time or skip it.

## Application answers

> “Tell us about a time you improved a process. What was your contribution?”

Paste the employer’s question and any word limit into chat. With your permission, the assistant looks through your résumé and career notes for a relevant example. If your notes say “we automated reporting,” it asks **“Which part did you personally handle?”** before drafting an answer.

The interview covers what you did, what the team did and how you know it worked. The assistant asks one follow-up at a time, checks conflicting details with you and leaves out numbers you can’t verify. You get a draft in your own voice to edit and submit yourself.

## Try it in chat

| You say | What happens |
| --- | --- |
| “Find five remote design roles in Europe. Save the best two.” | The assistant checks new openings against your preferences and adds suitable roles to **Review**. |
| “Which parts of my retail experience transfer to customer success?” | Compare a listing with examples from your experience and identify gaps worth checking. |
| “Watch these companies for new openings.” | Follow public employer boards on Greenhouse, Lever, Ashby and SmartRecruiters. |
| “I applied at Northwind today.” | Update the matching card and preserve its history. |
| “Who should I follow up with this week?” | Review outstanding reminders before deciding whom to contact. |

## Where your assistant searches

Ask in chat or schedule a search. Your assistant can scan **Himalayas, Arbeitnow, Jobicy, Remote OK and Remotive**, plus the companies you follow. With your permission and a web-enabled assistant, it can also search the wider web, including regional job sites, specialist boards and employer career pages. Ask “Which sources are you using?” to review or change the saved selection.

Your assistant can save promising roles to **Review**. Use the dashboard to compare, track and update your applications.

**Apply directly.** Job cards open the employer’s application page when your assistant can verify it. The original listing stays available in the job details and serves as the fallback. Opening a link never submits an application.

## Daily search

During setup, your assistant asks whether to create a daily search. You can also start one later by saying this in chat.

> “Every morning at 8 in my time zone, save up to five new matches to Review. Tell me why each fits and what I should check.”

Your assistant asks before enabling a schedule. A [daily run](DAILY.md) needs a compatible scheduler with access to your checkout and local data. The dashboard can stay closed. Scheduled runs may use your assistant plan’s allowance.

## Email updates

**Catch interview invitations, assessment deadlines, offers and rejections in your daily job digest.** During setup, choose Gmail, Outlook / Microsoft 365 or name another provider. Your assistant checks whether it has a compatible connector and guides you through connecting it.

Choose **Include in my daily search**, **Only when I ask** or **Skip email**. You can ask “Check my application emails since Monday” without changing your schedule.

[Email checks](EMAIL.md) are read-only and limited to applications you track. Messages keep their read status. The assistant never replies or moves a card during a check. Ask separately to update the board. Selected content may enter your assistant provider’s context.

Availability depends on your assistant’s connectors. Daily checks also require a scheduler with access to the approved account and private results. Without that access, job searches continue and you can share a redacted excerpt in chat if you like.

**You decide when to apply.** Job Desk does not submit applications or send messages.

## Where your data goes

- **On your device** — your board, profile, attached CV and career notes live under `~/.job-desk/` by default. The database and backups are unencrypted. Keep them out of Git.
- **In chat** — your assistant provider may receive messages and tool output. Review what you share. A web-only chat needs a connection to your local workspace to update the board.
- **Online** — public feeds, watched boards and exchange rates use network requests. Web searches and targeted Himalayas queries send public keywords to the relevant provider. Local preference matching keeps your profile out of those requests.

See the [user guide](docs/guide.md) for backups, recovery, scoring, imports and the local API.

## Development

Run `npm ci --ignore-scripts` and `npm test`. To include the model test after setup, set `JOB_DESK_TEST_AI=1`. Use a temporary `JOB_DESK_HOME` outside the checkout for manual tests. Use fictional examples in screenshots and issues.

[Assistant commands](ASSISTANT.md) · [Onboarding](START.md) · [Report an issue](https://github.com/EmirTopa/job-desk/issues) · [MIT](LICENSE)

## Contributing

See the [contribution guide](CONTRIBUTING.md) for local checks and pull requests. [Report security issues privately](SECURITY.md).

## Reviewing your search

Run `npm run demo` for a temporary workspace with fictional data. Open the printed local URL. Each launch starts clean. Leave your own data out of this demo.

The dashboard shows remaining setup decisions and the last recorded daily search check. Open **Review queue** to reorder, defer or skip roles. Use **Interview rounds** to record invitations, reschedules and outcomes. **Compare employers** and **Compare pay** show saved research and side-by-side pay scenarios. **Private library** shows your career evidence, résumé versions and approved answers.

Ask your assistant to update research, agreement targets or library entries. See [Private workflows](docs/private-workflows.md) for command examples, permissions and backup scope. For the optional isolated Chrome smoke test, make puppeteer-core available to Node, set CHROME_PATH to the Chrome executable and run `node scripts/verify-workflows.js`. It uses temporary fictional records.
