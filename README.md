# FieldApply

Search employers' own job boards, track your matches, and fill in applications from your computer.

![FieldApply's start screen](docs/start.png)

## Start

You need [Node 22 or later](https://nodejs.org).

```sh
git clone https://github.com/gheetdufa/fieldapply
cd fieldapply
node bin/fieldapply.mjs start
```

It opens at [127.0.0.1:4248](http://127.0.0.1:4248). Type a job title to search. You don't need an account or a résumé.

To read and fill in forms, run this once:

```sh
npm install --no-save playwright
npx playwright install chromium
```

## Use it

1. **Search** for a job title, and add a location if you like.
2. **Check the form** on a job you like to see what it asks.
3. **Answer and approve** it.
4. **Turn on auto-apply** to send what you approved, up to your daily limit.

To try it safely, choose **Try a practice run** on the start screen or in **Help**. It uses made-up jobs.

![Jobs grouped by what needs you](docs/jobs.png)

## What it can send

| Job board | Search | Send |
|---|---|---|
| Greenhouse | Yes | Rarely. Most forms check for bots or are on the employer's own site |
| Lever, Recruitee | Yes | It tries, but a bot check can stop it |
| Ashby, SmartRecruiters | Yes | No |

When it can't send, you get the link and apply there yourself. It never bypasses a captcha.

## Before you turn on auto-apply

- New matches that pass every check and ask nothing new can be sent **without another review**.
- It never guesses about licenses, work authorization or experience. It asks you.
- If it can't tell whether an application went through, it won't try again. Check your email.
- Your profile and résumé are stored unencrypted in `data/`. Don't share that folder.

## Command line and AI agents

```sh
./fieldapply help
./fieldapply agent claude   # or codex
```

FieldApply's agent tools can search and shortlist. They can't approve or send.

## Development

Run the tests with `npm test`. They need Playwright and never contact an employer.

The optional [credits service](broker/README.md) pays for AI checklists of what a job asks for.
