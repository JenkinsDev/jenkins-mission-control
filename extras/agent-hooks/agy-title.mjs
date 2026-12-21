// Window title command for Antigravity: prints the conversation's title, which
// Herdr shows on the tab. Antigravity sends its state as JSON on stdin and sets
// no title of its own. Prints nothing until the conversation has a title.
import fs from "node:fs";

try {
  const { conversation_title: title } = JSON.parse(fs.readFileSync(0, "utf8"));
  if (typeof title === "string") process.stdout.write(title.replace(/\s+/g, " ").trim());
} catch {
  // No title is better than an error in the tab.
}
