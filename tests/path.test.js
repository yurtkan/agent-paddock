import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePathKey, isAbsolutePath } from "../agent-paddock/mods/agent-paddock/core/path.js";

const same = (a, b, p) => assert.equal(normalizePathKey(a, p), normalizePathKey(b, p));
const different = (a, b, p) => assert.notEqual(normalizePathKey(a, p), normalizePathKey(b, p));

test("Unix paths ignore the trailing slash and preserve case and backslashes", () => {
  for (const p of ["macos", "linux"]) {
    same("/a/b/", "/a/b", p);
    same("/a//b", "/a/b", p);
    different("/a/B", "/a/b", p);
    different("/a\\b", "/a/b", p);
    assert.equal(normalizePathKey("/", p), "/");
  }
});

test("Windows paths ignore separator style and case", () => {
  same("C:\\Dev\\Project\\", "c:/dev/project", "windows");
  different("C:\\Dev\\a", "D:\\Dev\\a", "windows");
});

test("Windows paths preserve drive and UNC roots", () => {
  assert.equal(normalizePathKey("C:\\", "windows"), "c:\\");
  assert.equal(normalizePathKey("C:/", "windows"), "c:\\");
  assert.equal(normalizePathKey("\\\\Server\\Share\\", "windows"), "\\\\server\\share");
  same("//server/share/x", "\\\\server\\share\\x", "windows");
  different("\\\\server\\share", "\\server\\share", "windows");
});

test("Absolute paths follow the platform rules", () => {
  assert.ok(isAbsolutePath("/a", "macos"));
  assert.ok(!isAbsolutePath("a/b", "linux"));
  assert.ok(!isAbsolutePath("C:\\a", "macos"));
  assert.ok(isAbsolutePath("C:\\a", "windows"));
  assert.ok(isAbsolutePath("d:/a", "windows"));
  assert.ok(isAbsolutePath("\\\\s\\p", "windows"));
  assert.ok(!isAbsolutePath("\\a", "windows"));
  assert.ok(!isAbsolutePath("/a", "windows"));
  assert.ok(!isAbsolutePath("C:a", "windows"));
  assert.ok(!isAbsolutePath("\\\\server", "windows"));
});
