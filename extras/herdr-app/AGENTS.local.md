# Local notes

- This setup lives in the jenkins-mission-control repo, reachable at
  ~/.local/share/jenkins-mission-control wherever it's cloned. Herdr files the user
  owns are tracked there and symlinked here: this file, settings.json,
  keys.json, and any custom layouts or mods once they exist. Commit changes
  in that repo.
- To change a shipped layout or mod, clone it first (as the main AGENTS.md
  says), then move the clone into the repo and symlink it back.
- Layout preferences: the main layout with the sidebar as a rail and no
  pane gaps.
- Agents and delegates start with hc. Templates live in the repo
  (extras/hc-templates/); see the delegating skill.
