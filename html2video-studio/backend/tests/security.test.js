import test from "node:test";
import assert from "node:assert/strict";
import {findEntry} from "../services/storage.js";

test("rejects traversal in entry path",()=>{
  assert.throws(()=>findEntry("/tmp/example","../secret.html"));
});
test("rejects absolute entry path",()=>{
  assert.throws(()=>findEntry("/tmp/example","/etc/passwd"));
});
