# Security policy

## Supported versions

Only the latest commit on `main` receives security fixes. The apps pin Frameer as a submodule, so a fix reaches users with the next release of each app.

## Reporting a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue or pull request for a security problem.

Include the commit, the app you saw it in, what you did, what happened and what you expected. A proof of concept helps. If the problem is in one app's own code, report it in that app's repository.

## What to expect

You get an acknowledgement, then a fix, and a security advisory on GitHub that credits you if you wish. If a report turns out not to be a vulnerability, you get the reasoning.

## What is security-relevant here

Most of the sensitive code is in the Go kit: the sign-in token (`go/suitetoken`), managed sign-in and accounts (`go/suite`, `go/accounts`), the setup link (`go/claim`), sealed secrets (`go/secretbox`), rate limits (`go/ratelimit`), the home-network check (`go/netaddr`) and the request-log mask (`go/logmask`). In the UI kit it is `src/auth`.
