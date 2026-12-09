import { expect, test } from "bun:test";
import { databaseName, isDisposableDatabase } from "./helpers/db-guard";

test("only databases named *_test or *_preview count as disposable", () => {
  expect(databaseName("mysql://u:p@127.0.0.1:3306/ngomten")).toBe("ngomten");
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/ngomten")).toBe(false);
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/ngomten_preview")).toBe(true);
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/ngomten_test?ssl=false")).toBe(true);
  expect(isDisposableDatabase("\"mysql://u:p@h/ngomten_test\"")).toBe(true);
  expect(isDisposableDatabase("")).toBe(false);
  expect(isDisposableDatabase("mysql://u:p@h/ngomten_testing_prod")).toBe(false);
});
