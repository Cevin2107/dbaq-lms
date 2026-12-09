import assert from "node:assert/strict";
import { readTrueFalseChoices, writeTrueFalseChoice } from "../src/lib/trueFalseChoices";

const statements = ["1", "2", "3", "4"].map((id, index) => ({ id, order: index + 1 }));
const empty = [null, null, null, null];
const first = writeTrueFalseChoice(statements, empty, 0, "true");
assert.deepEqual(JSON.parse(first), { "1": "true" });
assert.deepEqual(readTrueFalseChoices(first, statements), ["true", null, null, null]);

const second = writeTrueFalseChoice(statements, readTrueFalseChoices(first, statements), 1, "false");
assert.deepEqual(readTrueFalseChoices(second, statements), ["true", "false", null, null]);
assert.deepEqual(readTrueFalseChoices('{"2":"false"}', statements), [null, "false", null, null]);
assert.deepEqual(readTrueFalseChoices('{"0":true,"1":false}', statements), ["true", "false", null, null]);
assert.deepEqual(readTrueFalseChoices('[null,false]', statements), [null, "false", null, null]);
assert.deepEqual(readTrueFalseChoices('{"a":"true","C":false}', statements), ["true", null, "false", null]);
assert.deepEqual(readTrueFalseChoices('null', statements), empty);
assert.deepEqual(readTrueFalseChoices('invalid', statements), empty);

const legacy = [{ id: "same", order: 1 }, { id: "same", order: 2 }, { order: 3 }, { id: "independent", order: 4 }];
assert.deepEqual(readTrueFalseChoices('{"same":"true"}', legacy), ["true", null, null, null]);
const updated = writeTrueFalseChoice(legacy, readTrueFalseChoices('{"same":"true"}', legacy), 1, "false");
assert.deepEqual(readTrueFalseChoices(updated, legacy), ["true", "false", null, null]);
assert.deepEqual(readTrueFalseChoices('{"3":"true"}', legacy), [null, null, "true", null]);

console.log("PASS: Đúng/Sai độc lập, tương thích bản nháp cũ và xử lý mã mệnh đề trùng.");
