import test from "node:test";
import assert from "node:assert/strict";
import { switchEnToRu, switchRuToEn } from "./smartSearch.ts";

test("switchRuToEn maps Cyrillic letters to the correct QWERTY keys", () => {
  assert.equal(switchRuToEn("привет"), "ghbdtn");
});

test("switchRuToEn does not map Cyrillic letters to shifted punctuation", () => {
  assert.equal(switchRuToEn("ж"), ";");
  assert.equal(switchRuToEn("х"), "[");
  assert.equal(switchRuToEn("ъ"), "]");
  assert.equal(switchRuToEn("б"), ",");
  assert.equal(switchRuToEn("ю"), ".");
  assert.equal(switchRuToEn("э"), "'");
  assert.equal(switchRuToEn("ё"), "`");
});

test("every plain Cyrillic key round-trips through both layouts", () => {
  const pairs: Array<[string, string]> = [
    ["й", "q"], ["ц", "w"], ["у", "e"], ["к", "r"], ["е", "t"], ["н", "y"],
    ["г", "u"], ["ш", "i"], ["щ", "o"], ["з", "p"], ["х", "["], ["ъ", "]"],
    ["ф", "a"], ["ы", "s"], ["в", "d"], ["а", "f"], ["п", "g"], ["р", "h"],
    ["о", "j"], ["л", "k"], ["д", "l"], ["ж", ";"], ["э", "'"],
    ["я", "z"], ["ч", "x"], ["с", "c"], ["м", "v"], ["и", "b"], ["т", "n"],
    ["ь", "m"], ["б", ","], ["ю", "."], ["ё", "`"],
  ];
  for (const [ru, en] of pairs) {
    assert.equal(switchRuToEn(ru), en, `RU->EN for ${ru}`);
    assert.equal(switchEnToRu(en), ru, `EN->RU for ${en}`);
  }
});
