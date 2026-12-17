import test from "node:test";
import assert from "node:assert/strict";
import {
  addResult,
  emptyTranscript,
  joinSpoken,
  microphoneRefused,
  spokenText,
  voiceErrorMessage,
  voiceUnavailable,
} from "../voice.ts";

test("spoken text goes after typed text with one space", () => {
  assert.equal(joinSpoken("", "hello"), "hello");
  assert.equal(joinSpoken("fix the", "login bug"), "fix the login bug");
  assert.equal(joinSpoken("fix the ", "login bug"), "fix the login bug");
  assert.equal(joinSpoken("line one\n", "line two"), "line one\nline two");
  assert.equal(joinSpoken("typed", "  spoken  "), "typed spoken");
  assert.equal(joinSpoken("typed", ""), "typed");
  assert.equal(joinSpoken("typed", "   "), "typed");
});

test("interim results replace each other and final results add up", () => {
  let t = emptyTranscript;
  t = addResult(t, "run the", false);
  assert.equal(spokenText(t), "run the");
  t = addResult(t, "run the tests", false);
  assert.equal(spokenText(t), "run the tests");
  t = addResult(t, "run the tests", true);
  assert.deepEqual(t, { finals: "run the tests", partial: "" });
  t = addResult(t, "and", false);
  assert.equal(spokenText(t), "run the tests and");
  t = addResult(t, "and commit", true);
  assert.equal(spokenText(t), "run the tests and commit");
  assert.equal(joinSpoken("Please", spokenText(t)), "Please run the tests and commit");
});

test("recognizer errors map to short messages", () => {
  assert.equal(voiceErrorMessage("aborted"), null);
  assert.equal(voiceErrorMessage("not-allowed"), microphoneRefused);
  assert.equal(voiceErrorMessage("service-not-allowed"), voiceUnavailable);
  assert.equal(voiceErrorMessage("language-not-supported"), voiceUnavailable);
  assert.equal(voiceErrorMessage("no-speech"), "No speech was heard.");
  assert.equal(voiceErrorMessage("unknown"), "Voice input stopped because of an error.");
});
