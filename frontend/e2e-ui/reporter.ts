import fs from "fs";
import path from "path";
import type { FullResult, Reporter, Suite, TestCase, TestResult, TestStep, FullConfig } from "@playwright/test/reporter";

interface TestRecord {
  id: string;
  title: string;
  status: string;
  duration: number;
  step: string;
  error: string;
  attempts: number;
  files: { name: string; path: string }[];
}

const dataDir = path.join(__dirname, ".data");
const idOf = (test: TestCase): string => /\[(\w+)\]/.exec(test.title)?.[1] ?? test.title;
const mask = (title: string): string => title.replace(/^(Fill|Type) ".*"/, '$1 "***"');
const plain = (text: string): string => text.replace(/\u001b\[[0-9;]*m/g, "");
const logged = new Set(["test.step", "pw:api", "expect"]);

export default class DashboardReporter implements Reporter {
  private tests = new Map<string, TestRecord>();
  private status = "running";
  private startedAt = new Map<string, number>();
  private lastActivity = Date.now();
  private timer: ReturnType<typeof setInterval> | undefined;

  onBegin(_config: FullConfig, suite: Suite): void {
    for (const test of suite.allTests()) {
      this.tests.set(idOf(test), {
        id: idOf(test),
        title: test.title,
        status: "queued",
        duration: 0,
        step: "",
        error: "",
        attempts: 0,
        files: [],
      });
    }
    this.timer = setInterval(() => this.heartbeat(), 5_000);
    this.flush();
  }

  onTestBegin(test: TestCase, result: TestResult): void {
    this.startedAt.set(idOf(test), Date.now());
    this.lastActivity = Date.now();
    console.log(`Started ${test.title} (attempt ${result.retry + 1})`);
    this.update(test, { status: "running", attempts: result.retry + 1, step: "", error: "", duration: 0, files: [] });
  }

  onStepBegin(test: TestCase, _result: TestResult, step: TestStep): void {
    if (!logged.has(step.category)) return;
    const title = mask(step.title);
    this.lastActivity = Date.now();
    console.log(`  ${idOf(test)}: ${title}`);
    this.update(test, { step: title });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const record = this.tests.get(idOf(test));
    const error = plain(result.error?.stack ?? result.error?.message ?? "");
    console.log(`Finished ${test.title}: ${result.status}`);
    if (result.status === "failed" || result.status === "timedOut") {
      console.log(`Error in ${idOf(test)}: ${plain(result.error?.message ?? result.status)}`);
      if (result.retry < test.retries) console.log(`Retrying ${idOf(test)}`);
    }
    this.update(test, {
      status: result.status,
      duration: result.duration,
      step: result.status === "passed" ? "" : (record?.step ?? ""),
      error,
      files: result.attachments.flatMap((a) =>
        a.path ? [{ name: a.name, path: path.relative(dataDir, a.path).replace(/\\/g, "/") }] : [],
      ),
    });
  }

  onEnd(result: FullResult): void {
    clearInterval(this.timer);
    this.status = result.status;
    this.flush();
  }

  private heartbeat(): void {
    for (const record of this.tests.values()) {
      if (record.status !== "running") continue;
      record.duration = Date.now() - (this.startedAt.get(record.id) ?? Date.now());
      if (Date.now() - this.lastActivity >= 10_000) {
        this.lastActivity = Date.now();
        console.log(`  ${record.id}: still waiting on ${record.step || "the test"} (${Math.round(record.duration / 1000)}s)`);
      }
      this.flush();
    }
  }

  private update(test: TestCase, patch: Partial<TestRecord>): void {
    const record = this.tests.get(idOf(test));
    if (record) Object.assign(record, patch);
    this.flush();
  }

  private flush(): void {
    const dir = process.env.E2E_RUN_DIR;
    if (!dir) return;
    const data = { status: this.status, tests: [...this.tests.values()] };
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(data));
  }
}