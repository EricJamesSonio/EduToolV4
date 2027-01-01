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
  files: { name: string; path: string }[];
}

const dataDir = path.join(__dirname, ".data");
const idOf = (test: TestCase): string => /\[(\w+)\]/.exec(test.title)?.[1] ?? test.title;

export default class DashboardReporter implements Reporter {
  private tests = new Map<string, TestRecord>();
  private status = "running";

  onBegin(_config: FullConfig, suite: Suite): void {
    for (const test of suite.allTests()) {
      this.tests.set(idOf(test), {
        id: idOf(test),
        title: test.title,
        status: "queued",
        duration: 0,
        step: "",
        error: "",
        files: [],
      });
    }
    this.flush();
  }

  onTestBegin(test: TestCase): void {
    this.update(test, { status: "running" });
  }

  onStepBegin(test: TestCase, _result: TestResult, step: TestStep): void {
    this.update(test, { step: step.title });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const record = this.tests.get(idOf(test));
    this.update(test, {
      status: result.status,
      duration: result.duration,
      step: result.status === "passed" ? "" : (record?.step ?? ""),
      error: (result.error?.stack ?? result.error?.message ?? "").replace(/\u001b\[[0-9;]*m/g, ""),
      files: result.attachments.flatMap((a) =>
        a.path ? [{ name: a.name, path: path.relative(dataDir, a.path).replace(/\\/g, "/") }] : [],
      ),
    });
  }

  onEnd(result: FullResult): void {
    this.status = result.status;
    this.flush();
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