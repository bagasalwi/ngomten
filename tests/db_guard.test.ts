import { expect, test } from "bun:test";
import { databaseName, isDisposableDatabase } from "./helpers/db-guard";

test("only databases named *_test or *_preview count as disposable", () => {
  expect(databaseName("mysql://u:p@127.0.0.1:3306/mokusocial")).toBe("mokusocial");
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/mokusocial")).toBe(false);
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/mokusocial_preview")).toBe(true);
  expect(isDisposableDatabase("mysql://u:p@127.0.0.1:3306/mokusocial_test?ssl=false")).toBe(true);
  expect(isDisposableDatabase("\"mysql://u:p@h/mokusocial_test\"")).toBe(true);
  expect(isDisposableDatabase("")).toBe(false);
  expect(isDisposableDatabase("mysql://u:p@h/mokusocial_testing_prod")).toBe(false);
});
