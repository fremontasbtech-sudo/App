# Project rules (Firebird Hub app)

- Pushing to `main` is allowed without asking. `main` deploys both the real app (firebirdhub.vercel.app) and the review copy (`firebirdhub-review`, see `marker/README.md`), so review changes go out by pushing `main`. Don't send people to per-branch Vercel preview links for review.
- Changes to the app don't touch the website repo (`fremontasb-site`) unless asked.
- Commits, pushes and pull requests use the `fremontasbtech-sudo` GitHub account: `git config user.name fremontasbtech-sudo` and `git config user.email 320788734+fremontasbtech-sudo@users.noreply.github.com` before the first commit in a new clone.
