import { expect, test } from "bun:test";
import { runRenderProcess } from "../apps/video-renderer/src/process";

test("subprocess success returns stdout and caps diagnostics on failure", async () => {
  const output = await runRenderProcess(process.execPath, ["-e", "process.stdout.write('metadata')"], { timeoutMs: 5000 });
  expect(output).toBe("metadata");
  try {
    await runRenderProcess(process.execPath, ["-e", "process.stderr.write('x'.repeat(100000)); process.exitCode = 2"], { timeoutMs: 5000 });
    throw new Error("expected command failure");
  } catch (error) {
    expect(String(error)).toContain("code 2");
    expect(String(error).length).toBeLessThan(17000);
  }
});

test("timeout kills and reaps a running process before returning", async () => {
  const started = Date.now();
  await expect(runRenderProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { timeoutMs: 30 })).rejects.toThrow("timed out");
  expect(Date.now() - started).toBeLessThan(3000);
});

test("missing executable rejects and excessive stdout stops the process", async () => {
  await expect(runRenderProcess("/nonexistent/mokusocial-command", [], { timeoutMs: 1000 })).rejects.toThrow();
  await expect(runRenderProcess(process.execPath, ["-e", "process.stdout.write('x'.repeat(100000))"], { timeoutMs: 5000, maxStdoutBytes: 1000 })).rejects.toThrow("output limit");
});
