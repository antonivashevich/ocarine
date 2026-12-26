# GitHub Issues

Use the private [Ocarine 1.0 project](https://github.com/users/antonivashevich/projects/1) for drafts. The repository is public. Publish only after explicit approval and never post Ocarine tasks upstream.

- Check the target with `gh repo view --json nameWithOwner`. Use `-R antonivashevich/ocarine` explicitly for issue operations.
- Fetch a ticket with `gh issue view NUMBER -R antonivashevich/ocarine --json number,title,body,labels,comments`.
- Find work with `gh issue list -R antonivashevich/ocarine --state open --label ready-for-agent`. Check for open blockers before starting.
- Create an approved issue with `gh issue create -R antonivashevich/ocarine --title "..." --body-file FILE`. Link child issues and blockers using GitHub dependencies.
- Use `gh issue edit` to update labels. Record verification in a comment before closing an issue.

**PRs as a request surface: no.**
