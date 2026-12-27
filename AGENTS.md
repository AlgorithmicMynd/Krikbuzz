# Working on Krikbuzz Live

Read [the assessment](docs/REQUIREMENTS.md), [the implementation plan](docs/PLAN.md)
and the latest entry in [the progress log](docs/PROGRESS.md) before editing.
Check git status and respect existing work. The assessment contract takes priority
over implementation preferences. Ask before changing scope.

The developer comes from Android and needs to explain the submission independently.
Work in small, runnable steps. Explain each new file, command, design choice and
failure in plain language. Keep docs/SETUP.md and relevant feature walkthroughs
current. Read [the auth walkthrough](docs/AUTH.md) before changing permissions,
accounts or the protected simulation handler.
Read [the cricket walkthrough](docs/CRICKET.md) before changing match data,
replay, scheduling or scoring. Publish events only after transaction commit.

After **each iteration**, append a progress entry with changes, checks and actual
outcomes, unresolved issues and the next step. Update the plan when decisions
change and mark milestones complete only after verification. Never log secrets,
include local environment files or claim untested behaviour. Keep credentials
and AI calls on the server. Run the relevant checks from the repository root.
