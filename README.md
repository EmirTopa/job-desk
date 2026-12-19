<div align="center">

<img src="web/favicon.svg" width="64" alt="">

# Job Desk

**Find jobs in chat. Track every application on one local board.**

Claude Code, Codex or another local AI assistant interviews you about your career, finds jobs that fit and helps you answer application questions in your own voice.

[Quick start](#quick-start) · [Application answers](#application-answers) · [Try it in chat](#try-it-in-chat) · [Daily search](#daily-search) · [User guide](docs/guide.md) · [MIT license](LICENSE)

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

## Daily search

During setup, your assistant asks whether to create a daily search. You can also start one later by saying this in chat.

> “Every morning at 8 in my time zone, save up to five new matches to Review. Tell me why each fits and what I should check.”

Your assistant asks before enabling a schedule. A [daily run](DAILY.md) needs a compatible scheduler with access to your checkout and local data. The dashboard can stay closed. Scheduled runs may use your assistant plan’s allowance.

**You decide when to apply.** Job Desk does not submit applications, send messages or monitor your inbox.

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
